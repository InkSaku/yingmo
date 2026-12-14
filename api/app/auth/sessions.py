"""签发登录会话：Access Token 放响应体（前端只放内存），Refresh Token 与 CSRF 放 HttpOnly Cookie。
登录、刷新和注册确认（D-172）共用。"""

import hashlib
import hmac
from datetime import datetime, timezone

from flask import current_app, request
from flask_jwt_extended import create_access_token, create_refresh_token, decode_token, set_refresh_cookies

from app.common.responses import success_response
from app.extensions import db
from app.models import RefreshSession


def utcnow():
    return datetime.now(timezone.utc)


def issue_session(user):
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


def session_response(user, access, refresh, status=200):
    response, status = success_response({"access_token": access, "user": user.self_dict()}, status)
    # Persist both refresh and CSRF cookies across browser restarts, up to JWT expiry.
    max_age = max(1, decode_token(refresh)["exp"] - int(utcnow().timestamp()))
    set_refresh_cookies(response, refresh, max_age=max_age)
    return response, status
