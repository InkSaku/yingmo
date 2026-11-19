from io import BytesIO

import pytest
from PIL import Image, TiffImagePlugin


API = "/api/v1"
AUTH = f"{API}/auth"
POSTS = f"{API}/posts"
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
def author(app, client):
    result = app.test_cli_runner().invoke(args=[
        "create-admin", "--username", "author", "--nickname", "作者",
        "--email", "author@example.test", "--password", PASSWORD,
    ])
    assert result.exit_code == 0, result.output
    return response_data(client.post(
        f"{AUTH}/login", json={"identifier": "author", "password": PASSWORD},
    ))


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


def test_author_login_refresh_and_logout(app, author):
    browser = app.test_client()
    login = response_data(browser.post(
        f"{AUTH}/login", json={"identifier": "author", "password": PASSWORD},
    ))
    assert login["user"]["id"] == author["user"]["id"]
    assert "refresh_token" not in login
    assert response_data(browser.get(f"{AUTH}/me", headers=bearer(login)))["username"] == "author"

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
    assert response_data(browser.get(f"{AUTH}/me", headers=bearer(renewed)))["id"] == author["user"]["id"]

    new_csrf = browser.get_cookie(csrf_name).value
    assert browser.post(f"{AUTH}/logout").status_code == 401
    response_data(browser.post(f"{AUTH}/logout", headers={"X-CSRF-TOKEN": new_csrf}))
    assert browser.get_cookie(refresh_name, path=AUTH) is None
    assert browser.get_cookie(csrf_name) is None
    assert browser.post(f"{AUTH}/refresh", headers={"X-CSRF-TOKEN": new_csrf}).status_code == 401
    after_logout = browser.get(f"{AUTH}/me", headers=bearer(renewed))
    assert after_logout.status_code == 401
    assert after_logout.json["error"]["code"] == "TOKEN_REVOKED"


def test_post_visibility_matches_for_query_and_single_post(app, client, author):
    from app.access import can_read_post, readable_post_predicate
    from app.extensions import db
    from app.models import Post

    public = publish_note(client, author, "公开随记。")
    private = publish_note(client, author, "作者自己的随记。", visibility="private")
    draft = response_data(client.post(POSTS, headers=bearer(author), json={
        "title": "尚未发表", "location": "家附近", "mood": "平静",
    }), 201)
    assert draft["visibility"] == "public"
    assert draft["show_location"] is False
    author_id = author["user"]["id"]
    visible_ids = {public["id"], private["id"], draft["id"]}
    with app.app_context():
        for user_id, expected in [(None, {public["id"]}), (author_id, visible_ids)]:
            selected = db.session.scalars(db.select(Post.id).where(readable_post_predicate(user_id)))
            assert set(selected) == expected
            for post_id in visible_ids:
                assert can_read_post(user_id, db.session.get(Post, post_id)) == (post_id in expected)


def test_public_photo_derivatives_strip_exif(client, author):
    angle = TiffImagePlugin.IFDRational
    exif = Image.Exif()
    exif[271] = "Demo camera"
    exif[274] = 6
    exif[34853] = {1: "N", 2: (angle(0), angle(0), angle(0)), 3: "E", 4: (angle(0), angle(0), angle(0))}
    image = BytesIO()
    Image.new("RGB", (1200, 800), "steelblue").save(image, "JPEG", exif=exif)
    original_bytes = image.getvalue()
    image.seek(0)

    headers = bearer(author)
    media = response_data(client.post(
        f"{API}/uploads/images", headers=headers, data={"file": (image, "gps.jpg")},
    ), 201)
    draft = response_data(client.post(POSTS, headers=headers, json={
        "title": "散步照片", "body": "一张带定位的照片。", "cover_media_id": media["id"], "slug": "walk",
    }), 201)
    response_data(client.post(f"{POSTS}/{draft['id']}/publish", headers=headers, json={}))

    for path, size in [(media["display_path"], (800, 1200)), (media["thumbnail_path"], (427, 640))]:
        response = client.get(path)
        assert response.status_code == 200
        assert response.mimetype == "image/webp"
        with Image.open(BytesIO(response.data)) as public:
            assert public.size == size
            assert not public.getexif()
            assert not {"exif", "xmp", "icc_profile"} & public.info.keys()

    path = media["original_download_path"]
    assert client.get(path).status_code == 401
    response = client.get(path, headers=headers)
    assert response.status_code == 200
    assert response.data == original_bytes
    with Image.open(BytesIO(response.data)) as original:
        assert original.getexif().get_ifd(34853)[1] == "N"


def test_on_this_day_follows_china_calendar(app, client, author):
    """往年今日按北京时间判断哪一天（D-029），不按 UTC。"""
    from datetime import date, datetime, timezone

    from app.common.time import community_today
    from app.extensions import db
    from app.home.on_this_day import on_this_day_data
    from app.models import Post

    morning = publish_note(client, author, "北京清晨写下的随记。", visibility="public")["id"]
    late = publish_note(client, author, "北京次日凌晨写下的随记。", visibility="public")["id"]
    with app.app_context():
        # 2025-11-19 07:30 北京 = 11-18 23:30 UTC；2025-11-20 01:00 北京 = 11-19 17:00 UTC
        db.session.get(Post, morning).occurred_at = datetime(2025, 11, 18, 23, 30, tzinfo=timezone.utc)
        db.session.get(Post, late).occurred_at = datetime(2025, 11, 19, 17, 0, tzinfo=timezone.utc)
        db.session.commit()

        viewer = author["user"]["id"]
        data, total = on_this_day_data(viewer, today=date(2026, 11, 19))
        assert [item["id"] for item in data["items"]] == [morning]
        assert data["items"][0]["memory_year"] == 2025
        assert data["year_facets"] == [{"year": 2025, "years_ago": 1, "count": 1}]
        assert total == 1

    # 美东 11-19 晚上 8 点，北京已经是 11-20
    assert community_today(datetime(2026, 11, 20, 1, 0, tzinfo=timezone.utc)) == date(2026, 11, 20)
