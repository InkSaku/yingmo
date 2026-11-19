from flask_jwt_extended import get_jwt_identity

from app.extensions import db
from app.models import User, UserRole


def is_author(user):
    return user is not None and user.is_active and user.role == UserRole.SYSTEM_ADMIN.value


def current_user():
    identity = get_jwt_identity()
    if identity is None:
        return None
    try:
        user_id = int(identity)
    except (TypeError, ValueError):
        return None
    user = db.session.get(User, user_id)
    return user if is_author(user) else None
