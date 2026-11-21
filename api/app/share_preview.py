import re
from io import BytesIO
from pathlib import Path
from secrets import token_urlsafe
from urllib.parse import urlencode

from flask import (
    Blueprint, abort, current_app, g, make_response, redirect, render_template,
    request, send_file, send_from_directory, url_for,
)
from PIL import Image, ImageOps

from app.common.time import isoformat_utc
from app.config import BASE_DIR
from app.extensions import db, limiter
from app.media_memory import public_album_images, public_post_images, read_image_display
from app.models import Media, Post
from app.posts.body import plain_excerpt
from app.posts.service import resolve_public_article


bp = Blueprint("share_preview", __name__)

WEB_ROOT = BASE_DIR.parent / "web"
HOME_PHOTO = WEB_ROOT / "src/assets/story/hero-desk.jpg"
HOME_DESCRIPTION = "映墨是我的博客。做东西的时候随手拍几张，做完了，把过程写清楚。"
HOME_PHOTO_ALT = "窗边的书桌放着相机和网页草图，一双手正在电脑前打字"
ALBUM_DESCRIPTION = "映墨公开文章里的照片。点开看大图，也可以读回所在的文章。"
SHARE_IMAGE_SIZE = {"wide": (1200, 675), "square": (600, 600)}
PAPER_COLOR = "#fbf9f7"
TITLE_TAG = re.compile(r"<title\b[^>]*>.*?</title>", re.IGNORECASE | re.DOTALL)


def _site_url(path):
    return f"{current_app.config['SITE_URL'].rstrip('/')}{path}"


def _share_images(cover=None, *, endpoint="share_preview.cover_image"):
    if cover is None:
        endpoint = "share_preview.home_image"
    params = {"public_id": cover.public_id} if cover else {}
    alt = cover.alt_text if cover else HOME_PHOTO_ALT
    # Open Graph readers prefer the first image. WeChat requests get the square first.
    variants = ("square", "wide") if "micromessenger" in request.user_agent.string.lower() else ("wide", "square")
    images = []
    for variant in variants:
        width, height = SHARE_IMAGE_SIZE[variant]
        images.append({
            "url": _site_url(url_for(endpoint, variant=variant, **params)),
            "width": width, "height": height, "alt": alt,
        })
    return images


def _no_store(response):
    response.headers["Cache-Control"] = "private, no-store"
    return response


def _document(title, *, share=None, status=200):
    dist = Path(current_app.config["WEB_DIST_DIR"])
    head = render_template("share_head.html", title=title, share=share)
    try:
        index = (dist / "index.html").read_text(encoding="utf-8")
    except FileNotFoundError:
        # Vite still owns the development UI when there is no production build.
        index = render_template("share_document.html", head=head, status=status,
                                dev_url=share["url"] if share else _site_url(request.path if status == 200 else "/"))
    else:
        g.share_page_nonce = token_urlsafe(18)
        index = index.replace("__YINGMO_THEME_NONCE__", g.share_page_nonce, 1)
        index, replaced = TITLE_TAG.subn(lambda _: head, index, count=1)
        if not replaced:
            index = index.replace("</head>", f"{head}\n</head>", 1)
    response = _no_store(make_response(index, status))
    if share:
        response.vary.add("User-Agent")
    return response


@bp.get("/")
def home_page():
    return _document("映墨", share={
        "title": "映墨", "description": HOME_DESCRIPTION, "url": _site_url("/"),
        "type": "website", "images": _share_images(),
    })


@bp.get("/album", strict_slashes=False)
def album_page():
    photo = db.session.scalar(public_album_images().order_by(Media.created_at.desc(), Media.id.desc()).limit(1))
    return _document("相册 · 映墨", share={
        "title": "相册", "description": ALBUM_DESCRIPTION, "url": _site_url(url_for("share_preview.album_page")),
        "type": "website", "images": _share_images(photo, endpoint="share_preview.album_image"),
    })


@bp.get("/studio", strict_slashes=False)
@bp.get("/studio/<path:entry>", strict_slashes=False)
def studio_page(entry=None):
    return _document("写作后台 · 映墨")


@bp.get("/posts/<slug>", strict_slashes=False)
def article_page(slug):
    post, current = resolve_public_article(slug)
    if current is None:
        return _document("页面不存在 · 映墨", status=404)

    path = url_for("share_preview.article_page", slug=current)
    if current != slug:
        query = urlencode(list(request.args.items(multi=True)))
        return _no_store(redirect(f"{path}?{query}" if query else path, code=301))

    cover = None
    if post.cover_media_id is not None:
        cover = db.session.scalar(public_post_images().where(Media.id == post.cover_media_id, Post.id == post.id))
    title = post.title or "没有标题的文章"
    description = " ".join(plain_excerpt(post, 180).split()) or HOME_DESCRIPTION
    return _document(f"{title} · 映墨", share={
        "title": title, "description": description, "url": _site_url(path), "type": "article",
        "images": _share_images(cover), "published_at": isoformat_utc(post.published_at),
    })


def _share_jpeg(source, variant):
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
    output.seek(0)
    return send_file(output, mimetype="image/jpeg", conditional=False, max_age=0)


@bp.get("/api/v1/share/home/<any(wide,square):variant>.jpg")
def home_image(variant):
    return _share_jpeg(HOME_PHOTO, variant)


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
    display = read_image_display(photo)
    if display is None:
        abort(404)
    return _share_jpeg(BytesIO(display), variant)


@bp.get("/assets/<path:filename>")
@limiter.exempt
def vite_asset(filename):
    response = send_from_directory(Path(current_app.config["WEB_DIST_DIR"]) / "assets", filename, max_age=31536000)
    response.cache_control.immutable = True
    return response


@bp.get("/mark.svg")
def favicon():
    return send_from_directory(WEB_ROOT / "public", "mark.svg")
