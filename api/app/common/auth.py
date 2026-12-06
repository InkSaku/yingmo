from functools import wraps

from flask_jwt_extended import get_jwt_identity, jwt_required

from app.common.responses import error_response
from app.extensions import db
from app.models import User, UserRole


def is_author(user):
    return user is not None and user.is_active and user.role == UserRole.SYSTEM_ADMIN.value


def can_sign_in(user):
    return user is not None and user.is_active and (
        is_author(user) or user.email_verified_at is not None or user.legacy_sign_in
    )


def current_account(*, for_update=False):
    identity = get_jwt_identity()
    if identity is None:
        return None
    try:
        user_id = int(identity)
    except (TypeError, ValueError):
        return None
    user = db.session.get(User, user_id, populate_existing=for_update, with_for_update=for_update)
    return user if can_sign_in(user) else None


def current_user():
    """Author-only account lookup for the existing studio and management endpoints."""
    user = current_account()
    return user if is_author(user) else None


def reader_required(view):
    @jwt_required(locations=["headers"])
    @wraps(view)
    def authenticated_read(*args, **kwargs):
        if current_account() is None:
            return error_response("ACCOUNT_RESTRICTED", "当前账号无法继续使用。", 403)
        return view(*args, **kwargs)
    return authenticated_read


def begin_account_write():
    # SQLite ignores FOR UPDATE. Take the write lock before reading session or account state.
    if db.engine.dialect.name == "sqlite":
        db.session.execute(db.text("BEGIN IMMEDIATE"))
