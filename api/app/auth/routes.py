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
from werkzeug.security import check_password_hash, generate_password_hash

from app.auth.account import register_account_routes
from app.common.auth import begin_account_write, can_sign_in, current_account, reader_required
from app.common.responses import error_response, success_response
from app.common.validation import normalize_email
from app.extensions import db, limiter
from app.models import RefreshSession, User


bp = Blueprint("auth", __name__)
register_account_routes(bp)
_unknown_password_hash = generate_password_hash("unknown-account")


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


def _presented_session(user_id):
    return db.session.scalar(
        db.select(RefreshSession).where(
            RefreshSession.jti == get_jwt()["jti"], RefreshSession.user_id == user_id,
        ).with_for_update().execution_options(populate_existing=True)
    )


def _invalid_credentials():
    return error_response("INVALID_CREDENTIALS", "用户名、邮箱或密码错误。", 401)


@bp.post("/login")
@limiter.limit(lambda: current_app.config["RATE_LIMIT_LOGIN"])
def login():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return error_response("VALIDATION_ERROR", "请求体必须是 JSON 对象。", 422)
    identifier = normalize_email(data.get("identifier"))
    password = data.get("password")
    if not identifier or len(identifier) > 254 or not isinstance(password, str) or not 1 <= len(password) <= 128:
        return error_response("VALIDATION_ERROR", "请输入用户名/邮箱和密码。", 422)

    user = db.session.scalar(
        db.select(User).where(
            or_(User.username_normalized == identifier, User.email_normalized == identifier)
        )
    )
    password_hash = user.password_hash if user is not None else _unknown_password_hash
    if not check_password_hash(password_hash, password) or not can_sign_in(user):
        return _invalid_credentials()

    begin_account_write()
    user = db.session.get(User, user.id, populate_existing=True, with_for_update=True)
    if not can_sign_in(user) or user.password_hash != password_hash:
        db.session.rollback()
        return _invalid_credentials()

    user.last_login_at = utcnow()
    access, refresh = _issue_session(user)
    db.session.commit()
    return _session_response(user, access, refresh)


@bp.post("/refresh")
@jwt_required(refresh=True, locations=["cookies"])
@limiter.limit(lambda: current_app.config["RATE_LIMIT_REFRESH"])
def refresh():
    begin_account_write()
    actor = current_account(for_update=True)
    if actor is None:
        db.session.rollback()
        return error_response("ACCOUNT_RESTRICTED", "当前账号无法继续使用。", 403)
    session = _presented_session(actor.id)
    now = utcnow()
    grace = current_app.config["JWT_REFRESH_REUSE_GRACE_SECONDS"]
    head = session.live_head(now, for_update=True) if session is not None else None
    if head is None or (head is not session and not session.within_rotation_grace(grace, now)):
        db.session.rollback()
        return error_response("TOKEN_REVOKED", "当前会话已失效。", 401)
    # 刷新旧 Cookie 时从当前会话继续轮换，避免多个标签页让同一次登录分叉。
    head.revoked_at = head.last_used_at = now
    access, refresh_token = _issue_session(actor)
    head.replaced_by_jti = decode_token(refresh_token)["jti"]
    db.session.commit()
    return _session_response(actor, access, refresh_token)


@bp.post("/logout")
@jwt_required(refresh=True, locations=["cookies"], optional=True, skip_revocation_check=True)
def logout():
    if get_jwt_identity() is not None:
        begin_account_write()
        actor = current_account(for_update=True)
        session = _presented_session(actor.id) if actor is not None else None
        head = session.live_head(for_update=True) if session is not None else None
        if head is not None:
            head.revoked_at = utcnow()
            db.session.commit()
        else:
            db.session.rollback()
    response, status = success_response(None, 200)
    unset_jwt_cookies(response)
    return response, status


@bp.get("/me")
@reader_required
def me():
    return success_response(current_account().self_dict())
