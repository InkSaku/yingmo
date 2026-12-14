from datetime import datetime, timedelta, timezone
from hashlib import sha256
from urllib.parse import parse_qs, urlsplit

import pytest

from app.extensions import db
from app.models import AccountToken, User


AUTH = "/api/v1/auth"
LATEST = "/api/v1/posts/latest"
SPARK_SUMMARY = "/api/v1/spark/summary"
VERIFY_LINK = "/tools/spark/verify-email"
RESET_LINK = "/tools/spark/reset-password"
EMAIL = "reader@example.test"
PASSWORD = "first-test-password"
NEW_PASSWORD = "new-test-password"


@pytest.fixture
def messages(monkeypatch):
    delivered = []
    monkeypatch.setattr("app.auth.account.send_account_mail", lambda *mail: delivered.append(mail))
    return delivered


def email_token(messages, path, email=EMAIL, destination=None):
    recipient, _, body = messages[-1]
    assert recipient == email
    link = urlsplit(body.splitlines()[2])
    assert (link.scheme, link.netloc, link.path) == ("http", "127.0.0.1:5173", path)
    assert parse_qs(link.query) == ({"next": [destination]} if destination else {})
    return parse_qs(link.fragment)["token"][0]


def login(client, identifier=EMAIL, password=PASSWORD):
    return client.post(f"{AUTH}/login", json={"identifier": identifier, "password": password})


def register_reader(client, messages):
    assert client.post(f"{AUTH}/register", json={"email": EMAIL}).status_code == 202
    token = email_token(messages, VERIFY_LINK)
    response = client.post(f"{AUTH}/email-verification/confirm", json={
        "token": token, "username": "reader", "password": PASSWORD,
    })
    assert response.status_code == 201


def authorization(session):
    return {"Authorization": f"Bearer {session['access_token']}"}


def test_signup_proves_email_ownership_before_creating_a_reader(app, client, messages):
    payload = {"email": "  READER@example.test  ", "password": "ignored-password", "role": "system_admin"}
    response = client.post(f"{AUTH}/register", json=payload, headers={"Host": "unexpected.example.test"})
    assert response.status_code == 202 and response.json["data"] is None
    token = email_token(messages, VERIFY_LINK)
    with app.app_context():
        assert db.session.scalar(db.select(User)) is None
        assert db.session.get(AccountToken, token) is None
        assert db.session.get(AccountToken, sha256(token.encode()).hexdigest()) is not None
    assert login(client).status_code == 401

    credentials = {"token": token, "username": "Reader", "password": PASSWORD, "role": "system_admin"}
    assert client.post(f"{AUTH}/password-reset/confirm", json=credentials).status_code == 422
    assert client.post(f"{AUTH}/email-verification/confirm", json={**credentials, "username": "!"}).status_code == 422
    assert client.post(f"{AUTH}/email-verification/confirm", json=credentials).status_code == 201
    assert client.post(f"{AUTH}/email-verification/confirm", json=credentials).status_code == 422
    assert client.post(f"{AUTH}/register", json=payload).status_code == 202
    assert len(messages) == 1
    assert login(client, password="ignored-password").status_code == 401

    for identifier in (EMAIL.upper(), "Reader"):
        response = login(client, identifier)
        assert response.status_code == 200
        session = response.json["data"]
        assert session["user"]["role"] == "user"
        assert client.get(SPARK_SUMMARY, headers=authorization(session)).status_code == 200
        assert client.get("/api/v1/posts/me", headers=authorization(session)).status_code == 403
    assert client.get(LATEST).status_code == 200
    assert client.get(SPARK_SUMMARY).status_code == 401


def test_signup_can_resend_an_expired_link_and_retry_a_taken_username(app, client, messages):
    register_reader(client, messages)
    email = "another@example.test"
    assert client.post(f"{AUTH}/register", json={"email": email}).status_code == 202
    expired = email_token(messages, VERIFY_LINK, email)
    with app.app_context():
        token = db.session.get(AccountToken, sha256(expired.encode()).hexdigest())
        token.expires_at = datetime.now(timezone.utc) - timedelta(seconds=1)
        db.session.commit()

    confirm = f"{AUTH}/email-verification/confirm"
    fields = {"username": "another", "password": PASSWORD}
    assert client.post(confirm, json={**fields, "token": expired}).status_code == 422
    assert client.post(f"{AUTH}/register", json={"email": email}).status_code == 202
    current = email_token(messages, VERIFY_LINK, email)
    duplicate = client.post(confirm, json={**fields, "token": current, "username": "READER"})
    assert duplicate.status_code == 409 and duplicate.json["error"]["code"] == "USERNAME_TAKEN"
    assert client.post(confirm, json={**fields, "token": current}).status_code == 201


def test_signup_can_sign_in_directly_when_the_browser_asks(app, client, messages):
    confirm = f"{AUTH}/email-verification/confirm"
    assert client.post(f"{AUTH}/register", json={"email": EMAIL}).status_code == 202
    token = email_token(messages, VERIFY_LINK)
    browser = app.test_client()
    fields = {"token": token, "username": "reader", "password": PASSWORD}

    # 只有明确的 true 才算请求登录；失败的确认不写 Cookie。
    invalid = browser.post(confirm, json={**fields, "token": "b" * 43, "sign_in": True})
    assert invalid.status_code == 422 and browser.get_cookie("csrf_refresh_token") is None

    created = browser.post(confirm, json={**fields, "sign_in": True})
    assert created.status_code == 201
    session = created.json["data"]
    assert session["user"]["username"] == "reader" and session["user"]["role"] == "user"
    assert client.get(SPARK_SUMMARY, headers=authorization(session)).status_code == 200
    refreshed = browser.post(f"{AUTH}/refresh", headers={"X-CSRF-TOKEN": browser.get_cookie("csrf_refresh_token").value})
    assert refreshed.status_code == 200 and refreshed.json["data"]["user"]["username"] == "reader"
    with app.app_context():
        assert db.session.scalar(db.select(User).where(User.username_normalized == "reader")).last_login_at is not None

    # 链接只能用一次，登录与否都一样。
    assert browser.post(confirm, json={**fields, "sign_in": True}).status_code == 422

    other = app.test_client()
    assert client.post(f"{AUTH}/register", json={"email": "another@example.test"}).status_code == 202
    second = email_token(messages, VERIFY_LINK, "another@example.test")
    plain = other.post(confirm, json={"token": second, "username": "another", "password": PASSWORD, "sign_in": "yes"})
    assert plain.status_code == 201 and plain.json["data"] == {"username": "another"}
    assert other.get_cookie("csrf_refresh_token") is None


def test_account_mail_preserves_spark_destination(client, messages):
    destination = "/tools/spark?from=setup#spark-history"
    assert client.post(f"{AUTH}/register", json={"email": EMAIL, "next": destination}).status_code == 202
    token = email_token(messages, VERIFY_LINK, destination=destination)
    assert client.post(f"{AUTH}/email-verification/confirm", json={
        "token": token, "username": "reader", "password": PASSWORD,
    }).status_code == 201

    destination = "/tools/spark/#spark-friends"
    assert client.post(f"{AUTH}/password-reset/request", json={"email": EMAIL, "next": destination}).status_code == 202
    email_token(messages, RESET_LINK, destination=destination)


def test_account_mail_ignores_destinations_outside_spark(client, messages):
    for destination in ("https://example.test/tools/spark", "//example.test/tools/spark", "/\\example.test/tools/spark",
                        "/studio", "/tools/spark/login", "/tools/spark\n#section", "/posts/old-article"):
        assert client.post(f"{AUTH}/register", json={"email": EMAIL, "next": destination}).status_code == 202
        email_token(messages, VERIFY_LINK)


def test_legacy_member_can_sign_in_and_keeps_ownership_of_an_unverified_email(app, client, messages):
    reset_code = "a" * 43
    with app.app_context():
        member = User(username="reader", username_normalized="reader", email=EMAIL, email_normalized=EMAIL,
                      nickname="Reader", legacy_sign_in=True)
        member.set_password(PASSWORD)
        db.session.add(member)
        db.session.flush()
        db.session.add(AccountToken(token_hash=sha256(reset_code.encode()).hexdigest(), email=EMAIL,
                                    user_id=member.id, purpose="password_reset",
                                    expires_at=datetime.now(timezone.utc) + timedelta(minutes=5)))
        db.session.commit()

    browser = app.test_client()
    signed_in = login(browser)
    assert signed_in.status_code == 200
    refreshed = browser.post(f"{AUTH}/refresh", headers={"X-CSRF-TOKEN": browser.get_cookie("csrf_refresh_token").value})
    assert refreshed.status_code == 200
    headers = authorization(refreshed.json["data"])
    assert client.get("/api/v1/spark/summary", headers=headers).status_code == 200
    assert client.get("/api/v1/posts/me", headers=headers).status_code == 403
    assert client.post(f"{AUTH}/register", json={"email": EMAIL}).status_code == 202
    assert client.post(f"{AUTH}/password-reset/request", json={"email": EMAIL}).status_code == 202
    assert messages == []
    assert client.post(f"{AUTH}/password-reset/confirm", json={"token": reset_code, "password": NEW_PASSWORD}).status_code == 422


def test_password_reset_cancels_live_and_rotated_sessions(app, client, messages):
    register_reader(client, messages)
    first, second = app.test_client(), app.test_client()
    first_session = login(first).json["data"]
    second_session = login(second).json["data"]
    refreshed = first.post(f"{AUTH}/refresh", headers={"X-CSRF-TOKEN": first.get_cookie("csrf_refresh_token").value})
    assert refreshed.status_code == 200

    request_reset = f"{AUTH}/password-reset/request"
    unknown = client.post(request_reset, json={"email": "other@example.test"})
    known = client.post(request_reset, json={"email": EMAIL})
    assert known.status_code == unknown.status_code == 202
    assert known.json["data"] is unknown.json["data"] is None
    assert len(messages) == 2
    first_token = email_token(messages, RESET_LINK)
    assert client.post(request_reset, json={"email": EMAIL}).status_code == 202
    other_token = email_token(messages, RESET_LINK)

    confirm = f"{AUTH}/password-reset/confirm"
    assert client.post(confirm, json={"token": first_token, "password": "short"}).status_code == 422
    assert client.post(confirm, json={"token": first_token, "password": NEW_PASSWORD}).status_code == 200
    for token in (first_token, other_token):
        assert client.post(confirm, json={"token": token, "password": PASSWORD}).status_code == 422
    for session in (first_session, second_session, refreshed.json["data"]):
        assert client.get(SPARK_SUMMARY, headers=authorization(session)).status_code == 401
    for browser in (first, second):
        assert browser.post(f"{AUTH}/refresh", headers={"X-CSRF-TOKEN": browser.get_cookie("csrf_refresh_token").value}).status_code == 401
    assert login(client).status_code == 401
    assert login(client, password=NEW_PASSWORD).status_code == 200


def test_logout_revokes_the_latest_rotation_of_the_same_browser_session(app, client, messages):
    register_reader(client, messages)
    browser = app.test_client()
    signed_in = login(browser).json["data"]
    refresh = browser.get_cookie("yingmo_refresh_token", path=AUTH).value
    csrf = browser.get_cookie("csrf_refresh_token").value
    cookies = {"Cookie": f"yingmo_refresh_token={refresh}", "X-CSRF-TOKEN": csrf}
    first_rotation = client.post(f"{AUTH}/refresh", headers=cookies)
    second_rotation = client.post(f"{AUTH}/refresh", headers=cookies)
    assert first_rotation.status_code == second_rotation.status_code == 200
    assert client.get(SPARK_SUMMARY, headers=authorization(first_rotation.json["data"])).status_code == 200
    assert client.post(f"{AUTH}/logout", headers=cookies).status_code == 200
    for session in (signed_in, first_rotation.json["data"], second_rotation.json["data"]):
        assert client.get(SPARK_SUMMARY, headers=authorization(session)).status_code == 401
