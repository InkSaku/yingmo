from collections import OrderedDict
import json
import re
import threading
from functools import lru_cache
from io import BytesIO
from pathlib import Path
from secrets import token_urlsafe

from flask import (
    Blueprint, abort, current_app, g, make_response, redirect, render_template,
    request, send_file, send_from_directory, url_for,
)
from PIL import Image, ImageOps

from app.config import BASE_DIR
from app.extensions import db, limiter
from app.media_memory import public_album_images, public_post_images, read_image_display
from app.models import Media, Post


bp = Blueprint("share_preview", __name__)

WEB_ROOT = BASE_DIR.parent / "web"
HOME_PHOTO = WEB_ROOT / "src/assets/home/west-lake.webp"
HOME_DESCRIPTION = "文章、随记和照片。"
HOME_PHOTO_ALT = "垂柳下的西湖，薄雾中的远山和水边的亭子"
SHARE_IMAGE_SIZE = {"wide": (1200, 675), "square": (600, 600)}
PAPER_COLOR = "#fbf9f7"
TITLE_TAG = re.compile(r"<title\b[^>]*>.*?</title>", re.IGNORECASE | re.DOTALL)
SPARK_ACCOUNT_TITLES = {
    "login": "登录", "register": "注册", "verify-email": "完成注册",
    "forgot-password": "找回密码", "reset-password": "设置新密码",
}
SPARK_ACCOUNT_MODULES = {
    "login": "src/pages/LoginPage.jsx",
    "register": "src/pages/EmailRequestPage.jsx",
    "verify-email": "src/pages/AccountLinkPage.jsx",
    "forgot-password": "src/pages/EmailRequestPage.jsx",
    "reset-password": "src/pages/AccountLinkPage.jsx",
}
SPARK_ACCOUNT_PAGE = '<any(login,register,"verify-email","forgot-password","reset-password"):page>'


def _site_url(path):
    return f"{current_app.config['SITE_URL'].rstrip('/')}{path}"


def _home_share_images():
    # Open Graph readers prefer the first image. WeChat requests get the square first.
    variants = ("square", "wide") if "micromessenger" in request.user_agent.string.lower() else ("wide", "square")
    images = []
    for variant in variants:
        width, height = SHARE_IMAGE_SIZE[variant]
        images.append({
            "url": _site_url(url_for("share_preview.home_image", variant=variant)),
            "width": width, "height": height, "alt": HOME_PHOTO_ALT,
        })
    return images


@lru_cache(maxsize=4)
def _manifest_entries(path, _mtime_ns):
    try:
        manifest = json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    return {
        source: entry
        for source, entry in manifest.items()
        if isinstance(entry, dict) and isinstance(entry.get("file"), str)
    }


def _manifest():
    # 生产构建里的清单；开发态没有清单时返回空字典。
    path = Path(current_app.config["WEB_DIST_DIR"]) / ".vite" / "manifest.json"
    try:
        mtime_ns = path.stat().st_mtime_ns
    except OSError:
        return {}
    return _manifest_entries(str(path), mtime_ns)


def _built_asset(source):
    entry = _manifest().get(source)
    return f"/{entry['file']}" if entry else None


def _built_page_preloads(source):
    if not source:
        return (), ()
    manifest = _manifest()
    if source not in manifest:
        return (), ()
    scripts = []
    styles = []
    seen_keys = set()
    stack = [source]
    while stack:
        key = stack.pop()
        if key in seen_keys:
            continue
        seen_keys.add(key)
        entry = manifest.get(key)
        if not entry or entry.get("isEntry"):
            continue
        file = entry.get("file")
        if isinstance(file, str) and file.endswith(".js"):
            href = f"/{file}"
            if href not in scripts:
                scripts.append(href)
        css_files = entry.get("css")
        if isinstance(css_files, list):
            for css in css_files:
                if isinstance(css, str) and css.endswith(".css"):
                    href = f"/{css}"
                    if href not in styles:
                        styles.append(href)
        imports = entry.get("imports")
        if isinstance(imports, list):
            for child in reversed(imports):
                if isinstance(child, str) and child not in seen_keys:
                    stack.append(child)
    return tuple(scripts), tuple(styles)


def _home_preload_images():
    # 与 HomeCover 的 picture 互斥选图，竖屏不提前下载横版。
    full = _built_asset("src/assets/home/west-lake-2400.webp")
    if not full:
        return ()
    compact = _built_asset("src/assets/home/west-lake-1600.webp")
    portrait = _built_asset("src/assets/home/west-lake-portrait.webp")
    wide = {"href": full}
    if compact:
        wide["srcset"] = f"{compact} 1600w, {full} 2400w"
    if not portrait:
        return (wide,)
    media = "(max-aspect-ratio: 2/3)"
    wide["media"] = f"not all and {media}"
    return ({"href": portrait, "media": media}, wide)


def _no_store(response):
    response.headers["Cache-Control"] = "private, no-store"
    return response


def _document(title, *, share=None, status=200, preload_images=(), page_module=None):
    dist = Path(current_app.config["WEB_DIST_DIR"])
    preload_scripts, preload_styles = _built_page_preloads(page_module)
    head = render_template(
        "share_head.html",
        title=title,
        share=share,
        preload_images=preload_images,
        preload_scripts=preload_scripts,
        preload_styles=preload_styles,
    )
    try:
        index = (dist / "index.html").read_text(encoding="utf-8")
    except FileNotFoundError:
        # Vite still owns the development UI when there is no production build.
        index = render_template("share_document.html", head=head, status=status,
                                dev_url=share["url"] if share else _site_url(request.full_path.rstrip("?") if status == 200 else "/"))
    else:
        g.share_page_nonce = token_urlsafe(18)
        # 主题脚本与冷打开显影页（D-115）的内联样式共用同一个 nonce。
        index = index.replace("__YINGMO_THEME_NONCE__", g.share_page_nonce)
        index, replaced = TITLE_TAG.subn(lambda _: head, index, count=1)
        if not replaced:
            index = index.replace("</head>", f"{head}\n</head>", 1)
    response = _no_store(make_response(index, status))
    if share:
        response.vary.add("User-Agent")
    return response


def not_found_document():
    return _document("页面不存在 · 映墨", status=404, page_module="src/pages/NotFoundPage.jsx")


@bp.get("/")
def home_page():
    return _document("映墨", share={
        "title": "映墨", "description": HOME_DESCRIPTION, "url": _site_url("/"),
        "type": "website", "images": _home_share_images(),
    }, preload_images=_home_preload_images(), page_module="src/pages/WelcomePage.jsx")


@bp.get("/home", strict_slashes=False)
def legacy_pwa_home():
    return redirect(url_for("share_preview.home_page", source=request.args.get("source")), code=308)


@bp.get("/posts", strict_slashes=False)
@bp.get("/posts/<slug>", strict_slashes=False)
def posts_page(slug=None):
    return _document(
        "文章 · 映墨",
        page_module="src/pages/PostPage.jsx" if slug else "src/pages/PostsPage.jsx",
    )


@bp.get("/album", strict_slashes=False)
def album_page():
    return _document("相册 · 映墨", page_module="src/pages/AlbumPage.jsx")


@bp.get("/notes", strict_slashes=False)
@bp.get("/notes/<int:note_id>", strict_slashes=False)
def notes_page(note_id=None):
    return _document(
        "随记 · 映墨",
        page_module="src/pages/NotePage.jsx" if note_id is not None else "src/pages/NotesPage.jsx",
    )


@bp.get("/archive", strict_slashes=False)
def archive_page():
    return _document("归档 · 映墨", page_module="src/pages/ArchivePage.jsx")


@bp.get("/about", strict_slashes=False)
def about_page():
    return _document("关于 · 映墨", page_module="src/pages/AboutPage.jsx")


@bp.get("/categories", strict_slashes=False)
@bp.get("/categories/<slug>", strict_slashes=False)
def categories_page(slug=None):
    return _document(
        "分类 · 映墨",
        page_module="src/pages/TaxonomyDetailPage.jsx" if slug else "src/pages/TaxonomyIndexPage.jsx",
    )


@bp.get("/tags", strict_slashes=False)
@bp.get("/tags/<slug>", strict_slashes=False)
def tags_page(slug=None):
    return _document(
        "标签 · 映墨",
        page_module="src/pages/TaxonomyDetailPage.jsx" if slug else "src/pages/TagsPage.jsx",
    )


@bp.get("/search", strict_slashes=False)
def search_page():
    return _document("搜索 · 映墨", page_module="src/pages/SearchPage.jsx")


@bp.get("/tools/spark", strict_slashes=False)
def spark_page():
    return _document("续火花 · 映墨", page_module="src/pages/SparkPage.jsx")


@bp.get("/studio", strict_slashes=False)
@bp.get("/studio/<entry>", strict_slashes=False)
@bp.get("/studio/notes/<entry>", strict_slashes=False)
def studio_page(entry=None):
    return _document("写作后台 · 映墨", page_module="src/pages/studio/StudioLayout.jsx")


@bp.get(f"/tools/spark/{SPARK_ACCOUNT_PAGE}", strict_slashes=False)
@bp.get(f"/{SPARK_ACCOUNT_PAGE}", strict_slashes=False, endpoint="legacy_account_page")
def spark_account_page(page):
    # 旧邮件的令牌在 URL 片段中，交给前端连同片段跳转。
    return _document(
        f"{SPARK_ACCOUNT_TITLES[page]} · 续火花 · 映墨",
        page_module=SPARK_ACCOUNT_MODULES.get(page),
    )


_SHARE_JPEG_CACHE_SIZE = 32
_SHARE_JPEG_CACHE = OrderedDict()
_SHARE_JPEG_LOCK = threading.Lock()


def clear_share_jpeg_cache():
    with _SHARE_JPEG_LOCK:
        _SHARE_JPEG_CACHE.clear()


def _share_jpeg_cached(cache_key, loader):
    if cache_key is not None:
        with _SHARE_JPEG_LOCK:
            cached = _SHARE_JPEG_CACHE.get(cache_key)
            if cached is not None:
                _SHARE_JPEG_CACHE.move_to_end(cache_key)
                return send_file(BytesIO(cached), mimetype="image/jpeg", conditional=False, max_age=0)
    payload = loader()
    if cache_key is not None:
        with _SHARE_JPEG_LOCK:
            _SHARE_JPEG_CACHE[cache_key] = payload
            _SHARE_JPEG_CACHE.move_to_end(cache_key)
            while len(_SHARE_JPEG_CACHE) > _SHARE_JPEG_CACHE_SIZE:
                _SHARE_JPEG_CACHE.popitem(last=False)
    return send_file(BytesIO(payload), mimetype="image/jpeg", conditional=False, max_age=0)


def _encode_share_jpeg(source, variant):
    size = SHARE_IMAGE_SIZE[variant]
    try:
        with Image.open(source) as image:
            if "A" in image.getbands() or "transparency" in image.info:
                rgba = image.convert("RGBA")
                rgb = Image.new("RGB", rgba.size, PAPER_COLOR)
                rgb.paste(rgba, mask=rgba.getchannel("A"))
            else:
                rgb = image.convert("RGB")
            preview = ImageOps.fit(rgb, size, method=Image.Resampling.LANCZOS)
            preview.info.clear()
            output = BytesIO()
            preview.save(output, "JPEG", quality=88, optimize=True)
    except OSError:
        abort(404)
    return output.getvalue()


@bp.get("/api/v1/share/home/<any(wide,square):variant>.jpg")
def home_image(variant):
    try:
        mtime_ns = HOME_PHOTO.stat().st_mtime_ns
    except OSError:
        abort(404)
    return _share_jpeg_cached(
        ("home", str(HOME_PHOTO), mtime_ns, variant),
        lambda: _encode_share_jpeg(HOME_PHOTO, variant),
    )


@bp.get("/api/v1/share/covers/<public_id>/<any(wide,square):variant>.jpg")
def cover_image(public_id, variant):
    cover = db.session.scalar(public_post_images().where(
        Media.public_id == public_id, Media.id == Post.cover_media_id,
    ))
    return _share_media_jpeg(cover, variant)


@bp.get("/api/v1/share/album/<public_id>/<any(wide,square):variant>.jpg")
def album_image(public_id, variant):
    photo = db.session.scalar(public_album_images().where(Media.public_id == public_id))
    return _share_media_jpeg(photo, variant)


def _share_media_jpeg(photo, variant):
    if photo is None:
        abort(404)
    known_key = photo.display_key if photo.display_key and photo.display_key != photo.storage_key else None
    cache_key = ("media", photo.public_id, known_key, variant) if known_key else None

    def build():
        display = read_image_display(photo)
        if display is None:
            abort(404)
        return _encode_share_jpeg(BytesIO(display), variant)

    return _share_jpeg_cached(cache_key, build)


@bp.get("/assets/<path:filename>")
@limiter.exempt
def vite_asset(filename):
    renderer_asset = filename in {"mermaid/renderer.html", "mermaid/renderer.js"}
    response = send_from_directory(
        Path(current_app.config["WEB_DIST_DIR"]) / "assets", filename,
        max_age=0 if renderer_asset else 31536000,
    )
    if not renderer_asset:
        response.cache_control.immutable = True
    if filename == "mermaid/renderer.html":
        # Mermaid creates SVG styles during layout. Allow them inside this opaque-origin frame.
        response.headers["X-Frame-Options"] = "SAMEORIGIN"
        response.headers["Content-Security-Policy"] = (
            "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; img-src data:; "
            "base-uri 'none'; form-action 'none'; frame-ancestors 'self'; sandbox allow-scripts"
        )
    return response


@bp.get("/app.webmanifest")
@limiter.exempt
def app_manifest():
    return send_from_directory(
        current_app.config["WEB_DIST_DIR"], "app.webmanifest",
        mimetype="application/manifest+json", max_age=0,
    )


@bp.get("/mark.svg")
def favicon():
    return send_from_directory(WEB_ROOT / "public", "mark.svg")
