import hashlib
import hmac
from datetime import datetime, timezone

from flask import Blueprint, current_app, request
from flask_jwt_extended import (
    create_access_token,
    create_refresh_token,
    decode_token,
    get_jwt,
    get_jwt_identity,
    jwt_required,
    set_refresh_cookies,
    unset_jwt_cookies,
)
from sqlalchemy import or_

from app.common.auth import current_user, is_author
from app.common.responses import error_response, success_response
from app.common.validation import normalize_email
from app.extensions import db, limiter
from app.models import RefreshSession, User


bp = Blueprint("auth", __name__)


def utcnow():
    return datetime.now(timezone.utc)


def _issue_session(user):
    refresh = create_refresh_token(identity=str(user.id))
    payload = decode_token(refresh)
    access = create_access_token(identity=str(user.id), additional_claims={"sid": payload["jti"]})
    expires_at = datetime.fromtimestamp(payload["exp"], tz=timezone.utc)
    remote = request.remote_addr or ""
    ip_hash = hmac.new(
        current_app.config["SECRET_KEY"].encode("utf-8"),
        remote.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest() if remote else None
    db.session.add(RefreshSession(
        user_id=user.id,
        jti=payload["jti"],
        expires_at=expires_at,
        last_used_at=utcnow(),
        user_agent=(request.user_agent.string or "")[:255] or None,
        ip_hash=ip_hash,
    ))
    return access, refresh


def _session_response(user, access, refresh):
    response, status = success_response({"access_token": access, "user": user.self_dict()})
    # Persist both refresh and CSRF cookies across browser restarts, up to JWT expiry.
    max_age = max(1, decode_token(refresh)["exp"] - int(utcnow().timestamp()))
    set_refresh_cookies(response, refresh, max_age=max_age)
    return response, status


@bp.post("/login")
@limiter.limit(lambda: current_app.config["RATE_LIMIT_LOGIN"])
def login():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return error_response("VALIDATION_ERROR", "请求体必须是 JSON 对象。", 422)
    identifier = normalize_email(data.get("identifier"))
    password = data.get("password")
    if not identifier or not isinstance(password, str):
        return error_response("VALIDATION_ERROR", "请输入用户名/邮箱和密码。", 422)

    user = db.session.scalar(
        db.select(User).where(
            or_(User.username_normalized == identifier, User.email_normalized == identifier)
        )
    )
    if not is_author(user) or not user.check_password(password):
        return error_response("INVALID_CREDENTIALS", "用户名、邮箱或密码错误。", 401)

    user.last_login_at = utcnow()
    access, refresh = _issue_session(user)
    db.session.commit()
    return _session_response(user, access, refresh)


@bp.post("/refresh")
@jwt_required(refresh=True, locations=["cookies"])
@limiter.limit(lambda: current_app.config["RATE_LIMIT_REFRESH"])
def refresh():
    actor = current_user()
    if actor is None:
        return error_response("ACCOUNT_RESTRICTED", "当前账号无法继续使用。", 403)
    old_jti = get_jwt()["jti"]
    session = db.session.scalar(
        db.select(RefreshSession).where(
            RefreshSession.jti == old_jti,
            RefreshSession.user_id == actor.id,
        )
    )
    # 已轮换的令牌只有在宽限期内且登录链仍有效时才会通过 JWT 校验到达这里；其余失效状态一律拒绝。
    if session is None or (session.revoked_at is not None and not session.rotated):
        return error_response("TOKEN_REVOKED", "当前会话已失效。", 401)
    now = utcnow()
    if session.revoked_at is None:
        session.revoked_at = now
    session.last_used_at = now
    access, refresh_token = _issue_session(actor)
    session.replaced_by_jti = decode_token(refresh_token)["jti"]
    db.session.commit()
    return _session_response(actor, access, refresh_token)


@bp.post("/logout")
@jwt_required(refresh=True, locations=["cookies"], optional=True)
def logout():
    identity = get_jwt_identity()
    if identity:
        jti = get_jwt().get("jti")
        session = db.session.scalar(db.select(RefreshSession).where(RefreshSession.jti == jti))
        if session and session.revoked_at is None:
            session.revoked_at = utcnow()
            db.session.commit()
    response, status = success_response(None, 200)
    unset_jwt_cookies(response)
    return response, status


@bp.get("/me")
@jwt_required(locations=["headers"])
def me():
    actor = current_user()
    if actor is None:
        return error_response("ACCOUNT_RESTRICTED", "当前账号无法继续使用。", 403)
    return success_response(actor.self_dict())
