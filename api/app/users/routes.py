from flask import Blueprint, request
from flask_jwt_extended import jwt_required

from app.common.auth import current_user, is_author, reader_required
from app.common.responses import error_response, success_response
from app.extensions import db
from app.media_memory import is_current_author_avatar
from app.models import Media, User, UserRole

bp = Blueprint("users", __name__)


@bp.get("/author")
@reader_required
def author_profile():
    author = db.session.scalar(db.select(User).where(User.role == UserRole.SYSTEM_ADMIN.value).limit(1))
    if not is_author(author):
        return error_response("RESOURCE_NOT_FOUND", "作者资料不存在。", 404)

    avatar = author.avatar_media
    return success_response({
        "nickname": author.nickname,
        "bio": author.bio,
        "avatar_media": avatar.public_image_dict() if is_current_author_avatar(avatar) else None,
    })


@bp.patch("/me")
@jwt_required(locations=["headers"])
def update_me():
    actor = current_user()
    data = request.get_json(silent=True) or {}
    if actor is None:
        return error_response("ACCOUNT_RESTRICTED", "当前账号无法继续使用。", 403)
    allowed = {"nickname", "bio", "region", "avatar_media_id"}
    unknown = set(data) - allowed
    if unknown:
        return error_response("VALIDATION_ERROR", "包含不支持的字段。", 422, details={"fields": sorted(unknown)})

    if "nickname" in data:
        value = data["nickname"]
        if not isinstance(value, str) or not value.strip() or len(value.strip()) > 50:
            return error_response("VALIDATION_ERROR", "nickname 不合法。", 422)
        actor.nickname = value.strip()
    for key, limit in (("bio", 500), ("region", 100)):
        if key in data:
            value = data[key]
            if value is not None and (not isinstance(value, str) or len(value) > limit):
                return error_response("VALIDATION_ERROR", f"{key} 不合法。", 422)
            setattr(actor, key, value.strip() if isinstance(value, str) else None)
    if "avatar_media_id" in data:
        value = data["avatar_media_id"]
        if value is None:
            actor.avatar_media_id = None
            db.session.commit()
            return success_response(actor.self_dict())
        media = db.session.get(Media, value) if isinstance(value, int) else None
        if media is None or media.owner_id != actor.id or media.kind != "image" or (
            media.bound_type is not None and (media.bound_type != "avatar" or media.bound_id != actor.id)
        ):
            return error_response("RESOURCE_NOT_FOUND", "头像媒体不存在。", 404)
        media.bound_type = "avatar"
        media.bound_id = actor.id
        actor.avatar_media_id = media.id
    db.session.commit()
    return success_response(actor.self_dict())


@bp.get("/me/settings")
@jwt_required(locations=["headers"])
def my_settings():
    actor=current_user()
    if actor is None:
        return error_response("ACCOUNT_RESTRICTED","当前账号无法继续使用。",403)
    return success_response(actor.self_dict())
