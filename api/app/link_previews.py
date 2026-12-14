"""正文里单独成段的链接排成预览（D-180）。

作者写稿时由写作后台请求抓取，结果按网址缓存在 ``link_previews``；读者打开文章只读缓存，
不会替读者去连对方网站。站内文章不抓取，直接用站里的标题、导语和实拍封面。

抓取只连公网地址：每一跳（含跳转）都先解析域名，任何一个地址落在内网、本机、链路本地或保留段就放弃，
连接直接连到已核对的地址，免得解析结果在核对后被换掉。只走 80 / 443 端口，限时、限大小。
"""

from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
import codecs
import hashlib
import http.client
from html.parser import HTMLParser
from io import BytesIO
import ipaddress
import re
import socket
import ssl
from urllib.parse import quote, unquote, urljoin, urlsplit

from flask import current_app
from PIL import Image, ImageOps, UnidentifiedImageError
from sqlalchemy.exc import IntegrityError

from app.common.markdown import render_safe_markdown_document, standalone_links_in_html
from app.common.time import isoformat_utc
from app.extensions import db
from app.media_memory import public_album_images
from app.models import LinkPreview, Media
from app.posts.browsing import plain_excerpt
from app.posts.service import resolve_public_article
from app.storage import get_storage

USER_AGENT = "Mozilla/5.0 (compatible; LinkPreview/1.0)"
TIMEOUT_SECONDS = 6
HTML_LIMIT = 1_500_000
IMAGE_LIMIT = 6_000_000
IMAGE_MAX_PIXELS = 40_000_000
MAX_REDIRECTS = 4
MAX_FETCHES_PER_REQUEST = 6
OK_TTL = timedelta(days=30)
FAILED_TTL = timedelta(hours=1)
THUMBNAIL_WIDTH = 480
THUMBNAIL_MIN_EDGE = 80
TITLE_LIMIT = 300
DESCRIPTION_LIMIT = 600
POST_PATH_RE = re.compile(r"^/posts/([^/?#]+)/?$")
CHARSET_RE = re.compile(rb"""<meta[^>]+charset\s*=\s*["']?\s*([-\w.:]+)""", re.I)
PATH_SAFE = "/%:@!$&'()*+,;=-._~"
QUERY_SAFE = PATH_SAFE + "?"


class FetchError(Exception):
    pass


def url_hash(url):
    return hashlib.sha256(url.encode("utf-8")).hexdigest()


def internal_article_slug(href, site_url=None):
    """站内文章链接（相对的 /posts/x 或本站绝对网址）返回 slug，其余返回 None。"""
    if not href:
        return None
    parts = urlsplit(href)
    if parts.scheme or parts.netloc:
        site = urlsplit(site_url or current_app.config.get("SITE_URL", ""))
        if parts.scheme not in {"http", "https"} or not site.netloc or parts.netloc.lower() != site.netloc.lower():
            return None
    elif not href.startswith("/"):
        return None
    match = POST_PATH_RE.match(parts.path)
    return unquote(match.group(1)) if match else None


def is_external_link(href):
    parts = urlsplit(href or "")
    return parts.scheme in {"http", "https"} and bool(parts.hostname) and internal_article_slug(href) is None


# ---------- 抓取 ----------

def extra_networks():
    """本机代理的 fake-ip 段（如 198.18.0.0/15）只在本地 .env 里显式放行，线上留空。"""
    networks = []
    for item in str(current_app.config.get("LINK_PREVIEW_EXTRA_NETWORKS") or "").split(","):
        if item.strip():
            networks.append(ipaddress.ip_network(item.strip(), strict=False))
    return tuple(networks)


def _public_address(host, port, allowed=()):
    try:
        infos = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
    except (socket.gaierror, UnicodeError) as error:
        raise FetchError("找不到这个网站") from error
    chosen = None
    for _family, _type, _proto, _name, sockaddr in infos:
        ip = ipaddress.ip_address(sockaddr[0].split("%", 1)[0])
        if ip.version == 6 and ip.ipv4_mapped:
            ip = ip.ipv4_mapped
        if (not ip.is_global or ip.is_multicast) and not any(ip in network for network in allowed):
            raise FetchError("不连内网或本机地址")
        chosen = chosen or (sockaddr[0], port)
    if chosen is None:
        raise FetchError("找不到这个网站")
    return chosen


class _PinnedHTTPConnection(http.client.HTTPConnection):
    def __init__(self, host, port, address, timeout):
        super().__init__(host, port, timeout=timeout)
        self._address = address

    def connect(self):
        self.sock = socket.create_connection(self._address, self.timeout)


class _PinnedHTTPSConnection(http.client.HTTPSConnection):
    def __init__(self, host, port, address, timeout):
        super().__init__(host, port, timeout=timeout, context=ssl.create_default_context())
        self._address = address

    def connect(self):
        sock = socket.create_connection(self._address, self.timeout)
        self.sock = self._context.wrap_socket(sock, server_hostname=self.host)


def _http_get(url, *, accept, limit, allowed=()):
    """GET 一个公网网址，返回 (最终网址, Content-Type, 至多 limit + 1 字节的正文)。"""
    for _ in range(MAX_REDIRECTS + 1):
        parts = urlsplit(url)
        if parts.scheme not in {"http", "https"} or not parts.hostname or parts.username or parts.password:
            raise FetchError("只抓 http 与 https 网址")
        try:
            host = parts.hostname.encode("idna").decode("ascii")
            port = parts.port or (443 if parts.scheme == "https" else 80)
        except (UnicodeError, ValueError) as error:
            raise FetchError("网址不合法") from error
        if port not in {80, 443}:
            raise FetchError("只连 80 与 443 端口")
        address = _public_address(host, port, allowed)
        connection_class = _PinnedHTTPSConnection if parts.scheme == "https" else _PinnedHTTPConnection
        connection = connection_class(host, port, address, TIMEOUT_SECONDS)
        target = quote(parts.path or "/", safe=PATH_SAFE)
        if parts.query:
            target += "?" + quote(parts.query, safe=QUERY_SAFE)
        try:
            connection.request("GET", target, headers={
                "User-Agent": USER_AGENT,
                "Accept": accept,
                "Accept-Encoding": "identity",
                "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
            })
            response = connection.getresponse()
            if response.status in {301, 302, 303, 307, 308}:
                location = response.getheader("Location")
                if not location:
                    raise FetchError("跳转没有目标")
                url = urljoin(url, location.strip())
                continue
            if response.status != 200:
                raise FetchError(f"对方返回 {response.status}")
            return url, response.getheader("Content-Type") or "", response.read(limit + 1)
        except (OSError, http.client.HTTPException) as error:
            raise FetchError("连不上这个网站") from error
        finally:
            connection.close()
    raise FetchError("跳转太多")


class _MetaReader(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.meta = {}
        self.title = None
        self._title = None
        self.done = False

    def handle_starttag(self, tag, attrs):
        if self.done:
            return
        if tag == "meta":
            values = {name.lower(): value or "" for name, value in attrs}
            key = (values.get("property") or values.get("name") or "").strip().lower()
            if key and "content" in values:
                self.meta.setdefault(key, values["content"])
        elif tag == "title" and self.title is None:
            self._title = []
        elif tag == "body":
            self.done = True

    def handle_endtag(self, tag):
        if tag == "title" and self._title is not None:
            self.title = "".join(self._title)
            self._title = None
        elif tag == "head":
            self.done = True

    def handle_data(self, data):
        if self._title is not None:
            self._title.append(data)


def _clean(value, limit):
    text = " ".join((value or "").split())
    if len(text) > limit:
        text = text[:limit - 1].rstrip() + "…"
    return text or None


def _decode_html(content_type, raw):
    charset = None
    match = re.search(r"charset=([-\w.:]+)", content_type, re.I)
    if match:
        charset = match.group(1)
    else:
        found = CHARSET_RE.search(raw[:4096])
        charset = found.group(1).decode("ascii", "ignore") if found else None
    try:
        codecs.lookup(charset or "utf-8")
    except LookupError:
        charset = None
    return raw.decode(charset or "utf-8", errors="replace")


def parse_page(page_url, html):
    reader = _MetaReader()
    try:
        reader.feed(html)
        reader.close()
    except Exception:  # 残缺的网页也尽量读出已有的部分
        pass
    meta = reader.meta
    title = meta.get("og:title") or meta.get("twitter:title") or reader.title
    description = meta.get("og:description") or meta.get("twitter:description") or meta.get("description")
    image = next((meta[key] for key in (
        "og:image:secure_url", "og:image", "og:image:url", "twitter:image", "twitter:image:src",
    ) if meta.get(key, "").strip()), None)
    image_url = urljoin(page_url, image.strip()) if image else None
    if image_url and urlsplit(image_url).scheme not in {"http", "https"}:
        image_url = None
    return {
        "title": _clean(title, TITLE_LIMIT),
        "description": _clean(description, DESCRIPTION_LIMIT),
        "image_url": image_url,
    }


def make_thumbnail(raw):
    """对方的配图重新编码成小 WebP：去掉元数据，比例夹在 1:1 到 2:1，宽至多 480。太小的图标不要。"""
    try:
        with Image.open(BytesIO(raw)) as source:
            if source.width * source.height > IMAGE_MAX_PIXELS:
                return None
            source.seek(0)
            image = ImageOps.exif_transpose(source)
            image.load()
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError, EOFError):
        return None
    if min(image.size) < THUMBNAIL_MIN_EDGE:
        return None
    if image.mode in {"RGBA", "LA", "P", "PA"}:
        image = image.convert("RGBA")
        paper = Image.new("RGBA", image.size, (255, 255, 255, 255))
        paper.alpha_composite(image)
        image = paper
    image = image.convert("RGB")
    width, height = image.size
    ratio = min(2.0, max(1.0, width / height))
    crop_width, crop_height = (width, round(width / ratio)) if width / height < ratio else (round(height * ratio), height)
    image = ImageOps.fit(image, (crop_width, crop_height), centering=(0.5, 0.42))
    if image.width > THUMBNAIL_WIDTH:
        image = image.resize((THUMBNAIL_WIDTH, round(THUMBNAIL_WIDTH / ratio)), Image.Resampling.LANCZOS)
    output = BytesIO()
    image.save(output, "WEBP", quality=78, method=4)
    return output.getvalue(), image.width, image.height


def fetch_preview(url, allowed=()):
    """抓一个外站网址。只做网络与图片处理，不碰数据库，可以放进线程池。"""
    try:
        final_url, content_type, raw = _http_get(
            url, accept="text/html,application/xhtml+xml;q=0.9,*/*;q=0.5", limit=HTML_LIMIT, allowed=allowed,
        )
        if not re.match(r"\s*(text/html|application/xhtml\+xml)", content_type, re.I):
            raise FetchError("不是网页")
        page = parse_page(final_url, _decode_html(content_type, raw[:HTML_LIMIT]))
        if not page["title"]:
            raise FetchError("网页没有标题")
        thumbnail = None
        image_missed = False
        if page["image_url"]:
            try:
                _image_url, image_type, image_raw = _http_get(
                    page["image_url"], accept="image/*", limit=IMAGE_LIMIT, allowed=allowed,
                )
                if len(image_raw) <= IMAGE_LIMIT and image_type.lower().startswith("image/") and "svg" not in image_type.lower():
                    thumbnail = make_thumbnail(image_raw)
            except FetchError:
                # 网页取到了、配图没取到（多半是超时）：先排文字，过一阵再补图。
                image_missed = True
        return {
            "ok": True, "title": page["title"], "description": page["description"],
            "thumbnail": thumbnail, "image_missed": image_missed,
        }
    except FetchError as error:
        return {"ok": False, "error": str(error)[:120]}


# ---------- 缓存 ----------

def _aware(value):
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def _needs_fetch(row, now):
    if row is None:
        return True
    settled = row.ok and not row.error
    return now - _aware(row.fetched_at) > (OK_TTL if settled else FAILED_TTL)


def _store(row, url, result, now):
    storage = get_storage()
    old_key = row.image_key if row is not None else None
    if row is None:
        row = LinkPreview(url=url, url_sha256=url_hash(url))
        db.session.add(row)
    row.fetched_at = now
    row.ok = result["ok"]
    row.error = result.get("error")
    if not result["ok"]:
        # 抓不到时保留上次成功的内容，过一阵再试。
        return row, None
    row.title = result["title"]
    row.description = result["description"]
    thumbnail = result.get("thumbnail")
    if result.get("image_missed"):
        row.error = "配图没取到"
        if row.image_key:
            # 上次的小图还在就先留着。
            return row, None
    if thumbnail:
        content, width, height = thumbnail
        public_id = LinkPreview.new_image_id()
        key = f"link-previews/{public_id}.webp"
        storage.put(key, content, "image/webp")
        row.image_public_id, row.image_key, row.image_width, row.image_height = public_id, key, width, height
    else:
        row.image_public_id = row.image_key = row.image_width = row.image_height = None
    return row, old_key if old_key and old_key != row.image_key else None


def cached_previews(urls):
    hashes = {url_hash(url): url for url in urls}
    if not hashes:
        return {}
    rows = db.session.scalars(db.select(LinkPreview).where(LinkPreview.url_sha256.in_(hashes))).all()
    return {row.url: row for row in rows}


def refresh_previews(urls):
    """作者写稿时调用：没抓过或过期的网址抓一次（每次至多 6 个，并行），结果写进缓存。"""
    rows = cached_previews(urls)
    if not current_app.config.get("LINK_PREVIEW_FETCH", True):
        return rows
    now = datetime.now(timezone.utc)
    due = [url for url in urls if _needs_fetch(rows.get(url), now)][:MAX_FETCHES_PER_REQUEST]
    if not due:
        return rows
    allowed = extra_networks()
    with ThreadPoolExecutor(max_workers=min(4, len(due))) as pool:
        results = list(pool.map(lambda url: fetch_preview(url, allowed), due))
    stale_keys, written_keys = [], []
    for url, result in zip(due, results):
        previous = rows.get(url)
        previous_key = previous.image_key if previous is not None else None
        row, stale = _store(previous, url, result, now)
        rows[url] = row
        if row.image_key and row.image_key != previous_key:
            written_keys.append(row.image_key)
        if stale:
            stale_keys.append(stale)
    storage = get_storage()
    try:
        db.session.commit()
    except IntegrityError:
        # 写作后台连着改了两次正文，另一个请求刚存下同一个网址：用它的结果。
        db.session.rollback()
        for key in written_keys:
            storage.delete(key)
        return cached_previews(urls)
    for key in stale_keys:
        storage.delete(key)
    return rows


# ---------- 给页面的数据 ----------

def _post_preview(href, slug):
    post, current = resolve_public_article(slug)
    if post is None:
        return None
    cover = None
    if post.cover_media_id:
        cover = db.session.scalar(public_album_images().where(
            Media.id == post.cover_media_id, Media.bound_id == post.id,
        ))
    summary = (post.summary or "").strip() or plain_excerpt(post, 120)
    return {
        "kind": "post",
        "url": href,
        "path": f"/posts/{current}",
        "title": post.title,
        "description": _clean(summary, 240),
        "published_at": isoformat_utc(post.published_at),
        "image": cover.public_image_dict() if cover else None,
    }


def link_previews_for_html(html, *, fetch=False):
    """正文里单独成段的链接，按出现顺序给出预览；外站抓不到的、站内读不到的不列。"""
    hrefs = list(dict.fromkeys(standalone_links_in_html(html or "")))
    external = [href for href in hrefs if is_external_link(href)]
    rows = refresh_previews(external) if fetch else cached_previews(external)
    previews = []
    for href in hrefs:
        slug = internal_article_slug(href)
        if slug is not None:
            item = _post_preview(href, slug)
        else:
            row = rows.get(href)
            item = row.to_dict() if row is not None and row.ok else None
        if item:
            previews.append(item)
    return previews


def link_previews_for_markdown(body, *, fetch=False):
    return link_previews_for_html(render_safe_markdown_document(body or "")["html"], fetch=fetch)
