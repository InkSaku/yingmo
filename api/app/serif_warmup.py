"""让生产构建自己排出公开页面，复用读者的位图算法和缓存写入流程（D-189）。"""
from base64 import b64decode
import logging
from pathlib import Path
from urllib.parse import quote, urlsplit

from flask import current_app, request

from app.extensions import db, limiter
from app.fonts import serif_slices
from app.models import ArticleSlug, Post, PostType
from app.posts.browsing import public_post_entries


ORIGIN = "http://yingmo.invalid"
FONT_PREFIX = "/api/v1/fonts/serif/"
PUBLIC_PAGES = ("/", "/posts", "/notes", "/album", "/archive", "/categories", "/tags", "/search", "/about")
# 避免坏图提示改变位图。预热不需要实际下载任何图片或附件。
_PIXEL = b64decode("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7")
_LOCAL_REQUEST = object()


@limiter.request_filter
def _local_warmup():
    # 只在 CLI 进程导入。WSGI 对象标记不能由 HTTP 请求头传入，不消耗读者的限额。
    return request.environ.get("yingmo.warmup") is _LOCAL_REQUEST


def _public_paths():
    rows = db.session.execute(
        public_post_entries().with_only_columns(Post.post_type, Post.id, ArticleSlug.slug)
        .order_by(Post.published_at.desc(), Post.id.desc())
    )
    paths = list(PUBLIC_PAGES)
    for kind, post_id, slug in rows:
        paths.append(f"/notes/{post_id}" if kind == PostType.NOTE.value else f"/posts/{quote(slug, safe='')}")
    return paths


def _render(paths, serve):
    from playwright.sync_api import Error, sync_playwright

    try:
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(headless=True, chromium_sandbox=True)
            for width, height in ((1440, 900), (390, 844)):
                page = browser.new_page(viewport={"width": width, "height": height}, service_workers="block")
                page.route("**/*", serve)
                for path in paths:
                    page.goto(ORIGIN + path, wait_until="domcontentloaded")
                    page.wait_for_function("""() => {
                        const main = document.querySelector('#root main')
                        return main && !main.matches('[aria-busy=true]') && !main.querySelector('[aria-busy=true]')
                    }""", timeout=15000)
                    page.evaluate("document.fonts.ready.then(() => true)")
                page.close()
            browser.close()
    except Error as exc:
        raise RuntimeError(f"预热失败，请检查 Playwright Chromium 和前端构建。{exc}") from exc


def warm_serif_subsets():
    app = current_app._get_current_object()
    if not serif_slices() or not (Path(app.config["WEB_DIST_DIR"]) / "index.html").is_file():
        raise RuntimeError("缺少生产构建或字体分片清单，请先在 web/ 执行 npm run build。")
    paths = _public_paths()
    db.session.remove()
    client = app.test_client(use_cookies=False)
    cache = Path(app.config["FONT_SUBSET_CACHE_DIR"])
    generated = set()
    seen = set()
    failures = set()

    def serve(route):
        # 所有请求都由进程内的匿名 Flask 客户端处理，不开端口，不跟随外链，不读取媒体存储。
        req = route.request
        if req.method != "GET" or not req.url.startswith(ORIGIN + "/"):
            return route.abort()
        url = urlsplit(req.url)
        if req.resource_type in {"image", "media"} or url.path.startswith((
            "/api/v1/uploads/images/", "/api/v1/uploads/files/",
        )):
            return route.fulfill(content_type="image/gif", body=_PIXEL)
        file = cache / url.path.removeprefix(FONT_PREFIX) if url.path.startswith(FONT_PREFIX) else None
        if file is not None and not file.is_file():
            generated.add(file)
        with client.get(req.url[len(ORIGIN):], environ_overrides={"yingmo.warmup": _LOCAL_REQUEST}) as response:
            if response.status_code != 200 or (file is not None and not file.is_file()):
                failures.add(url.path)
            if file is not None:
                seen.add(file)
            status, content_type, body = response.status_code, response.content_type, response.data
        return route.fulfill(status=status, content_type=content_type, body=body)

    # 一次预热会在本机产生上千条访问日志，命令行仅保留警告和错误。
    level = app.logger.level
    try:
        app.logger.setLevel(max(level, logging.WARNING))
        _render(paths, serve)
    finally:
        app.logger.setLevel(level)
    if failures:
        raise RuntimeError(f"{len(failures)} 个资源未能读取或写入缓存，请检查构建和权限。首项 {min(failures)}")
    if not seen:
        raise RuntimeError("未收到任何宋体子集请求，请检查前端构建。")
    return len(paths), len(generated), len(seen - generated)
