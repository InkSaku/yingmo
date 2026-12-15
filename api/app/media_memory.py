from io import BytesIO

from PIL import Image, ImageOps, UnidentifiedImageError
from sqlalchemy import and_, func, or_

from app.access import can_read_post, post_access, readable_post_predicate
from app.common.auth import is_author
from app.extensions import db
from app.models import ArticleSlug, Media, MediaKind, Post, PostType
from app.models.media import NOTEBOOK_IMAGE_PREFIX
from app.posts.browsing import serialize_browse_post
from app.storage import get_storage


# 三档派生图的长边。前端 web/src/media/PublicImage.jsx 按显示尺寸选档，改这里要同步改那边。
DISPLAY_MAX_SIZE = (2560, 2560)
MEDIUM_MAX_SIZE = (1280, 1280)
THUMBNAIL_MAX_SIZE = (640, 640)


def display_storage_key(public_id):
    return f"displays/{public_id}.webp"


def medium_storage_key(public_id):
    return f"mediums/{public_id}.webp"


def _encode_medium(display):
    """展示图长边不超过 1280 时返回 None：再缩没有意义，前端直接用展示图。"""
    if max(display.size) <= max(MEDIUM_MAX_SIZE):
        return None
    medium = display.copy()
    medium.thumbnail(MEDIUM_MAX_SIZE)
    buffer = BytesIO()
    medium.save(buffer, "WEBP", quality=82, method=6)
    return buffer.getvalue()


def encode_image_derivatives(image):
    """Return metadata-free display, medium (or None) and thumbnail WebP payloads."""
    display = image.copy()
    display.thumbnail(DISPLAY_MAX_SIZE)
    if display.mode not in ("RGB", "RGBA"):
        display = display.convert("RGBA" if "transparency" in display.info or "A" in display.getbands() else "RGB")
    display.info.clear()
    display_buffer = BytesIO()
    display.save(display_buffer, "WEBP", quality=90, method=6)

    thumbnail = display.copy()
    thumbnail.thumbnail(THUMBNAIL_MAX_SIZE)
    thumbnail_buffer = BytesIO()
    thumbnail.save(thumbnail_buffer, "WEBP", quality=82, method=6)
    return display_buffer.getvalue(), _encode_medium(display), thumbnail_buffer.getvalue()


def ensure_image_display(media):
    if media.kind == MediaKind.LIVE_PHOTO_VIDEO:
        return media.storage_key
    storage = get_storage()
    if media.display_key and media.display_key != media.storage_key and storage.exists(media.display_key):
        return media.display_key
    try:
        with Image.open(BytesIO(storage.read(media.storage_key))) as image:
            display_bytes, _, _ = encode_image_derivatives(ImageOps.exif_transpose(image))
    except (FileNotFoundError, UnidentifiedImageError, OSError):
        return None
    key = display_storage_key(media.public_id)
    storage.put(key, display_bytes, "image/webp")
    media.display_key = key
    db.session.commit()
    return key


def _load_image_display(media, load):
    if media.display_key and media.display_key != media.storage_key:
        stored = load(media.display_key)
        if stored is not None:
            return stored
    key = ensure_image_display(media)
    return load(key) if key else None


def read_image_display(media):
    return _load_image_display(media, get_storage().read_if_exists)


def open_image_display(media):
    """同 read_image_display，但只打开供逐块发送，返回（流, 字节数）或 None。"""
    return _load_image_display(media, get_storage().open_if_exists)


def create_image_medium(media):
    """给还没有中间图的旧图补一档，从已去掉元数据的展示图缩。不提交事务。"""
    payload = read_image_display(media)
    if payload is None:
        return False
    try:
        with Image.open(BytesIO(payload)) as display:
            medium = _encode_medium(display)
    except (UnidentifiedImageError, OSError):
        return False
    if medium is None:
        return False
    key = medium_storage_key(media.public_id)
    get_storage().put(key, medium, "image/webp")
    media.medium_key = key
    return True


def public_post_images():
    return (
        db.select(Media, Post, ArticleSlug.slug)
        .join(Post, and_(Media.bound_type == "post", Media.bound_id == Post.id, Media.owner_id == Post.author_id))
        .outerjoin(ArticleSlug, ArticleSlug.current_post_id == Post.id)
        .where(
            Media.status == "active",
            Media.deleted_at.is_(None),
            Media.kind.in_((MediaKind.IMAGE, MediaKind.LIVE_PHOTO_IMAGE)),
            readable_post_predicate(None),
            or_(
                # 随记把附件作为正文的一部分展示。
                Post.post_type == PostType.NOTE.value,
                and_(
                    Post.post_type == PostType.ARTICLE.value,
                    ArticleSlug.id.is_not(None),
                    or_(Media.id == Post.cover_media_id, Media.shown_in_body.is_(True)),
                ),
            ),
        )
    )


def public_album_images():
    # 相册只收实拍照片：排除标记为插画的媒体，也排除 Notebook 导入器自动提取的图表附件（D-071）。
    return public_post_images().where(
        Media.is_illustration.is_(False),
        func.coalesce(Media.original_filename, "").notlike(f"{NOTEBOOK_IMAGE_PREFIX}%"),
    )


def is_current_author_avatar(media):
    if (
        media is None
        or media.kind != MediaKind.IMAGE
        or media.bound_type != "avatar"
        or media.status != "active"
        or media.deleted_at is not None
    ):
        return False
    owner = media.owner
    return is_author(owner) and media.bound_id == owner.id and owner.avatar_media_id == media.id


def can_read_media(actor, media):
    if media is None or media.status != "active" or media.deleted_at is not None:
        return False
    if media.bound_type == "avatar":
        return is_author(actor) or is_current_author_avatar(media)
    if actor is None:
        visible = public_post_images().where(Media.id == media.id).with_only_columns(Media.id)
        return db.session.scalar(visible) is not None
    if media.owner_id == actor.id and media.bound_type is None:
        return True
    if media.bound_type == "post":
        return can_read_post(actor.id, post_access(media.bound_id))
    return media.owner_id == actor.id


def _logical_parts(media):
    if media.live_photo_pair_id:
        pair = db.session.scalars(
            db.select(Media).where(Media.live_photo_pair_id == media.live_photo_pair_id)
        ).all()
        image = next((item for item in pair if item.kind == MediaKind.LIVE_PHOTO_IMAGE), None)
        video = next((item for item in pair if item.kind == MediaKind.LIVE_PHOTO_VIDEO), None)
        return image, video, pair
    return (media if media.kind == MediaKind.IMAGE else None), None, [media]


def logical_media_item(actor, media, *, management=False, post=None):
    image, video, pair = _logical_parts(media)
    if image is None or (media.live_photo_pair_id and video is None):
        return None
    if management:
        if any(item.owner_id != actor.id or item.deleted_at is not None for item in pair):
            return None
    elif any(not can_read_media(actor, item) for item in pair):
        return None

    if post is None and image.bound_type == "post":
        post = db.session.get(Post, image.bound_id)
    post_data = serialize_browse_post(post) if post else None
    if post_data:
        post_data.pop("display_media", None)

    image_data = image.to_dict(include_manage_paths=management)
    video_data = video.to_dict(include_manage_paths=management) if video else None
    if management and image.status != "active":
        image_data["display_path"] = image_data["manage_path"]
        image_data["read_path"] = image_data["manage_path"]
    item = {
        "id": image.public_id,
        "kind": "live_photo" if video else "image",
        "image": image_data,
        "video": video_data,
        "live_photo_pair_id": image.live_photo_pair_id,
        "live_photo_manifest_path": image_data.get("live_photo_manifest_path"),
        "post": post_data,
        "author": post_data.get("author") if post_data else image.owner.public_dict(),
        "occurred_at": post_data.get("semantic_time") if post_data else image_data["created_at"],
        "location": post_data.get("location") if post_data else None,
        "permissions": {
            "can_download_original": image.owner_id == actor.id,
        },
    }
    if management:
        item["manage"] = {
            "media_ids": [part.id for part in pair],
            "status": image.status,
            "alt_text": image.alt_text,
            "bound_type": image.bound_type,
            "bound_id": image.bound_id,
        }
    if image.owner_id == actor.id:
        item["downloads"] = [
            {
                "kind": "video" if part.kind == MediaKind.LIVE_PHOTO_VIDEO else "image",
                "filename": part.original_filename,
                "path": part.to_dict(include_manage_paths=True)["original_download_path"],
            }
            for part in pair
        ]
    return item


def resolve_logical_media(actor, public_id):
    media = db.session.scalar(db.select(Media).where(Media.public_id == public_id))
    if media is None:
        return None
    management = media.owner_id == actor.id and media.deleted_at is None
    return logical_media_item(actor, media, management=management)
