import hashlib
import hmac
import re
import secrets
from datetime import datetime, timedelta, timezone
from urllib.parse import urlencode, urlsplit

from flask import current_app, request, url_for
from sqlalchemy.exc import IntegrityError

from app.auth.sessions import issue_session, session_response
from app.common.auth import begin_account_write, can_sign_in
from app.common.responses import error_response, success_response
from app.common.validation import (
    USERNAME_RE, normalize_email, normalize_username, valid_account_email, valid_account_password,
)
from app.extensions import db, limiter
from app.mail import send_account_mail
from app.models import AccountToken, User, UserRole
from app.models.session import revoke_account_sessions


REGISTER = "register"
PASSWORD_RESET = "password_reset"
TOKEN_FORMAT = re.compile(r"[A-Za-z0-9_-]{43}")
SPARK_PATH = "/tools/spark"


def _submitted_email():
    data = request.get_json(silent=True)
    return normalize_email(data.get("email")) if isinstance(data, dict) else ""


def _spark_return_query():
    data = request.get_json(silent=True)
    destination = data.get("next") if isinstance(data, dict) else None
    if not isinstance(destination, str) or not destination.startswith("/") or destination.startswith("//"):
        return ""
    if re.search(r"[\x00-\x20\x7f\\]", destination):
        return ""
    try:
        url = urlsplit(destination)
        if not url.scheme and not url.netloc and url.path in (SPARK_PATH, f"{SPARK_PATH}/"):
            return "?" + urlencode({"next": destination})
    except ValueError:
        pass
    return ""


def _email_limit_key():
    return hmac.digest(current_app.config["SECRET_KEY"].encode(), _submitted_email().encode(), "sha256").hex()


def _account_by_email(email):
    return db.session.scalar(db.select(User).where(User.email_normalized == email))


def _can_register(user):
    return user is None or (
        user.role == UserRole.USER.value and user.is_active
        and user.email_verified_at is None and not user.legacy_sign_in
    )


def _can_reset(user):
    return can_sign_in(user) and (user.role == UserRole.SYSTEM_ADMIN.value or user.email_verified_at is not None)


def _username_exists(username, user=None):
    statement = db.select(User.id).where(User.username_normalized == username)
    if user is not None:
        statement = statement.where(User.id != user.id)
    return db.session.scalar(statement) is not None


def _digest(raw):
    return hashlib.sha256(raw.encode("ascii")).hexdigest()


def _issue_link(email, purpose, *, return_query="", user=None):
    if purpose == REGISTER:
        page, subject, lifetime = "verify-email", "完成续火花注册", timedelta(hours=24)
        text = "请在 24 小时内打开链接，设置用户名和密码。"
    else:
        page, subject, lifetime = "reset-password", "重设续火花密码", timedelta(minutes=30)
        text = "请在 30 分钟内打开链接，设置新密码。"
    now = datetime.now(timezone.utc)
    raw = secrets.token_urlsafe(32)
    db.session.execute(db.delete(AccountToken).where(AccountToken.expires_at <= now))
    db.session.add(AccountToken(
        token_hash=_digest(raw), purpose=purpose, email=email,
        user_id=user.id if user is not None else None, expires_at=now + lifetime,
    ))
    db.session.commit()
    path = url_for("share_preview.spark_account_page", page=page)
    url = f"{current_app.config['SITE_URL'].rstrip('/')}{path}{return_query}#token={raw}"
    send_account_mail(email, subject, f"{text}\n\n{url}\n\n如果这封邮件不是你申请的，忽略即可。")


def _active_token(raw, purpose):
    if not isinstance(raw, str) or not TOKEN_FORMAT.fullmatch(raw):
        return None
    return db.session.scalar(db.select(AccountToken).where(
        AccountToken.token_hash == _digest(raw), AccountToken.purpose == purpose,
        AccountToken.expires_at > datetime.now(timezone.utc),
    ))


def _consume_token(token, now):
    return db.session.execute(db.delete(AccountToken).where(
        AccountToken.token_hash == token.token_hash, AccountToken.expires_at > now,
    ).execution_options(synchronize_session=False)).rowcount == 1


def _invalid_link():
    return error_response("INVALID_ACCOUNT_LINK", "链接已过期或已使用，请重新申请。", 422)


def _username_taken():
    return error_response("USERNAME_TAKEN", "这个用户名已被使用，请换一个。", 409)


def invalidate_password_reset_links(user_id):
    db.session.execute(db.delete(AccountToken).where(AccountToken.user_id == user_id))


def register_account_routes(bp):
    ip_limit = limiter.limit(lambda: current_app.config["RATE_LIMIT_ACCOUNT_IP"])
    email_limit = limiter.limit(lambda: current_app.config["RATE_LIMIT_ACCOUNT_EMAIL"], key_func=_email_limit_key)

    @bp.post("/register")
    @ip_limit
    @email_limit
    def register():
        email = _submitted_email()
        if not valid_account_email(email):
            return error_response("VALIDATION_ERROR", "请输入有效的邮箱地址。", 422)
        if _can_register(_account_by_email(email)):
            _issue_link(email, REGISTER, return_query=_spark_return_query())
        return success_response(status=202)

    @bp.post("/email-verification/confirm")
    @limiter.limit("20 per minute")
    def confirm_registration():
        data = request.get_json(silent=True)
        if not isinstance(data, dict):
            return _invalid_link()
        username = normalize_username(data.get("username"))
        if not USERNAME_RE.fullmatch(username):
            return error_response("VALIDATION_ERROR", "用户名需为 3–32 位英文字母、数字、下划线或短横线。", 422)
        password = data.get("password")
        if not valid_account_password(password):
            return error_response("VALIDATION_ERROR", "密码需为 8–128 个字符。", 422)
        # 浏览器里没有登录别的账号时，前端请求直接登录：刚证明了邮箱、设好了密码，不必再输一遍（D-172）。
        sign_in = data.get("sign_in") is True

        begin_account_write()
        token = _active_token(data.get("token"), REGISTER)
        if token is None:
            db.session.rollback()
            return _invalid_link()
        email = token.email
        user = db.session.scalar(db.select(User).where(User.email_normalized == email).with_for_update())
        if not _can_register(user):
            db.session.rollback()
            return _invalid_link()
        if _username_exists(username, user):
            db.session.rollback()
            return _username_taken()
        now = datetime.now(timezone.utc)
        if not _consume_token(token, now):
            db.session.rollback()
            return _invalid_link()
        if user is None:
            user = User(email=email, email_normalized=email, nickname=username, role=UserRole.USER.value)
            db.session.add(user)
        user.username = user.username_normalized = username
        user.email_verified_at = now
        user.set_password(password)
        session = None
        try:
            db.session.flush()
            if sign_in and can_sign_in(user):
                user.last_login_at = now
                session = issue_session(user)
            db.session.commit()
        except IntegrityError:
            db.session.rollback()
            if not _can_register(_account_by_email(email)):
                return _invalid_link()
            if _username_exists(username):
                return _username_taken()
            raise
        if session is not None:
            return session_response(user, *session, 201)
        return success_response({"username": username}, 201)

    @bp.post("/password-reset/request")
    @ip_limit
    @email_limit
    def request_reset():
        email = _submitted_email()
        if not valid_account_email(email):
            return error_response("VALIDATION_ERROR", "请输入有效的邮箱地址。", 422)
        user = _account_by_email(email)
        if _can_reset(user):
            _issue_link(email, PASSWORD_RESET, return_query=_spark_return_query(), user=user)
        return success_response(status=202)

    @bp.post("/password-reset/confirm")
    @limiter.limit("20 per minute")
    def confirm_reset():
        data = request.get_json(silent=True)
        if not isinstance(data, dict):
            return _invalid_link()
        password = data.get("password")
        if not valid_account_password(password):
            return error_response("VALIDATION_ERROR", "密码需为 8–128 个字符。", 422)

        begin_account_write()
        token = _active_token(data.get("token"), PASSWORD_RESET)
        if token is None:
            db.session.rollback()
            return _invalid_link()
        user = db.session.get(User, token.user_id, with_for_update=True)
        if not _can_reset(user) or user.email_normalized != token.email:
            db.session.rollback()
            return _invalid_link()
        now = datetime.now(timezone.utc)
        if not _consume_token(token, now):
            db.session.rollback()
            return _invalid_link()
        user.set_password(password)
        invalidate_password_reset_links(user.id)
        revoke_account_sessions(user.id, now)
        db.session.commit()
        return success_response({"user_id": user.id, "username": user.username_normalized})
