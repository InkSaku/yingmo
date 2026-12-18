from datetime import datetime, timedelta
from io import BytesIO
import hashlib
import mimetypes
import re
from pathlib import Path
import shutil
import subprocess
import tempfile
import uuid

from flask import Blueprint, current_app, g, make_response, request, send_file
from flask_jwt_extended import jwt_required
from PIL import Image, ImageOps, UnidentifiedImageError
from sqlalchemy import func

from app.attachments import apply_attachment_preview, can_read_attachment
from app.common.auth import current_account, current_user
from app.common.markdown import remove_media_placeholders
from app.common.pagination import descending_cursor_page, pagination_meta, parse_pagination
from app.common.responses import error_response, success_response
from app.extensions import db, limiter
from app.models import Attachment, LinkPreview, Media, Post, PostType, User
from app.media_memory import (
    can_read_media,
    display_storage_key,
    encode_image_derivatives,
    medium_storage_key,
    public_album_images,
    open_image_display,
    logical_media_item,
    resolve_logical_media,
)
from app.posts.browsing import public_article_reference, public_note_reference
from app.storage import get_storage

bp=Blueprint("uploads",__name__)
ALLOWED_FORMATS={
    "JPEG":("image/jpeg",".jpg"),
    "PNG":("image/png",".png"),
    "WEBP":("image/webp",".webp"),
    "HEIF":("image/heic",".heic"),
    "GIF":("image/gif",".gif"),
    "BMP":("image/bmp",".bmp"),
    "TIFF":("image/tiff",".tiff"),
    "AVIF":("image/avif",".avif"),
}


def _author_upload():
    return current_user() is not None


# 这几个接口只有作者能用。作者导入一篇多图的 Notebook 就会超过次数，所以只限制其他账号的请求（D-198）。
upload_limit = limiter.limit(lambda: current_app.config["RATE_LIMIT_UPLOAD"], exempt_when=_author_upload)


def _paths(public_id,ext):
    return f"images/{public_id}{ext}",f"thumbnails/{public_id}.webp"


def _video_path(public_id,ext):
    return f"live-photo-videos/{public_id}{ext}"


def _video_display_path(public_id):
    return f"live-photo-displays/{public_id}.mp4"


def _captured_at(raw):
    """读取照片 EXIF 里的拍摄时间（DateTimeOriginal），返回当地时间 'YYYY-MM-DDTHH:MM'。
    只在上传响应里返回给上传者，用来建议随记的“发生时间”；不保存，也不读取或返回 GPS。"""
    try:
        exif = Image.open(BytesIO(raw)).getexif()
        detail = exif.get_ifd(0x8769)
        value = detail.get(36867) or detail.get(36868) or exif.get(306)
    except Exception:
        return None
    if isinstance(value, bytes):
        value = value.decode("ascii", "ignore")
    match = re.match(r"^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}):(\d{2})", str(value or "").strip())
    if not match:
        return None
    year, month, day, hour, minute = (int(part) for part in match.groups())
    try:
        captured = datetime(year, month, day, hour, minute)
    except ValueError:
        return None
    if captured.year < 1990 or captured > datetime.now() + timedelta(days=2):
        return None
    return captured.strftime("%Y-%m-%dT%H:%M")


def _read_image(file):
    raw=file.read(current_app.config["IMAGE_MAX_BYTES"]+1)
    if len(raw)>current_app.config["IMAGE_MAX_BYTES"]:
        raise ValueError("too_large")
    try:
        probe=Image.open(BytesIO(raw)); fmt=probe.format; probe.verify()
        if fmt not in ALLOWED_FORMATS:
            raise ValueError("unsupported")
        image=Image.open(BytesIO(raw)); image.load()
        # Display the first frame/page while retaining the untouched original.
        image=ImageOps.exif_transpose(image)
    except (UnidentifiedImageError, OSError, SyntaxError):
        raise ValueError("invalid")
    return raw,image,fmt


def _read_live_video(file):
    raw=file.read(current_app.config["IMAGE_MAX_BYTES"]+1)
    if len(raw)>current_app.config["IMAGE_MAX_BYTES"]:
        raise ValueError("too_large")
    if len(raw)<12 or b"ftyp" not in raw[:32]:
        raise ValueError("invalid")
    quicktime=b"qt  " in raw[:32]
    return raw,("video/quicktime" if quicktime else "video/mp4"),(".mov" if quicktime else ".mp4")


def _browser_video(raw, source_suffix):
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        return raw, False
    with tempfile.TemporaryDirectory(prefix="yingmo-live-") as directory:
        source = Path(directory) / f"source{source_suffix}"
        target = Path(directory) / "display.mp4"
        source.write_bytes(raw)
        try:
            result = subprocess.run(
                [
                    ffmpeg, "-hide_banner", "-loglevel", "error", "-y",
                    "-i", str(source), "-map_metadata", "-1",
                    "-c:v", "libx264", "-preset", "veryfast", "-crf", "23",
                    "-pix_fmt", "yuv420p", "-movflags", "+faststart",
                    "-an", str(target),
                ],
                capture_output=True,
                check=False,
                timeout=60,
            )
        except (OSError, subprocess.TimeoutExpired):
            return raw, False
        if result.returncode != 0 or not target.exists() or target.stat().st_size == 0:
            return raw, False
        return target.read_bytes(), True


def _write_image_files(raw,image,fmt,public_id):
    mime,ext=ALLOWED_FORMATS[fmt]
    original,thumb=_paths(public_id,ext)
    display=display_storage_key(public_id)
    get_storage().put(original,raw,mime)
    display_bytes,medium_bytes,thumbnail_bytes=encode_image_derivatives(image)
    get_storage().put(display,display_bytes,"image/webp")
    medium=medium_storage_key(public_id) if medium_bytes else None
    if medium:
        get_storage().put(medium,medium_bytes,"image/webp")
    get_storage().put(thumb,thumbnail_bytes,"image/webp")
    return mime,original,display,medium,thumb


@bp.post("/images")
@jwt_required(locations=["headers"])
@upload_limit
def upload_image():
    actor=current_user()
    if actor is None:
        return error_response("ACCOUNT_RESTRICTED","当前账号无法继续使用。",403)
    file=request.files.get("file")
    if file is None:
        return error_response("VALIDATION_ERROR","缺少 file。",422)
    try:
        raw,image,fmt=_read_image(file)
    except ValueError as error:
        if str(error)=="too_large":
            return error_response("PAYLOAD_TOO_LARGE","图片不得超过 15 MB。",413)
        if str(error)=="unsupported":
            return error_response("VALIDATION_ERROR","图片格式暂不支持，请选择 JPEG/JPG、PNG、WebP、HEIC/HEIF、GIF、BMP、TIFF 或 AVIF 图片。",422)
        return error_response("VALIDATION_ERROR","文件不是有效图片。",422)
    public_id=str(uuid.uuid4())
    mime,original,display,medium,thumb=_write_image_files(raw,image,fmt,public_id)
    content_sha256=hashlib.sha256(raw).hexdigest()
    duplicate=db.session.scalar(db.select(Media).where(
        Media.owner_id==actor.id,
        Media.content_sha256==content_sha256,
        Media.deleted_at.is_(None),
    ).order_by(Media.id.asc()))
    media=Media(
        public_id=public_id,owner_id=actor.id,kind="image",mime_type=mime,
        byte_size=len(raw),width=image.width,height=image.height,
        storage_key=original,display_key=display,medium_key=medium,thumbnail_key=thumb,content_sha256=content_sha256,
        original_filename=Path(file.filename or "image").name[:255],
    )
    db.session.add(media); db.session.commit()
    data=media.to_dict(include_manage_paths=True)
    data["duplicate_of_id"]=duplicate.id if duplicate else None
    data["captured_at"]=_captured_at(raw)
    return success_response(data,201)


@bp.post("/live-photos")
@jwt_required(locations=["headers"])
@upload_limit
def upload_live_photo():
    actor=current_user()
    if actor is None:
        return error_response("ACCOUNT_RESTRICTED","当前账号无法继续使用。",403)
    image_file=request.files.get("image"); video_file=request.files.get("video")
    if image_file is None or video_file is None:
        return error_response("VALIDATION_ERROR","Live Photo 需要 image 和 video。",422)
    try:
        image_raw,image_obj,image_fmt=_read_image(image_file)
        video_raw,video_mime,video_ext=_read_live_video(video_file)
    except ValueError as error:
        if str(error)=="too_large":
            return error_response("PAYLOAD_TOO_LARGE","Live Photo 单文件不得超过 15 MB。",413)
        return error_response("VALIDATION_ERROR","Live Photo 文件格式不合法。",422)
    pair_id=str(uuid.uuid4()); image_public_id=str(uuid.uuid4()); video_public_id=str(uuid.uuid4())
    image_mime,image_path,display_path,medium_path,thumb_path=_write_image_files(
        image_raw,image_obj,image_fmt,image_public_id
    )
    video_path=_video_path(video_public_id,video_ext)
    video_display_bytes,converted=_browser_video(video_raw,video_ext)
    video_display_path=_video_display_path(video_public_id) if converted else video_path
    get_storage().put(video_path,video_raw,video_mime)
    if converted:
        get_storage().put(video_display_path,video_display_bytes,"video/mp4")
    image_media=Media(
        public_id=image_public_id,owner_id=actor.id,kind="live_photo_image",mime_type=image_mime,
        byte_size=len(image_raw),width=image_obj.width,height=image_obj.height,
        storage_key=image_path,display_key=display_path,medium_key=medium_path,thumbnail_key=thumb_path,
        live_photo_pair_id=pair_id,content_sha256=hashlib.sha256(image_raw).hexdigest(),
        original_filename=Path(image_file.filename or "live-photo-image").name[:255],
    )
    video_media=Media(
        public_id=video_public_id,owner_id=actor.id,kind="live_photo_video",mime_type=video_mime,
        byte_size=len(video_raw),storage_key=video_path,display_key=video_display_path,
        live_photo_pair_id=pair_id,content_sha256=hashlib.sha256(video_raw).hexdigest(),
        original_filename=Path(video_file.filename or "live-photo-video").name[:255],
    )
    db.session.add_all([image_media,video_media]); db.session.commit()
    image_data=image_media.to_dict()
    image_data["captured_at"]=_captured_at(image_raw)
    return success_response({
        "pair_id":pair_id,"image":image_data,"video":video_media.to_dict(),
    },201)


@bp.post("/<int:media_id>/bind")
@jwt_required(locations=["headers"])
def bind(media_id):
    actor=current_user(); media=db.session.get(Media,media_id); data=request.get_json(silent=True) or {}
    if actor is None:
        return error_response("ACCOUNT_RESTRICTED","当前账号无法继续使用。",403)
    if media is None or media.owner_id!=actor.id or media.status!="active" or media.deleted_at is not None:
        return error_response("RESOURCE_NOT_FOUND","媒体不存在。",404)
    bound_type=data.get("bound_type"); bound_id=data.get("bound_id")
    pair=[media]
    if media.live_photo_pair_id:
        pair=db.session.scalars(db.select(Media).where(Media.live_photo_pair_id==media.live_photo_pair_id)).all()
        if len(pair)!=2 or any(item.owner_id!=actor.id for item in pair):
            return error_response("RESOURCE_NOT_FOUND","Live Photo 配对不存在。",404)
    if bound_type=="post":
        target=db.session.get(Post,bound_id) if isinstance(bound_id,int) else None
        if target is None or target.author_id!=actor.id or target.deleted_at is not None:
            return error_response("RESOURCE_NOT_FOUND","Post 不存在。",404)
    elif bound_type=="avatar":
        if bound_id!=actor.id or any(item.kind=="live_photo_video" for item in pair):
            return error_response("PERMISSION_DENIED","只能绑定自己的头像。",403)
    else:
        return error_response("VALIDATION_ERROR","bound_type 不合法。",422)
    if any(item.bound_type is not None and (item.bound_type!=bound_type or item.bound_id!=bound_id) for item in pair):
        return error_response("CONFLICT","媒体已绑定到其他资源。",409)
    for item in pair:
        item.bound_type=bound_type; item.bound_id=bound_id
    db.session.commit()
    return success_response({"media":[item.to_dict() for item in pair]})


@bp.delete("/<int:media_id>/bind")
@jwt_required(locations=["headers"])
def unbind(media_id):
    actor=current_user(); media=db.session.get(Media,media_id)
    if actor is None:
        return error_response("ACCOUNT_RESTRICTED","当前账号无法继续使用。",403)
    if media is None or media.owner_id!=actor.id or media.deleted_at is not None:
        return error_response("RESOURCE_NOT_FOUND","媒体不存在。",404)

    pair=[media]
    if media.live_photo_pair_id:
        pair=db.session.scalars(
            db.select(Media).where(Media.live_photo_pair_id==media.live_photo_pair_id)
        ).all()
        if len(pair)!=2 or any(item.owner_id!=actor.id or item.deleted_at is not None for item in pair):
            return error_response("RESOURCE_NOT_FOUND","Live Photo 配对不存在。",404)

    bindings={(item.bound_type,item.bound_id) for item in pair}
    if len(bindings)>1:
        return error_response("CONFLICT","Live Photo 绑定状态不一致。",409)
    bound_type,bound_id=next(iter(bindings))
    media_ids={item.id for item in pair}

    if bound_type=="post":
        target=db.session.get(Post,bound_id)
        if target:
            target.body=remove_media_placeholders(target.body,media_ids)
            if target.cover_media_id in media_ids:
                target.cover_media_id=None
    elif bound_type=="avatar":
        target=db.session.get(User,bound_id)
        if target and target.avatar_media_id in media_ids:
            target.avatar_media_id=None
    elif bound_type is not None:
        return error_response("CONFLICT","媒体绑定类型不受支持。",409)

    for item in pair:
        item.bound_type=None; item.bound_id=None
    db.session.commit()
    return success_response({
        "unbound_from":{"bound_type":bound_type,"bound_id":bound_id} if bound_type else None,
        "media":[item.to_dict(include_manage_paths=True) for item in pair],
    })


@bp.get("/live-photos/<pair_id>")
@jwt_required(locations=["headers"])
def live_photo(pair_id):
    actor=current_user()
    if actor is None:
        return error_response("ACCOUNT_RESTRICTED","当前账号无法继续使用。",403)
    items=db.session.scalars(db.select(Media).where(Media.live_photo_pair_id==pair_id)).all()
    if len(items)!=2 or any(not can_read_media(actor,item) for item in items):
        return error_response("RESOURCE_NOT_FOUND","Live Photo 不存在。",404)
    image_item=next((item for item in items if item.kind=="live_photo_image"),None)
    video_item=next((item for item in items if item.kind=="live_photo_video"),None)
    if image_item is None or video_item is None:
        return error_response("RESOURCE_NOT_FOUND","Live Photo 不存在。",404)
    return success_response({
        "pair_id":pair_id,
        "image":image_item.to_dict(),
        "video":video_item.to_dict(),
        "image_path":f"/api/v1/uploads/images/{image_item.public_id}",
        "thumbnail_path":f"/api/v1/uploads/images/{image_item.public_id}/thumbnail",
        "video_path":f"/api/v1/uploads/images/{video_item.public_id}",
    })


def _public_media_etag(variant, media, storage_key):
    if not storage_key:
        return None
    return hashlib.sha256(f"{variant}:{media.public_id}:{storage_key}".encode("utf-8")).hexdigest()[:24]


def _conditional_not_modified(etag):
    if not etag or not request.if_none_match.contains(etag):
        return None
    g.conditional_public_media = True
    response = make_response("", 304)
    response.set_etag(etag)
    response.headers["Cache-Control"] = "private, no-cache"
    response.vary.add("Authorization")
    return response


def _send_stored(stored, mimetype, **options):
    """把存储里的文件边读边发，不先整份读进内存（D-188）。"""
    stream, size = stored
    response = send_file(stream, mimetype=mimetype, conditional=False, max_age=0, **options)
    response.content_length = size
    return response


def _media_file_response(stored, mimetype, *, conditional_etag=None):
    response = _send_stored(stored, mimetype)
    if conditional_etag:
        g.conditional_public_media = True
        response.set_etag(conditional_etag)
        response.headers["Cache-Control"] = "private, no-cache"
        response.vary.add("Authorization")
        response.headers.pop("Pragma", None)
        response.headers.pop("Expires", None)
    return response


@bp.get("/images/<public_id>")
@limiter.exempt
@jwt_required(optional=True, locations=["headers"])
def image(public_id):
    actor=current_user(); media=db.session.scalar(db.select(Media).where(Media.public_id==public_id))
    if media is None or not can_read_media(actor,media):
        return error_response("RESOURCE_NOT_FOUND","媒体不存在。",404)
    allow_conditional = actor is None and not request.headers.get("Authorization")
    if media.kind=="live_photo_video":
        storage_key = media.display_key or media.storage_key
        etag = _public_media_etag("video", media, storage_key) if allow_conditional else None
        if (not_modified := _conditional_not_modified(etag)) is not None:
            return not_modified
        stored=get_storage().open_if_exists(storage_key)
    else:
        known_key = media.display_key if media.display_key and media.display_key != media.storage_key else None
        etag = _public_media_etag("display", media, known_key) if allow_conditional else None
        if (not_modified := _conditional_not_modified(etag)) is not None:
            return not_modified
        stored=open_image_display(media)
        if allow_conditional and etag is None and media.display_key and media.display_key != media.storage_key:
            etag = _public_media_etag("display", media, media.display_key)
    if stored is None:
        return error_response("RESOURCE_NOT_FOUND","媒体文件不存在。",404)
    mime=("video/mp4" if media.kind=="live_photo_video" and media.display_key != media.storage_key else media.mime_type) if media.kind=="live_photo_video" else "image/webp"
    return _media_file_response(stored, mime, conditional_etag=etag)


@bp.get("/link-previews/<public_id>")
@limiter.exempt
def link_preview_image(public_id):
    """链接预览的小图（D-180）。对方网页公开的配图重新编码后的派生图，不含作者的照片，按随机地址直接给。"""
    preview = db.session.scalar(db.select(LinkPreview).where(LinkPreview.image_public_id == public_id))
    if preview is None or not preview.image_key:
        return error_response("RESOURCE_NOT_FOUND", "图片不存在。", 404)
    etag = f"link-preview-{preview.image_public_id}"
    if (not_modified := _conditional_not_modified(etag)) is not None:
        return not_modified
    stored = get_storage().open_if_exists(preview.image_key)
    if stored is None:
        return error_response("RESOURCE_NOT_FOUND", "图片不存在。", 404)
    return _media_file_response(stored, "image/webp", conditional_etag=etag)


def _smaller_image(public_id, variant, key_column):
    """缩略图与中间图共用：先核验权限，再发这一档；没有这一档时发展示图。"""
    actor=current_user(); media=db.session.scalar(db.select(Media).where(Media.public_id==public_id))
    if media is None or media.kind=="live_photo_video" or not can_read_media(actor,media):
        return error_response("RESOURCE_NOT_FOUND","媒体不存在。",404)
    allow_conditional = actor is None and not request.headers.get("Authorization")
    key = getattr(media, key_column)
    has_variant = bool(key and key != media.storage_key)
    if has_variant:
        etag = _public_media_etag(variant, media, key) if allow_conditional else None
    else:
        known_key = media.display_key if media.display_key and media.display_key != media.storage_key else None
        etag = _public_media_etag(f"{variant}-display", media, known_key) if allow_conditional else None
    if (not_modified := _conditional_not_modified(etag)) is not None:
        return not_modified
    stored = get_storage().open_if_exists(key) if has_variant else open_image_display(media)
    if allow_conditional and not has_variant and etag is None and media.display_key and media.display_key != media.storage_key:
        etag = _public_media_etag(f"{variant}-display", media, media.display_key)
    if stored is None:
        return error_response("RESOURCE_NOT_FOUND","媒体文件不存在。",404)
    return _media_file_response(stored, "image/webp", conditional_etag=etag)


@bp.get("/images/<public_id>/thumbnail")
@limiter.exempt
@jwt_required(optional=True, locations=["headers"])
def thumbnail(public_id):
    return _smaller_image(public_id, "thumb", "thumbnail_key")


@bp.get("/images/<public_id>/medium")
@limiter.exempt
@jwt_required(optional=True, locations=["headers"])
def medium(public_id):
    return _smaller_image(public_id, "medium", "medium_key")


@bp.get("/album")
def album():
    photos = public_album_images()
    page = descending_cursor_page(
        photos, Media.created_at, Media.id,
        lambda row: (row.Media.created_at, row.Media.id),
        scope="album-photos", default_size=24,
    )
    if page is None:
        return error_response("VALIDATION_ERROR", "游标或分页参数不合法。", 422)
    rows, meta = page
    return success_response([
        {
            **photo.public_image_dict(),
            "post": public_note_reference(post) if post.post_type == PostType.NOTE.value
            else public_article_reference(post, slug),
        }
        for photo, post, slug in rows
    ], meta=meta)


@bp.get("/gallery/<public_id>")
@jwt_required(locations=["headers"])
def gallery_item(public_id):
    actor=current_user()
    if actor is None:
        return error_response("ACCOUNT_RESTRICTED","当前账号无法继续使用。",403)
    item=resolve_logical_media(actor,public_id)
    if item is None:
        return error_response("RESOURCE_NOT_FOUND","媒体不存在。",404)
    return success_response(item)


@bp.get("/manage/images/<public_id>")
@jwt_required(locations=["headers"])
def owner_image(public_id):
    actor=current_user(); media=db.session.scalar(db.select(Media).where(Media.public_id==public_id))
    if actor is None:
        return error_response("ACCOUNT_RESTRICTED","当前账号无法继续使用。",403)
    if media is None or media.owner_id != actor.id or media.deleted_at is not None:
        return error_response("RESOURCE_NOT_FOUND","媒体不存在。",404)
    stored=get_storage().open_if_exists(media.storage_key)
    if stored is None:
        return error_response("RESOURCE_NOT_FOUND","媒体文件不存在。",404)
    return _send_stored(stored, media.mime_type)


@bp.get("/manage/images/<public_id>/thumbnail")
@jwt_required(locations=["headers"])
def owner_thumbnail(public_id):
    actor=current_user(); media=db.session.scalar(db.select(Media).where(Media.public_id==public_id))
    if actor is None:
        return error_response("ACCOUNT_RESTRICTED","当前账号无法继续使用。",403)
    if media is None or media.owner_id != actor.id or media.deleted_at is not None or media.kind=="live_photo_video":
        return error_response("RESOURCE_NOT_FOUND","媒体不存在。",404)
    stored=get_storage().open_if_exists(media.thumbnail_key or media.storage_key)
    if stored is None:
        return error_response("RESOURCE_NOT_FOUND","媒体文件不存在。",404)
    return _send_stored(stored, "image/webp" if media.thumbnail_key else media.mime_type)


@bp.get("/manage/images/<public_id>/display")
@jwt_required(locations=["headers"])
def owner_display(public_id):
    actor = current_user()
    if actor is None:
        return error_response("ACCOUNT_RESTRICTED", "当前账号无法继续使用。", 403)
    media = db.session.scalar(db.select(Media).where(
        Media.public_id == public_id, Media.owner_id == actor.id,
        Media.deleted_at.is_(None), Media.kind.in_(("image", "live_photo_image")),
    ))
    stored = open_image_display(media) if media is not None else None
    if stored is None:
        return error_response("RESOURCE_NOT_FOUND", "图片不存在。", 404)
    return _send_stored(stored, "image/webp")


@bp.get("/manage/images/<public_id>/original")
@jwt_required(locations=["headers"])
def owner_original(public_id):
    actor=current_user(); media=db.session.scalar(db.select(Media).where(Media.public_id==public_id))
    if actor is None:
        return error_response("ACCOUNT_RESTRICTED","当前账号无法继续使用。",403)
    if media is None or media.owner_id != actor.id or media.deleted_at is not None:
        return error_response("RESOURCE_NOT_FOUND","媒体不存在。",404)
    stored=get_storage().open_if_exists(media.storage_key)
    if stored is None:
        return error_response("RESOURCE_NOT_FOUND","媒体文件不存在。",404)
    filename=media.original_filename or f"{media.public_id}{Path(media.storage_key).suffix}"
    return _send_stored(stored, media.mime_type, as_attachment=True, download_name=filename)


@bp.get("/manage/media")
@jwt_required(locations=["headers"])
def owner_media_list():
    actor=current_user(); args=parse_pagination(default_size=24,max_size=50)
    if actor is None:
        return error_response("ACCOUNT_RESTRICTED","当前账号无法继续使用。",403)
    if not args:
        return error_response("VALIDATION_ERROR","分页参数不合法。",422)
    page,size=args
    status=request.args.get("status","active").strip().lower()
    if status not in {"active","hidden","all"}:
        return error_response("VALIDATION_ERROR","status 不合法。",422)
    stmt=db.select(Media).where(Media.owner_id==actor.id,Media.deleted_at.is_(None))
    if status!="all":
        stmt=stmt.where(Media.status==status)
    total=db.session.scalar(db.select(func.count()).select_from(stmt.order_by(None).subquery())) or 0
    rows=db.session.scalars(stmt.order_by(Media.created_at.desc(),Media.id.desc()).offset((page-1)*size).limit(size)).all()
    return success_response(
        [item.to_dict(include_manage_paths=True) for item in rows],
        meta=pagination_meta(page,size,total),
    )


@bp.get("/manage/gallery")
@jwt_required(locations=["headers"])
def owner_gallery():
    actor=current_user(); args=parse_pagination(default_size=24,max_size=50)
    if actor is None:
        return error_response("ACCOUNT_RESTRICTED","当前账号无法继续使用。",403)
    if not args:
        return error_response("VALIDATION_ERROR","分页参数不合法。",422)
    page,size=args
    status=request.args.get("status","active").strip().lower()
    kind=request.args.get("kind","").strip().lower()
    if status not in {"active","hidden","all"} or kind not in {"","image","live_photo"}:
        return error_response("VALIDATION_ERROR","媒体筛选参数不合法。",422)
    stmt=db.select(Media).where(
        Media.owner_id==actor.id,
        Media.deleted_at.is_(None),
        Media.kind.in_(("image","live_photo_image")),
    )
    if status!="all":
        stmt=stmt.where(Media.status==status)
    if kind=="image":
        stmt=stmt.where(Media.kind=="image")
    elif kind=="live_photo":
        stmt=stmt.where(Media.kind=="live_photo_image")
    total=db.session.scalar(db.select(func.count()).select_from(stmt.order_by(None).subquery())) or 0
    rows=db.session.scalars(
        stmt.order_by(Media.created_at.desc(),Media.id.desc())
        .offset((page-1)*size).limit(size)
    ).all()
    items=[logical_media_item(actor,row,management=True) for row in rows]
    return success_response(
        [item for item in items if item],meta=pagination_meta(page,size,total)
    )


@bp.patch("/manage/media/<int:media_id>")
@jwt_required(locations=["headers"])
def update_owner_media(media_id):
    actor=current_user(); media=db.session.get(Media,media_id); data=request.get_json(silent=True)
    if actor is None:
        return error_response("ACCOUNT_RESTRICTED","当前账号无法继续使用。",403)
    if media is None or media.owner_id!=actor.id or media.deleted_at is not None:
        return error_response("RESOURCE_NOT_FOUND","媒体不存在。",404)
    allowed = {"alt_text", "caption", "display_size", "alignment", "is_illustration"}
    if not isinstance(data,dict) or not data or not set(data).issubset(allowed):
        return error_response("VALIDATION_ERROR","媒体展示字段不合法。",422)
    if media.kind=="live_photo_video":
        return error_response("VALIDATION_ERROR","Live Photo 视频文件不单独设置展示信息。",422)
    if "is_illustration" in data:
        if not isinstance(data["is_illustration"], bool):
            return error_response("VALIDATION_ERROR", "is_illustration 必须为布尔值。", 422)
        media.is_illustration = data["is_illustration"]
    if "alt_text" in data:
        alt_text=data["alt_text"]
        if alt_text is not None and (not isinstance(alt_text,str) or len(alt_text.strip())>300):
            return error_response("VALIDATION_ERROR","ALT 文本不得超过 300 个字符。",422)
        media.alt_text=alt_text.strip() if isinstance(alt_text,str) and alt_text.strip() else None
    if "caption" in data:
        caption=data["caption"]
        if caption is not None and (not isinstance(caption,str) or len(caption.strip())>500):
            return error_response("VALIDATION_ERROR","图片图注不得超过 500 个字符。",422)
        media.caption=caption.strip() if isinstance(caption,str) and caption.strip() else None
    if "display_size" in data:
        if data["display_size"] not in {"small","medium","large","full"}:
            return error_response("VALIDATION_ERROR","图片尺寸设置不合法。",422)
        media.display_size=data["display_size"]
    if "alignment" in data:
        if data["alignment"] not in {"left","center","right"}:
            return error_response("VALIDATION_ERROR","图片对齐设置不合法。",422)
        media.alignment=data["alignment"]
    db.session.commit()
    return success_response(media.to_dict(include_manage_paths=True))


@bp.post("/manage/media/batch")
@jwt_required(locations=["headers"])
def batch_owner_media():
    actor=current_user(); data=request.get_json(silent=True)
    if actor is None:
        return error_response("ACCOUNT_RESTRICTED","当前账号无法继续使用。",403)
    if not isinstance(data,dict) or set(data)!={"media_ids","action"}:
        return error_response("VALIDATION_ERROR","需要 media_ids 与 action。",422)
    media_ids=data["media_ids"]; action=data["action"]
    if not isinstance(media_ids,list) or not 1<=len(media_ids)<=50 or any(
        isinstance(value,bool) or not isinstance(value,int) or value<=0 for value in media_ids
    ) or action not in {"hide","restore"}:
        return error_response("VALIDATION_ERROR","批量操作参数不合法。",422)
    unique_ids=set(media_ids)
    rows=db.session.scalars(db.select(Media).where(Media.id.in_(unique_ids),Media.owner_id==actor.id,Media.deleted_at.is_(None))).all()
    if len(rows)!=len(unique_ids):
        return error_response("RESOURCE_NOT_FOUND","部分媒体不存在。",404)
    if action=="hide" and any(item.bound_type is not None for item in rows):
        return error_response("CONFLICT","已绑定媒体不能批量隐藏，请先解除内容关联。",409)
    for item in rows:
        item.status="hidden" if action=="hide" else "active"
    db.session.commit()
    return success_response({"updated":len(rows),"action":action})


@bp.get("/manage/media/duplicates")
@jwt_required(locations=["headers"])
def owner_media_duplicates():
    actor=current_user()
    if actor is None:
        return error_response("ACCOUNT_RESTRICTED","当前账号无法继续使用。",403)
    hashes=db.session.scalars(db.select(Media.content_sha256).where(
        Media.owner_id==actor.id,
        Media.content_sha256.is_not(None),
        Media.deleted_at.is_(None),
    ).group_by(Media.content_sha256).having(func.count(Media.id)>1)).all()
    rows=db.session.scalars(db.select(Media).where(
        Media.owner_id==actor.id,
        Media.content_sha256.in_(hashes) if hashes else db.false(),
        Media.deleted_at.is_(None),
    ).order_by(Media.content_sha256.asc(),Media.created_at.asc(),Media.id.asc())).all()
    groups={}
    for item in rows:
        groups.setdefault(item.content_sha256,[]).append(item.to_dict(include_manage_paths=True))
    return success_response([{"sha256":key,"items":items} for key,items in groups.items()])


# ---------- 文章附件（D-179） ----------

_FILENAME_UNSAFE = re.compile(r"[\x00-\x1f\x7f/\\]")
_EXTENSION = re.compile(r"\.[a-z0-9]{1,15}")


def _attachment_filename(raw_name):
    name = _FILENAME_UNSAFE.sub("", Path(raw_name or "").name).strip().strip(".")
    if not name:
        return "文件"
    if len(name) <= 255:
        return name
    stem, suffix = Path(name).stem, Path(name).suffix[:16]
    return stem[:255 - len(suffix)] + suffix


def _looks_like_image(raw):
    try:
        return Image.open(BytesIO(raw)).format in ALLOWED_FORMATS
    except Exception:
        return False


@bp.post("/files")
@jwt_required(locations=["headers"])
@upload_limit
def upload_file():
    actor = current_user()
    if actor is None:
        return error_response("ACCOUNT_RESTRICTED", "当前账号无法继续使用。", 403)
    limit = current_app.config["FILE_MAX_BYTES"]
    # 只给附件放宽请求体；表单边界与文件名另留 1 MB。
    request.max_content_length = limit + 1024 * 1024
    file = request.files.get("file")
    if file is None:
        return error_response("VALIDATION_ERROR", "缺少 file。", 422)
    raw = file.read(limit + 1)
    if len(raw) > limit:
        size = f"{limit / 1024 ** 2:g} MB" if limit >= 1024 ** 2 else f"{limit / 1024:g} KB"
        return error_response("PAYLOAD_TOO_LARGE", f"文件不得超过 {size}。", 413)
    if not raw:
        return error_response("VALIDATION_ERROR", "文件是空的。", 422)
    if _looks_like_image(raw):
        # 原图带拍摄时间和地点；照片只公开重新编码的展示图（D-032）。
        return error_response("VALIDATION_ERROR", "图片请用「插入图片」上传，那样会去掉拍摄地点等信息。", 422)
    filename = _attachment_filename(file.filename)
    if raw.startswith(b"%PDF-"):
        mime = "application/pdf"
    else:
        mime = (mimetypes.guess_type(filename)[0] or "application/octet-stream")[:120]
        if mime == "application/pdf":
            mime = "application/octet-stream"
    suffix = Path(filename).suffix.lower()
    public_id = str(uuid.uuid4())
    storage_key = f"files/{public_id}{suffix if _EXTENSION.fullmatch(suffix) else ''}"
    storage = get_storage()
    storage.put(storage_key, raw, mime)
    attachment = Attachment(
        public_id=public_id, owner_id=actor.id, filename=filename, mime_type=mime,
        byte_size=len(raw), content_sha256=hashlib.sha256(raw).hexdigest(), storage_key=storage_key,
    )
    thumbnail_key = apply_attachment_preview(attachment, raw)
    try:
        db.session.add(attachment)
        db.session.commit()
    except Exception:
        db.session.rollback()
        storage.delete(storage_key)
        if thumbnail_key:
            storage.delete(thumbnail_key)
        raise
    return success_response(attachment.to_dict(management=True), 201)


@bp.get("/files/<public_id>/thumbnail")
@limiter.exempt
@jwt_required(optional=True, locations=["headers"])
def file_thumbnail(public_id):
    actor = current_account()
    attachment = db.session.scalar(db.select(Attachment).where(Attachment.public_id == public_id))
    if not can_read_attachment(actor, attachment) or not attachment.thumbnail_key:
        return error_response("RESOURCE_NOT_FOUND", "缩略图不存在。", 404)
    allow_conditional = actor is None and not request.headers.get("Authorization")
    etag = (
        hashlib.sha256(f"file-thumb:{attachment.public_id}:{attachment.thumbnail_key}".encode("utf-8")).hexdigest()[:24]
        if allow_conditional else None
    )
    if (not_modified := _conditional_not_modified(etag)) is not None:
        return not_modified
    stored = get_storage().open_if_exists(attachment.thumbnail_key)
    if stored is None:
        return error_response("RESOURCE_NOT_FOUND", "缩略图不存在。", 404)
    return _media_file_response(stored, "image/webp", conditional_etag=etag)


@bp.get("/manage/files/<public_id>/thumbnail")
@jwt_required(locations=["headers"])
def owner_file_thumbnail(public_id):
    actor = current_user()
    if actor is None:
        return error_response("ACCOUNT_RESTRICTED", "当前账号无法继续使用。", 403)
    attachment = db.session.scalar(db.select(Attachment).where(
        Attachment.public_id == public_id, Attachment.owner_id == actor.id,
    ))
    if attachment is None or not attachment.thumbnail_key:
        return error_response("RESOURCE_NOT_FOUND", "缩略图不存在。", 404)
    stored = get_storage().open_if_exists(attachment.thumbnail_key)
    if stored is None:
        return error_response("RESOURCE_NOT_FOUND", "缩略图不存在。", 404)
    return _send_stored(stored, "image/webp")


@bp.get("/files/<public_id>")
@limiter.exempt
@jwt_required(optional=True, locations=["headers"])
def file_download(public_id):
    actor = current_account()
    attachment = db.session.scalar(db.select(Attachment).where(Attachment.public_id == public_id))
    if not can_read_attachment(actor, attachment):
        return error_response("RESOURCE_NOT_FOUND", "文件不存在。", 404)
    allow_conditional = actor is None and not request.headers.get("Authorization")
    etag = (
        hashlib.sha256(f"file:{attachment.public_id}:{attachment.storage_key}".encode("utf-8")).hexdigest()[:24]
        if allow_conditional else None
    )
    if (not_modified := _conditional_not_modified(etag)) is not None:
        return not_modified
    stored = get_storage().open_if_exists(attachment.storage_key)
    if stored is None:
        return error_response("RESOURCE_NOT_FOUND", "文件不存在。", 404)
    # PDF 用浏览器自带的阅读器打开；其余一律按下载处理，浏览器不会把它当网页执行。
    response = _send_stored(
        stored,
        "application/pdf" if attachment.is_pdf else "application/octet-stream",
        as_attachment=not attachment.is_pdf,
        download_name=attachment.filename,
    )
    response.headers["Content-Security-Policy"] = (
        "default-src 'none'; object-src 'self'; frame-ancestors 'none'"
        if attachment.is_pdf else "default-src 'none'; sandbox; frame-ancestors 'none'"
    )
    if etag:
        g.conditional_public_media = True
        response.set_etag(etag)
        response.headers["Cache-Control"] = "private, no-cache"
        response.vary.add("Authorization")
        response.headers.pop("Pragma", None)
        response.headers.pop("Expires", None)
    return response
