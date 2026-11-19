from io import BytesIO

import pytest
from PIL import Image


API = "/api/v1"
AUTH = f"{API}/auth"
POSTS = f"{API}/posts"
COLLECTIONS = f"{API}/collections"
PASSWORD = "local-test-password"


def registration(username, invite_code):
    return {
        "username": username,
        "nickname": username,
        "email": f"{username}@example.test",
        "password": PASSWORD,
        "invite_code": invite_code,
    }


def response_data(response, status=200):
    payload = response.get_json()
    assert response.status_code == status, payload
    assert payload["ok"] is True
    return payload["data"]


def bearer(session):
    return {"Authorization": f"Bearer {session['access_token']}"}


@pytest.fixture
def accounts(app, client):
    sessions = {}
    for username in ("creator", "member", "outsider"):
        response = client.post(
            f"{AUTH}/register",
            json=registration(username, app.config["REGISTRATION_INVITE_CODE"]),
        )
        sessions[username] = response_data(response, 201)
    return sessions


@pytest.fixture
def collection(client, accounts):
    response = client.post(
        COLLECTIONS,
        headers=bearer(accounts["creator"]),
        json={
            "name": "周末散步",
            "slug": "weekend-walks",
            "member_ids": [accounts["member"]["user"]["id"]],
        },
    )
    return response_data(response, 201)


def publish_note(client, session, body, **fields):
    headers = bearer(session)
    draft = response_data(client.post(
        POSTS, headers=headers, json={"post_type": "note", "body": body, **fields},
    ), 201)
    published = response_data(client.post(f"{POSTS}/{draft['id']}/publish", headers=headers, json={}))
    assert published["status"] == "published"
    return published


def test_registration_requires_a_valid_invite(client, mailer):
    response = client.post(f"{AUTH}/register", json=registration("reader", "wrong-invite"))
    assert response.status_code == 422
    assert any(detail["field"] == "invite_code" for detail in response.json["error"]["details"])
    mailer.send.assert_not_called()


def test_register_login_refresh_and_logout(app, client, mailer):
    signup = response_data(client.post(
        f"{AUTH}/register", json=registration("reader", app.config["REGISTRATION_INVITE_CODE"]),
    ), 201)
    assert signup["user"]["email_verified"] is False
    assert signup["verification_email_sent"] is True
    mailer.send.assert_called_once()
    message = mailer.send.call_args.args[0]
    assert message.to == "reader@example.test"
    assert "/verify-email#token=" in message.text

    browser = app.test_client()
    login = response_data(browser.post(
        f"{AUTH}/login", json={"identifier": "reader", "password": PASSWORD},
    ))
    assert login["user"]["id"] == signup["user"]["id"]
    assert "refresh_token" not in login
    assert response_data(browser.get(f"{AUTH}/me", headers=bearer(login)))["username"] == "reader"

    refresh_name = "yingmo_refresh_token"
    csrf_name = "csrf_refresh_token"
    refresh_cookie = browser.get_cookie(refresh_name, path=AUTH)
    csrf_cookie = browser.get_cookie(csrf_name)
    assert refresh_cookie is not None and refresh_cookie.http_only
    assert csrf_cookie is not None and not csrf_cookie.http_only
    assert browser.post(f"{AUTH}/refresh").status_code == 401

    renewed = response_data(browser.post(
        f"{AUTH}/refresh", headers={"X-CSRF-TOKEN": csrf_cookie.value},
    ))
    assert renewed["access_token"] != login["access_token"]
    assert browser.get_cookie(refresh_name, path=AUTH).value != refresh_cookie.value
    assert response_data(browser.get(f"{AUTH}/me", headers=bearer(renewed)))["id"] == signup["user"]["id"]

    new_csrf = browser.get_cookie(csrf_name).value
    assert browser.post(f"{AUTH}/logout").status_code == 401
    response_data(browser.post(f"{AUTH}/logout", headers={"X-CSRF-TOKEN": new_csrf}))
    assert browser.get_cookie(refresh_name, path=AUTH) is None
    assert browser.get_cookie(csrf_name) is None
    assert browser.post(f"{AUTH}/refresh", headers={"X-CSRF-TOKEN": new_csrf}).status_code == 401
    after_logout = browser.get(f"{AUTH}/me", headers=bearer(renewed))
    assert after_logout.status_code == 401
    assert after_logout.json["error"]["code"] == "TOKEN_REVOKED"


def test_post_visibility_matches_in_lists_and_details(client, accounts, collection):
    author = accounts["creator"]
    members_only = publish_note(client, author, "所有成员能读的随记。", visibility="login_only")["id"]
    private = publish_note(client, author, "作者自己的随记。", visibility="private")["id"]
    in_collection = publish_note(client, author, "留在合集里的随记。", collection_id=collection["id"])["id"]
    visible_ids = {
        "creator": {members_only, private, in_collection},
        "member": {members_only, in_collection},
        "outsider": {members_only},
    }
    for name, visible in visible_ids.items():
        headers = bearer(accounts[name])
        listed = response_data(client.get(POSTS, headers=headers))
        assert {post["id"] for post in listed} == visible, name
        for post_id in (members_only, private, in_collection):
            expected = 200 if post_id in visible else 404
            response = client.get(f"{POSTS}/{post_id}", headers=headers)
            assert response.status_code == expected, (name, post_id, response.json)

    assert client.get(POSTS).status_code == 401
    assert client.get(f"{POSTS}/{members_only}").status_code == 401


def test_collection_members_can_read_and_contribute(client, accounts, collection):
    note = publish_note(client, accounts["member"], "合集成员投稿。", collection_id=collection["id"])
    details_url = f"{COLLECTIONS}/{collection['slug']}"
    for role in ("creator", "member"):
        view = response_data(client.get(details_url, headers=bearer(accounts[role])))
        assert {post["id"] for post in view["posts"]} == {note["id"]}
    outsider = bearer(accounts["outsider"])
    assert client.get(details_url, headers=outsider).status_code == 404
    denied = client.post(
        POSTS, headers=outsider,
        json={"post_type": "note", "body": "非成员投稿。", "collection_id": collection["id"]},
    )
    assert denied.status_code == 404

    manage_url = f"{COLLECTIONS}/{collection['id']}"
    for role in ("member", "outsider"):
        denied = client.patch(manage_url, headers=bearer(accounts[role]), json={"name": "修改名称"})
        assert denied.status_code == 404, role
    renamed = response_data(client.patch(
        manage_url, headers=bearer(accounts["creator"]), json={"name": "散步记录"},
    ))
    assert renamed["name"] == "散步记录"


@pytest.mark.parametrize("share_with_collection", [False, True], ids=["private-post", "collection-post"])
def test_protected_image_and_thumbnail_follow_post_visibility(client, accounts, collection, share_with_collection):
    image = BytesIO()
    Image.new("RGB", (12, 8), "steelblue").save(image, "JPEG")
    image.seek(0)
    creator = accounts["creator"]
    media = response_data(client.post(
        f"{API}/uploads/images", headers=bearer(creator), data={"file": (image, "walk.jpg")},
    ), 201)
    scope = {"collection_id": collection["id"]} if share_with_collection else {"visibility": "private"}
    note = publish_note(client, creator, "散步时拍的图片。", cover_media_id=media["id"], **scope)
    assert note["cover_media"]["id"] == media["id"]

    for path in (media["read_path"], media["thumbnail_path"]):
        assert client.get(path).status_code == 401
        for role in ("creator", "member", "outsider"):
            allowed = role == "creator" or (role == "member" and share_with_collection)
            result = client.get(path, headers=bearer(accounts[role]))
            assert result.status_code == (200 if allowed else 404), (role, path)
            if allowed:
                assert result.mimetype == "image/webp"
                with Image.open(BytesIO(result.data)) as downloaded:
                    assert downloaded.size == (12, 8)


def test_on_this_day_follows_china_calendar(app, client, accounts):
    """往年今日按北京时间判断哪一天（D-029），不按 UTC。"""
    from datetime import date, datetime, timezone

    from app.common.time import community_today
    from app.extensions import db
    from app.home.on_this_day import on_this_day_data
    from app.models import Post

    author = accounts["creator"]
    morning = publish_note(client, author, "北京清晨写下的随记。", visibility="login_only")["id"]
    late = publish_note(client, author, "北京次日凌晨写下的随记。", visibility="login_only")["id"]
    with app.app_context():
        # 2025-11-19 07:30 北京 = 11-18 23:30 UTC；2025-11-20 01:00 北京 = 11-19 17:00 UTC
        db.session.get(Post, morning).occurred_at = datetime(2025, 11, 18, 23, 30, tzinfo=timezone.utc)
        db.session.get(Post, late).occurred_at = datetime(2025, 11, 19, 17, 0, tzinfo=timezone.utc)
        db.session.commit()

        viewer = accounts["member"]["user"]["id"]
        data, total = on_this_day_data(viewer, today=date(2026, 11, 19))
        assert [item["id"] for item in data["items"]] == [morning]
        assert data["items"][0]["memory_year"] == 2025
        assert data["year_facets"] == [{"year": 2025, "years_ago": 1, "count": 1}]
        assert total == 1

    # 美东 11-19 晚上 8 点，北京已经是 11-20
    assert community_today(datetime(2026, 11, 20, 1, 0, tzinfo=timezone.utc)) == date(2026, 11, 20)
