from datetime import date, datetime, timezone
from html.parser import HTMLParser
from io import BytesIO
import json
from uuid import uuid4
from zipfile import ZipFile

import pytest
from PIL import Image, TiffImagePlugin

from app.common.time import community_today
from app.extensions import db
from app.models import ArticleSlug, Media, Post, PostRevision, Tag, User
from app.storage import get_storage


API = "/api/v1"
AUTH = f"{API}/auth"
POSTS = f"{API}/posts"
UPLOADS = f"{API}/uploads"
USERS = f"{API}/users"
CATEGORIES = f"{API}/categories"
TAGS = f"{API}/tags"
SEARCH = f"{API}/search"
LATEST = f"{POSTS}/latest"
ALBUM = f"{UPLOADS}/album"
ARCHIVE = f"{API}/archive"
PASSWORD = "local-test-password"


def response_data(response, status=200):
    payload = response.get_json()
    assert response.status_code == status, payload
    assert payload["ok"] is True
    return payload["data"]


def bearer(session):
    return {"Authorization": f"Bearer {session['access_token']}"}


def create_author(app, username):
    return app.test_cli_runner().invoke(args=[
        "create-admin", "--username", username, "--nickname", "作者",
        "--email", f"{username}@example.test", "--password", PASSWORD,
    ])


def login(client, password=PASSWORD):
    return client.post(f"{AUTH}/login", json={"identifier": "author", "password": password})


@pytest.fixture
def author(app, client):
    result = create_author(app, "author")
    assert result.exit_code == 0, result.output
    return bearer(response_data(login(client)))


def create_article(client, author, slug, *, published=True, **fields):
    payload = {"title": slug, "body": "## 一段路\n\n午后散步。", "slug": slug}
    payload.update(fields)
    draft = response_data(client.post(POSTS, headers=author, json=payload), 201)
    if not published:
        return draft
    return response_data(client.post(f"{POSTS}/{draft['id']}/publish", headers=author, json={}))


@pytest.fixture
def reader(app, client):
    with app.app_context():
        account = User(
            username="reader", username_normalized="reader", nickname="读者",
            email="reader@example.test", email_normalized="reader@example.test",
            email_verified_at=datetime.now(timezone.utc),
        )
        account.set_password(PASSWORD)
        db.session.add(account)
        db.session.commit()
    return bearer(response_data(client.post(f"{AUTH}/login", json={"identifier": "reader", "password": PASSWORD})))


def article_detail(client, slug, reader):
    return client.get(f"{POSTS}/slug/{slug}", headers=reader)


class DocumentHead(HTMLParser):
    def __init__(self, response):
        super().__init__()
        assert response.mimetype == "text/html"
        self.title = ""
        self.meta = []
        self.links = {}
        self.scripts = []
        self._in_title = False
        self.feed(response.get_data(as_text=True))

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "title":
            self._in_title = True
        elif tag == "meta" and "content" in attrs:
            self.meta.append((attrs.get("property") or attrs.get("name"), attrs["content"]))
        elif tag == "link":
            self.links[attrs["rel"]] = attrs["href"]
        elif tag == "script":
            self.scripts.append(attrs)

    def handle_endtag(self, tag):
        if tag == "title":
            self._in_title = False

    def handle_data(self, data):
        if self._in_title:
            self.title += data

    def values(self, name):
        return [value for key, value in self.meta if key == name]


def upload_jpeg(client, author, size=(20, 12), **save_options):
    image = BytesIO()
    Image.new("RGB", size, "steelblue").save(image, "JPEG", **save_options)
    original = image.getvalue()
    image.seek(0)
    response = client.post(f"{UPLOADS}/images", headers=author, data={"file": (image, "walk.jpg")})
    return response_data(response, 201), original


def test_note_photos_follow_note_visibility_and_versioned_removal(client, author, reader):
    photo, _ = upload_jpeg(client, author)
    illustration, _ = upload_jpeg(client, author)
    response_data(client.patch(f"{UPLOADS}/manage/media/{illustration['id']}", headers=author,
                               json={"is_illustration": True}))
    body = "傍晚去河边，**风停了一会儿**。"
    draft = response_data(client.post(POSTS, headers=author, json={
        "post_type": "note", "body": body, "location": "只记给自己看的地点",
        "attach_image_ids": [photo["id"], illustration["id"]],
    }), 201)
    note_path = f"{POSTS}/notes/{draft['id']}"
    edit_path = f"{POSTS}/{draft['id']}"
    for path in (note_path, f"{POSTS}/notes", photo["thumbnail_path"]):
        assert client.get(path).status_code == 401
    assert client.get(note_path, headers=reader).status_code == 404
    assert client.get(photo["display_path"], headers=reader).status_code == 404
    assert client.post(POSTS, headers=reader, json={"post_type": "note", "body": body}).status_code == 403

    publish = response_data(client.post(f"{edit_path}/publish", headers=author))
    detail = response_data(client.get(note_path, headers=reader))
    assert "<strong>风停了一会儿</strong>" in detail["rendered_html"]
    assert [image["id"] for image in detail["gallery_media"]] == [photo["id"], illustration["id"]]
    assert "location" not in detail and not detail["show_location"]
    first, = response_data(client.get(f"{POSTS}/notes", headers=reader))
    assert first["visual_count"] == 2 and first["content_excerpt"] == "傍晚去河边，风停了一会儿。"
    tile, = response_data(client.get(ALBUM, headers=reader))
    assert tile["id"] == photo["id"] and tile["post"] == {key: detail[key] for key in tile["post"]}
    assert tile["post"]["url"] == f"/notes/{draft['id']}"
    assert client.get(photo["display_path"], headers=reader).mimetype == "image/webp"
    assert client.get(photo["original_download_path"], headers=reader).status_code == 403
    response = client.get(f"/notes/{draft['id']}")
    assert DocumentHead(response).title == "随记 · 映墨"
    assert "傍晚去河边" not in response.get_data(as_text=True)

    version = publish["edit_version"]
    removed = response_data(client.patch(edit_path, headers=author, json={
        "expected_version": version, "detach_image_ids": [photo["id"]], "show_location": True,
    }))
    assert client.patch(edit_path, headers=author, json={
        "expected_version": version, "body": "迟到的修改",
    }).status_code == 409
    assert client.get(photo["thumbnail_path"], headers=reader).status_code == 404
    assert not response_data(client.get(ALBUM, headers=reader))
    assert response_data(client.get(note_path, headers=reader))["location"] == "只记给自己看的地点"
    response_data(client.patch(edit_path, headers=author, json={
        "expected_version": removed["edit_version"], "visibility": "private",
    }))
    assert client.get(note_path, headers=reader).status_code == 404
    assert client.get(illustration["display_path"], headers=reader).status_code == 404
    assert not response_data(client.get(f"{POSTS}/notes", headers=reader))


def test_note_cursor_and_photo_only_publish(client, author, reader):
    def add_note(**fields):
        draft = response_data(client.post(POSTS, headers=author, json={"post_type": "note", **fields}), 201)
        return response_data(client.post(f"{POSTS}/{draft['id']}/publish", headers=author))

    photo, _ = upload_jpeg(client, author)
    earlier = add_note(body="较早的随记", occurred_at="2026-10-12T23:50:00+08:00")
    midnight = add_note(body="同一时刻的第一条", occurred_at="2026-10-13T00:05:00+08:00")
    photo_note = add_note(attach_image_ids=[photo["id"]], occurred_at="2026-10-13T00:05:00+08:00")
    add_note(body="仅自己", visibility="private")

    next_cursor = None
    ids = []
    for _ in range(3):
        query = {"page_size": 1, **({"cursor": next_cursor} if next_cursor else {})}
        response = client.get(f"{POSTS}/notes", query_string=query, headers=reader)
        item, = response_data(response)
        ids.append(item["id"])
        next_cursor = response.get_json()["meta"]["next_cursor"]
    assert ids == [photo_note["id"], midnight["id"], earlier["id"]]
    assert next_cursor is None

    note_path = f"{POSTS}/notes/{photo_note['id']}"
    detail = response_data(client.get(note_path, headers=reader))
    assert detail["semantic_time"].startswith("2026-10-12T16:05:")
    assert detail["gallery_media"][0]["id"] == photo["id"]
    assert client.patch(f"{POSTS}/{photo_note['id']}", headers=author, json={
        "expected_version": photo_note["edit_version"], "detach_image_ids": [photo["id"]],
    }).status_code == 422
    assert client.get(photo["thumbnail_path"], headers=reader).status_code == 200
    assert client.get(f"{POSTS}/notes?cursor=invalid", headers=reader).status_code == 422


def test_reader_visibility_agrees_across_list_detail_album_and_images(client, author, reader):
    for path in (LATEST, ALBUM):
        assert client.get(path).status_code == 401
    cases = [
        ("public", {}, None, True),
        ("draft", {"published": False}, None, False),
        ("private", {"visibility": "private"}, None, False),
        ("archived", {}, "archive", False),
        ("deleted", {}, "delete", False),
    ]
    known_posts = {}
    for slug, fields, transition, visible in cases:
        photo, _ = upload_jpeg(client, author)
        post = create_article(client, author, slug, cover_media_id=photo["id"], **fields)
        if transition == "archive":
            response_data(client.post(f"{POSTS}/{post['id']}/archive", headers=author))
        elif transition == "delete":
            response_data(client.delete(f"{POSTS}/{post['id']}", headers=author))

        expected_status = 200 if visible else 404
        assert client.get(f"{POSTS}/slug/{slug}").status_code == 401
        assert article_detail(client, slug, reader).status_code == expected_status, slug
        for path in (photo["display_path"], photo["thumbnail_path"]):
            assert client.get(path).status_code == 401
            assert client.get(path, headers=reader).status_code == expected_status, (slug, path)
            if transition != "delete":
                assert client.get(path, headers=author).status_code == 200
        known_posts[slug] = post["id"]

    latest = response_data(client.get(LATEST, headers=reader))
    assert [article["slug"] for article in latest] == ["public"]
    assert latest[0]["cover_media"]["id"]
    assert "bound_media" not in latest[0]
    photo, = response_data(client.get(ALBUM, headers=reader))
    assert photo["post"]["slug"] == "public"
    assert photo["post"]["url"] == "/posts/public"
    assert photo["post"]["title"] == "public"
    detail = response_data(article_detail(client, "public", reader))
    assert detail["bound_media"] == [latest[0]["cover_media"]]
    assert "<h2" in detail["rendered_html"]
    assert detail["outline"]

    managed = response_data(client.get(f"{POSTS}/me", headers=author))
    assert {item["id"] for item in managed} == {
        post_id for slug, post_id in known_posts.items() if slug != "deleted"
    }
    for slug in ("draft", "private", "archived"):
        assert client.get(f"{POSTS}/me/{known_posts[slug]}", headers=author).status_code == 200

    public_id = known_posts["public"]
    response_data(client.patch(f"{POSTS}/{public_id}", headers=author, json={"visibility": "private"}))
    assert article_detail(client, "public", reader).status_code == 404
    assert client.get(photo["display_path"], headers=reader).status_code == 404
    assert response_data(client.get(LATEST, headers=reader)) == []
    assert response_data(client.get(ALBUM, headers=reader)) == []


def bind_to_post(client, author, photo, post):
    response_data(client.post(
        f"{UPLOADS}/{photo['id']}/bind", headers=author, json={"bound_type": "post", "bound_id": post["id"]},
    ))


def test_article_neighbors_only_link_to_public_published_articles(app, client, author, reader):
    slugs = ("newest", "before", "draft-before", "private-before", "middle", "private-after", "draft-after", "after")
    posts = {}
    for slug in slugs:
        visibility = "private" if slug.startswith("private-") else "public"
        posts[slug] = create_article(client, author, slug, visibility=visibility)["id"]

    timestamp = datetime(2026, 11, 19, 23, 0, tzinfo=timezone.utc)
    with app.app_context():
        for slug, post_id in posts.items():
            post = db.session.get(Post, post_id)
            post.published_at = timestamp if slug != "newest" else timestamp.replace(day=20)
            if slug.startswith("draft-"):
                # Keep the timestamp and slug so that public filtering must exclude drafts.
                post.status = "draft"
        db.session.commit()

    detail = response_data(article_detail(client, "middle", reader))
    assert detail["previous"] == {"title": "before", "slug": "before", "url": "/posts/before"}
    assert detail["next"] == {"title": "after", "slug": "after", "url": "/posts/after"}
    assert response_data(article_detail(client, "before", reader))["previous"] is None
    assert response_data(article_detail(client, "after", reader))["next"]["slug"] == "newest"
    assert response_data(article_detail(client, "newest", reader))["next"] is None


def test_public_photos_are_the_cover_and_what_the_body_shows(client, author, reader):
    cover, shown, unused, in_code = (upload_jpeg(client, author)[0] for _ in range(4))
    post = create_article(client, author, "photos", published=False, cover_media_id=cover["id"])
    for photo in (shown, unused, in_code):
        bind_to_post(client, author, photo, post)
    edit_url = f"{POSTS}/{post['id']}"
    response_data(client.patch(edit_url, headers=author, json={"body": (
        f"沿河走了一趟。\n\n[[ym-media:{shown['id']}]]\n\n"
        f"占位符这样写：\n\n```text\n[[ym-media:{in_code['id']}]]\n```\n\n行内也一样：`[[ym-media:{unused['id']}]]`"
    )}))
    response_data(client.post(f"{edit_url}/publish", headers=author, json={}))

    def public_ids():
        detail = {photo["id"] for photo in response_data(article_detail(client, "photos", reader))["bound_media"]}
        assert {photo["id"] for photo in response_data(client.get(ALBUM, headers=reader))} == detail
        for photo in (cover, shown, unused, in_code):
            expected = 200 if photo["id"] in detail else 404
            assert client.get(photo["display_path"], headers=reader).status_code == expected
            assert client.get(photo["thumbnail_path"], headers=reader).status_code == expected
            assert client.get(photo["display_path"], headers=author).status_code == 200
        return detail

    # 绑在文章上、只出现在代码里的图都不公开
    assert public_ids() == {cover["id"], shown["id"]}

    # 作者从正文删掉这张图，即使没有解绑，读者也看不到了
    edited = response_data(client.patch(edit_url, headers=author, json={"body": "沿河走了一趟。"}))
    assert public_ids() == {cover["id"]}

    # 恢复修订时，图跟着正文回来
    revisions_url = f"{POSTS}/me/{post['id']}/revisions"
    revision = next(item for item in response_data(client.get(revisions_url, headers=author))
                    if "body" in item["changed_fields"])
    response_data(client.post(
        f"{revisions_url}/{revision['id']}/restore", headers=author,
        json={"expected_version": edited["edit_version"]},
    ))
    assert public_ids() == {cover["id"], shown["id"]}


def test_author_can_mark_a_public_cover_as_an_illustration(client, author, reader):
    cover, _ = upload_jpeg(client, author)
    create_article(client, author, "ink-cover", cover_media_id=cover["id"])
    path = f"{UPLOADS}/manage/media/{cover['id']}"

    assert cover["is_illustration"] is False
    assert client.patch(path, json={"is_illustration": True}).status_code == 401
    assert client.patch(path, headers=author, json={"is_illustration": "true"}).status_code == 422

    for mark in (True, False):
        updated = response_data(client.patch(path, headers=author, json={"is_illustration": mark}))
        assert updated["is_illustration"] is mark
        detail = response_data(article_detail(client, "ink-cover", reader))
        latest, = response_data(client.get(LATEST, headers=reader))
        assert detail["cover_media"]["is_illustration"] is mark
        assert latest["cover_media"]["is_illustration"] is mark
        photos = response_data(client.get(ALBUM, headers=reader))
        assert [photo["id"] for photo in photos] == ([] if mark else [cover["id"]])


def test_excerpt_is_the_prose_a_reader_sees(client, author, reader):
    photo, _ = upload_jpeg(client, author)
    body = (
        "## 三段路\n\n回家把步数 $s_i$ 抄进表格。[^1]\n\n```python\nprint(1)\n```\n\n"
        f"[[ym-media:{photo['id']}]]\n\n$$\n\\bar{{s}}\n$$\n\n| 段 | 步数 |\n|---|---|\n| 一 | 1850 |\n\n"
        "- 列表 **加粗**\n\n[^1]: 注脚"
    )
    create_article(client, author, "prose", body=body, cover_media_id=photo["id"])
    create_article(client, author, "summary", body=body, summary="  作者写的摘要。 ")
    excerpts = {article["slug"]: article["content_excerpt"] for article in response_data(client.get(LATEST, headers=reader))}
    assert excerpts == {"prose": "回家把步数 s_i 抄进表格。\n列表 加粗", "summary": "作者写的摘要。"}
    assert response_data(article_detail(client, "prose", reader))["content_excerpt"] == excerpts["prose"]


def test_home_share_and_reader_shell_keep_the_vite_build(app, client, author, tmp_path):
    dist = tmp_path / "dist"
    app.config["WEB_DIST_DIR"] = dist
    site = app.config["SITE_URL"]

    home = client.get("/", headers={"Host": "untrusted.test"})
    assert home.status_code == 200
    home_head = DocumentHead(home)
    assert home_head.title == "映墨"
    assert home_head.values("og:type") == ["website"]
    assert home_head.values("og:url") == [f"{site}/"]
    assert home_head.links["canonical"] == f"{site}/"
    assert home_head.values("description") == home_head.values("og:description")
    assert home_head.values("og:image") == [f"{site}/api/v1/share/home/{name}.jpg" for name in ("wide", "square")]
    wechat = client.get("/", headers={"User-Agent": "MicroMessenger"})
    assert "User-Agent" in wechat.vary
    assert DocumentHead(wechat).values("og:image") == home_head.values("og:image")[::-1]

    assets = dist / "assets"
    assets.mkdir(parents=True)
    (assets / "index-qa.js").write_text("export {}", encoding="utf-8")
    (dist / "index.html").write_text(
        '<html><head><title>初始标题</title><script nonce="__YINGMO_THEME_NONCE__">/* theme */</script>'
        '<script type="module" src="/assets/index-qa.js"></script></head><body><div id="root"></div></body></html>',
        encoding="utf-8",
    )
    title = '标题 <一> & "引号"'
    description = '摘要 <img src="x"> & "引号"'
    create_article(client, author, "share-html", title=title, summary=description)
    response = client.get("/posts/share-html?from=chat")
    assert response.status_code == 200
    assert response.headers["Cache-Control"] == "private, no-store"
    head = DocumentHead(response)
    assert head.title == "文章 · 映墨"
    assert head.values("robots") == ["noindex,nofollow"]
    assert not any(key.startswith("og:") for key, _ in head.meta)
    assert "canonical" not in head.links
    assert "标题 &lt;一&gt;" not in response.get_data(as_text=True)
    assert "摘要" not in response.get_data(as_text=True)
    assert b'<img src="x">' not in response.data
    nonce = head.scripts[0]["nonce"]
    assert nonce != "__YINGMO_THEME_NONCE__"
    assert f"'nonce-{nonce}'" in response.headers["Content-Security-Policy"]
    assert head.scripts[1]["src"] == "/assets/index-qa.js"
    asset = client.get("/assets/index-qa.js")
    assert asset.data == b"export {}"
    assert asset.cache_control.public and asset.cache_control.immutable
    assert client.get("/mark.svg").status_code == 200


def test_share_images_use_the_reader_display_and_crop_the_center(app, client, author, reader):
    # Three colored bands distinguish a centered square crop from stretching or edge cropping.
    image = Image.new("RGB", (800, 450), "red")
    image.paste("lime", (175, 0, 625, 450))
    image.paste("blue", (625, 0, 800, 450))
    exif = Image.Exif()
    exif[271] = "Demo camera"
    original = BytesIO()
    image.save(original, "JPEG", exif=exif)
    original.seek(0)
    photo = response_data(client.post(
        f"{UPLOADS}/images", headers=author, data={"file": (original, "share.jpg")},
    ), 201)
    create_article(client, author, "share-images", cover_media_id=photo["id"],
                   body="## 路上\n\n从河边走过。\n\n```text\n不进摘要\n```\n\n在桥上停一会。")
    with app.app_context():
        media = db.session.get(Media, photo["id"])
        assert media.display_key != media.storage_key
        # The share JPEGs must still be available from the existing WebP derivative.
        get_storage().delete(media.storage_key)

    for variant, size in (("wide", (1200, 675)), ("square", (600, 600))):
        path = f"{API}/share/covers/{photo['public_id']}/{variant}.jpg"
        assert client.get(path).status_code == 401
        response = client.get(path, headers=reader)
        assert response.status_code == 200
        assert response.mimetype == "image/jpeg"
        assert response.headers["Cache-Control"] == "private, no-store"
        with Image.open(BytesIO(response.data)) as preview:
            assert preview.size == size
            assert preview.format == "JPEG"
            assert not preview.getexif()
            left = preview.getpixel((12, size[1] // 2))
            right = preview.getpixel((size[0] - 12, size[1] // 2))
            if size[0] == size[1]:
                assert left[1] > 230 and right[1] > 230
            else:
                assert left[0] > 230 and right[2] > 230


def test_wide_share_image_fills_the_corners_of_a_portrait_cover(client, author, reader):
    cover, _ = upload_jpeg(client, author, size=(480, 640))
    create_article(client, author, "share-portrait", cover_media_id=cover["id"])
    response = client.get(f"{API}/share/covers/{cover['public_id']}/wide.jpg", headers=reader)
    assert response.status_code == 200
    with Image.open(BytesIO(response.data)) as preview:
        assert preview.size == (1200, 675)
        for point in ((0, 0), (1199, 0), (0, 674), (1199, 674)):
            assert preview.getpixel(point) == pytest.approx((70, 130, 180), abs=5)


def test_album_share_requires_a_reader_and_rechecks_visibility(client, author, reader):
    cover, _ = upload_jpeg(client, author)
    first = create_article(client, author, "album-cover", cover_media_id=cover["id"])
    body_photo, _ = upload_jpeg(client, author, size=(480, 640))
    post = create_article(client, author, "album-body", published=False,
                          body=f"沿河走。\n\n[[ym-media:{body_photo['id']}]]")
    bind_to_post(client, author, body_photo, post)
    response_data(client.post(f"{POSTS}/{post['id']}/publish", headers=author, json={}))
    private, _ = upload_jpeg(client, author)
    create_article(client, author, "album-private", visibility="private", cover_media_id=private["id"])

    def photos_on_page():
        response = client.get(ALBUM, headers=reader, query_string={"page_size": 1})
        return response_data(response), response.json["meta"]["next_cursor"]

    photos, cursor = photos_on_page()
    assert [photo["id"] for photo in photos] == [body_photo["id"]]
    assert photos[0]["post"]["url"] == "/posts/album-body"
    assert cursor
    remaining = client.get(ALBUM, headers=reader, query_string={"cursor": cursor})
    assert [photo["id"] for photo in response_data(remaining)] == [cover["id"]]

    response = client.get("/album/?from=chat", headers={"Host": "untrusted.test"})
    head = DocumentHead(response)
    assert response.status_code == 200 and head.title == "相册 · 映墨"
    assert head.values("og:image") == []
    assert body_photo["public_id"] not in response.get_data(as_text=True)
    paths = [f"{API}/share/album/{body_photo['public_id']}/{variant}.jpg" for variant in ("wide", "square")]
    for path, size in zip(paths, ((1200, 675), (600, 600)), strict=True):
        assert client.get(path).status_code == 401
        image = client.get(path, headers=reader)
        assert image.status_code == 200 and image.mimetype == "image/jpeg"
        with Image.open(BytesIO(image.data)) as preview:
            assert preview.size == size and not preview.getexif()
    assert client.get(f"{API}/share/album/{private['public_id']}/wide.jpg", headers=author).status_code == 404

    response_data(client.patch(f"{UPLOADS}/manage/media/{body_photo['id']}", headers=author,
                               json={"is_illustration": True}))
    assert [photo["id"] for photo in photos_on_page()[0]] == [cover["id"]]
    assert client.get(paths[0], headers=reader).status_code == 404
    assert client.get(body_photo["display_path"], headers=reader).status_code == 200
    cover_path = f"{API}/share/album/{cover['public_id']}/wide.jpg"
    assert client.get(cover_path, headers=reader).status_code == 200
    response_data(client.patch(f"{POSTS}/{first['id']}", headers=author, json={"visibility": "private"}))
    assert photos_on_page() == ([], None)
    assert client.get(cover_path, headers=reader).status_code == 404


def test_old_links_and_cover_images_recheck_reader_visibility(client, author, reader):
    for slug, fields in (("share-draft", {"published": False}), ("share-private", {"visibility": "private"})):
        cover, _ = upload_jpeg(client, author)
        create_article(client, author, slug, title="作者留存的标题", cover_media_id=cover["id"], **fields)
        response = client.get(f"/posts/{slug}")
        assert response.status_code == 200
        assert DocumentHead(response).values("og:title") == []
        assert "作者留存的标题" not in response.get_data(as_text=True)
        assert client.get(f"{API}/share/covers/{cover['public_id']}/square.jpg", headers=author).status_code == 404

    cover, _ = upload_jpeg(client, author)
    article = create_article(client, author, "share-old", cover_media_id=cover["id"],
                             body=f"正文里也有这张。\n\n[[ym-media:{cover['id']}]]")
    edit = f"{POSTS}/{article['id']}"
    response_data(client.patch(edit, headers=author, json={"slug": "share-current"}))
    old = client.get("/posts/share-old?from=wx&track=2")
    assert old.status_code == 200 and "Location" not in old.headers
    assert client.get(f"{POSTS}/slug/share-old").status_code == 401
    old_article = article_detail(client, "share-old", reader)
    assert old_article.status_code == 301
    assert old_article.headers["Location"] == f"{POSTS}/slug/share-current"
    share_image = f"{API}/share/covers/{cover['public_id']}/wide.jpg"
    assert client.get(share_image, headers=reader).status_code == 200

    response_data(client.patch(edit, headers=author, json={"visibility": "private"}))
    assert article_detail(client, "share-current", reader).status_code == 404
    assert article_detail(client, "share-old", reader).status_code == 404
    assert client.get(share_image, headers=reader).status_code == 404

    response_data(client.patch(edit, headers=author, json={"visibility": "public"}))
    assert client.get(share_image, headers=reader).status_code == 200
    response_data(client.patch(edit, headers=author, json={"cover_media_id": None}))
    assert client.get(share_image, headers=reader).status_code == 404
    assert client.get(cover["display_path"], headers=reader).status_code == 200


def test_cursor_pagination_breaks_timestamp_ties_and_rejects_foreign_cursors(app, client, author, reader):
    posts, photos = [], []
    for index in range(3):
        photo, _ = upload_jpeg(client, author)
        post = create_article(client, author, f"entry-{index}", cover_media_id=photo["id"])
        photos.append(photo["id"])
        posts.append(post["id"])
    timestamp = datetime(2026, 11, 19, 23, 0, tzinfo=timezone.utc)
    with app.app_context():
        for post_id, media_id in zip(posts, photos, strict=True):
            db.session.get(Post, post_id).published_at = timestamp
            db.session.get(Media, media_id).created_at = timestamp
        db.session.commit()

    for endpoint, ids, other in ((LATEST, posts, ALBUM), (ALBUM, photos, LATEST)):
        first = client.get(endpoint, headers=reader, query_string={"page_size": 2})
        assert [item["id"] for item in response_data(first)] == ids[:0:-1]
        cursor = first.json["meta"]["next_cursor"]
        assert cursor
        second = client.get(endpoint, headers=reader, query_string={"page_size": 2, "cursor": cursor})
        assert [item["id"] for item in response_data(second)] == ids[:1]
        assert second.json["meta"]["next_cursor"] is None
        assert client.get(endpoint, headers=reader, query_string={"cursor": "invalid"}).status_code == 422
        assert client.get(other, headers=reader, query_string={"cursor": cursor}).status_code == 422


def test_location_and_mood_are_opt_in_and_restore_with_revision(client, author, reader):
    photo, _ = upload_jpeg(client, author)
    fields = {"location": "作者家附近", "mood": "平静"}
    post = create_article(client, author, "private-location", cover_media_id=photo["id"], **fields)
    assert post["show_location"] is False
    assert {key: post[key] for key in fields} == fields
    edit_url = f"{POSTS}/{post['id']}"

    def public_metadata():
        article, = response_data(client.get(LATEST, headers=reader))
        album_photo, = response_data(client.get(ALBUM, headers=reader))
        return article, response_data(article_detail(client, "private-location", reader)), album_photo["post"]

    for item in public_metadata():
        assert item["show_location"] is False
        assert fields.keys().isdisjoint(item)

    assert client.patch(edit_url, headers=author, json={"show_location": "false"}).status_code == 422
    shown = response_data(client.patch(edit_url, headers=author, json={"show_location": True}))
    for item in public_metadata():
        assert item["show_location"] is True
        assert {key: item[key] for key in fields} == fields

    revisions_url = f"{POSTS}/me/{post['id']}/revisions"
    revision, = response_data(client.get(revisions_url, headers=author))
    assert "show_location" in revision["changed_fields"]
    restored = response_data(client.post(
        f"{revisions_url}/{revision['id']}/restore",
        headers=author,
        json={"expected_version": shown["edit_version"]},
    ))
    assert restored["post"]["show_location"] is False
    for item in public_metadata():
        assert fields.keys().isdisjoint(item)


def test_revision_history_is_author_only_and_restore_preserves_current_version(client, author, reader):
    unbound, _ = upload_jpeg(client, author)
    post = create_article(
        client, author, "history-original", title="最初版本",
        body=f"**第一份正文**\n\n[[ym-media:{unbound['id']}]]", published=False,
    )
    edit = f"{POSTS}/{post['id']}"
    history = f"{POSTS}/me/{post['id']}/revisions"
    draft = response_data(client.patch(f"{edit}/autosave", headers=author, json={
        "expected_version": post["edit_version"], "summary": "起草时的摘要",
    }))
    assert response_data(client.get(history, headers=author)) == []
    published = response_data(client.post(f"{edit}/publish", headers=author, json={
        "expected_version": draft["edit_version"],
    }))
    category = response_data(client.post(CATEGORIES, headers=author, json={
        "name": "修订测试分类", "slug": "revision-topic",
    }), 201)
    categorized = response_data(client.patch(edit, headers=author, json={
        "expected_version": published["edit_version"], "category_id": category["id"],
    }))
    original, = response_data(client.get(history, headers=author))
    assert original["changed_fields"] == ["category_id"]
    assert original["source_edit_version"] == published["edit_version"]

    other_window = bearer(response_data(login(client)))
    current = response_data(client.patch(edit, headers=other_window, json={
        "expected_version": categorized["edit_version"],
        "title": "恢复前的当前稿", "body": "**保留纯文本**", "content_format": "plain", "slug": "history-current",
    }))
    response = client.get(f"{history}?page_size=1", headers=author)
    saved, = response_data(response)
    assert response.json["meta"]["pagination"]["total"] == 2
    assert response.json["meta"]["pagination"]["has_next"]
    assert saved["source_edit_version"] == categorized["edit_version"] and "snapshot" not in saved
    assert response_data(client.get(f"{history}?page=2&page_size=1", headers=author)) == [original]
    assert response_data(client.get(f"{history}?page={10**20}", headers=author)) == []

    detail = f"{history}/{original['id']}"
    restore = f"{detail}/restore"
    for path in (history, detail):
        assert client.get(path).status_code == 401
        assert client.get(path, headers=reader).status_code == 403
    version = {"expected_version": current["edit_version"]}
    assert client.post(restore, json=version).status_code == 401
    assert client.post(restore, headers=reader, json=version).status_code == 403
    another = create_article(client, author, "another-history", published=False)
    assert client.get(f"{POSTS}/me/{another['id']}/revisions/{original['id']}", headers=author).status_code == 404
    assert client.get(f"{history}/{1 << 63}", headers=author).status_code == 404

    snapshot = response_data(client.get(detail, headers=author))["snapshot"]
    assert snapshot["slug"] == "history-original" and snapshot["category_id"] is None
    assert "<strong>第一份正文</strong>" in snapshot["rendered_html"]
    assert snapshot["bound_media"] == []
    assert client.post(restore, headers=author, json={}).status_code == 422
    conflict = client.post(restore, headers=author, json={"expected_version": categorized["edit_version"]})
    assert conflict.status_code == 409 and conflict.json["error"]["code"] == "EDIT_CONFLICT"
    assert conflict.json["error"]["details"]["current_version"] == current["edit_version"]
    assert len(response_data(client.get(history, headers=author))) == 2

    result = response_data(client.post(restore, headers=author, json=version))
    restored = result["post"]
    assert restored["title"] == "最初版本" and restored["category"] is None
    assert result["warnings"] == ["部分历史配图已不可用，恢复时已跳过。"]
    assert restored["edit_version"] > current["edit_version"]
    assert response_data(article_detail(client, "history-original", reader))["title"] == "最初版本"
    assert client.get(unbound["display_path"], headers=reader).status_code == 404

    backup, _, _ = response_data(client.get(history, headers=author))
    assert backup["reason"] == "restore" and backup["source_edit_version"] == current["edit_version"]
    backup_detail = f"{history}/{backup['id']}"
    previous_current = response_data(client.get(backup_detail, headers=author))["snapshot"]
    assert previous_current["title"] == current["title"] and previous_current["category_id"] == category["id"]
    assert previous_current["body"] == "**保留纯文本**" and previous_current["rendered_html"] is None

    restored_version = {"expected_version": restored["edit_version"]}
    no_op = client.post(restore, headers=author, json=restored_version)
    assert no_op.status_code == 409 and no_op.json["error"]["code"] == "REVISION_NO_CHANGES"
    assert len(response_data(client.get(history, headers=author))) == 3
    redone = response_data(client.post(f"{backup_detail}/restore", headers=author, json=restored_version))["post"]
    assert redone["slug"] == current["slug"] and redone["category"]["id"] == category["id"]

    response_data(client.delete(edit, headers=author))
    assert client.get(history, headers=author).status_code == 404
    assert client.get(detail, headers=author).status_code == 404
    assert client.post(restore, headers=author, json={"expected_version": redone["edit_version"]}).status_code == 404


def test_note_revision_restores_gallery_without_moving_other_posts_photos(app, client, author, reader):
    first, second, replacement = [upload_jpeg(client, author)[0] for _ in range(3)]
    original_ids = [first["id"], second["id"]]
    replacement_ids = [second["id"], replacement["id"]]
    draft = response_data(client.post(POSTS, headers=author, json={
        "post_type": "note", "attach_image_ids": original_ids,
    }), 201)
    edit = f"{POSTS}/{draft['id']}"
    published = response_data(client.post(f"{edit}/publish", headers=author, json={}))
    history = f"{POSTS}/me/{draft['id']}/revisions"
    updated = response_data(client.patch(edit, headers=author, json={
        "expected_version": published["edit_version"],
        "detach_image_ids": [first["id"]], "attach_image_ids": [replacement["id"]],
    }))
    revision, = response_data(client.get(history, headers=author))
    assert revision["changed_fields"] == ["note_media_ids"]
    detail = f"{history}/{revision['id']}"
    snapshot = response_data(client.get(detail, headers=author))["snapshot"]
    assert snapshot["note_media_ids"] == original_ids
    assert [photo["id"] for photo in snapshot["bound_media"]] == original_ids
    assert client.get(first["manage_display_path"], headers=author).status_code == 200
    assert client.get(first["display_path"], headers=reader).status_code == 404

    def restore(item, current):
        return response_data(client.post(f"{history}/{item['id']}/restore", headers=author, json={
            "expected_version": current["edit_version"],
        }))

    def gallery_ids():
        note = response_data(client.get(f"{POSTS}/notes/{draft['id']}", headers=reader))
        return [item["id"] for item in note["gallery_media"]]

    assert gallery_ids() == replacement_ids
    restored = restore(revision, updated)
    assert restored["warnings"] == [] and gallery_ids() == original_ids
    assert client.get(replacement["display_path"], headers=reader).status_code == 404
    backup, _ = response_data(client.get(history, headers=author))
    assert backup["reason"] == "restore"
    preview = response_data(client.get(f"{history}/{backup['id']}", headers=author))["snapshot"]
    assert preview["note_media_ids"] == replacement_ids
    redone = restore(backup, restored["post"])["post"]
    assert gallery_ids() == replacement_ids

    own_post = create_article(client, author, "private-reattachment", visibility="private", cover_media_id=first["id"])
    partial = restore(revision, redone)
    assert partial["warnings"] == ["部分历史配图已不可用，恢复时已跳过。"]
    assert gallery_ids() == [second["id"]]
    assert response_data(client.get(f"{POSTS}/me/{own_post['id']}", headers=author))["cover_media_id"] == first["id"]
    assert client.get(first["display_path"], headers=reader).status_code == 404

    with app.app_context():
        legacy = db.session.get(PostRevision, backup["id"])
        old_snapshot = dict(legacy.snapshot)
        old_snapshot.pop("note_media_ids")
        legacy.snapshot = {**old_snapshot, "title": "早期随记标题"}
        db.session.commit()
    restored_legacy = restore(backup, partial["post"])["post"]
    assert restored_legacy["title"] == "早期随记标题" and gallery_ids() == [second["id"]]


def test_revision_restore_obeys_continuation_visibility(client, author, reader):
    first = create_article(client, author, "history-series-one")
    second = create_article(client, author, "history-series-two")
    response_data(client.post(f"{POSTS}/{second['id']}/continuation-links", headers=author, json={
        "target_post_id": first["id"],
    }))
    private = response_data(client.post(f"{POSTS}/{second['id']}/continuation-chain/visibility", headers=author, json={
        "visibility": "private",
    }))
    history = f"{POSTS}/me/{second['id']}/revisions"
    previous, = response_data(client.get(history, headers=author))
    response = client.post(f"{history}/{previous['id']}/restore", headers=author, json={
        "expected_version": private["edit_version"],
    })
    assert response.status_code == 409 and response.json["error"]["code"] == "CONTINUATION_CHAIN_VISIBILITY"
    assert response_data(client.get(history, headers=author)) == [previous]
    for post in (first, second):
        saved = response_data(client.get(f"{POSTS}/me/{post['id']}", headers=author))
        assert saved["visibility"] == "private"
        assert article_detail(client, post["slug"], reader).status_code == 404


def test_post_and_upload_writes_require_the_author(client, author, reader):
    draft = create_article(client, author, "only-author", published=False)
    assert draft["visibility"] == "public"
    post_path = f"{POSTS}/{draft['id']}"
    for method, path in (
        ("POST", POSTS), ("POST", f"{POSTS}/preview"), ("PATCH", post_path),
        ("PATCH", f"{post_path}/autosave"), ("POST", f"{post_path}/publish"),
        ("POST", f"{post_path}/archive"), ("DELETE", post_path), ("POST", f"{UPLOADS}/images"),
        ("POST", f"{UPLOADS}/1/bind"), ("PATCH", f"{API}/users/me"),
    ):
        assert client.open(path, method=method, json={}).status_code == 401, (method, path)
        assert client.open(path, method=method, headers=reader, json={}).status_code == 403, (method, path)
    for path in (f"{POSTS}/me", f"{POSTS}/me/{draft['id']}", f"{API}/data/export"):
        assert client.get(path, headers=reader).status_code == 403

    saved = response_data(client.patch(
        f"{post_path}/autosave", headers=author, json={
            "body": "保存完毕。", "expected_version": draft["edit_version"],
        },
    ))
    assert saved["body"] == "保存完毕。"
    assert saved["edit_version"] > draft["edit_version"]
    response_data(client.post(f"{post_path}/publish", headers=author, json={}))


def test_studio_groups_only_author_articles_and_filters_before_pagination(client, author):
    draft = create_article(client, author, "studio-draft", published=False, visibility="private")
    public = create_article(client, author, "studio-public")
    private = create_article(client, author, "studio-private", visibility="private")
    archived = create_article(client, author, "studio-archived")
    response_data(client.post(f"{POSTS}/{archived['id']}/archive", headers=author))
    response_data(client.post(POSTS, headers=author, json={"post_type": "note", "body": "随记"}), 201)

    url = f"{POSTS}/me?post_type=article&page_size=1"
    assert client.get(f"{url}&group=draft").status_code == 401
    assert client.get(f"{url}&group=unknown", headers=author).status_code == 422
    for group, expected in (("draft", [draft]), ("published", [public]), ("private", [archived, private])):
        for index, article in enumerate(expected, start=1):
            response = client.get(f"{url}&group={group}&page={index}", headers=author)
            actual = response_data(response)
            assert [item["id"] for item in actual] == [article["id"]]
            pages = response.get_json()["meta"]["pagination"]
            assert (pages["total"], pages["has_next"]) == (len(expected), index < len(expected))


def test_studio_draft_creation_can_be_retried_without_restoring_deleted_article(client, author):
    key = str(uuid4())
    draft = response_data(client.post(POSTS, headers=author, json={
        "client_draft_key": key, "body": "本机稿",
    }), 201)
    path = f"{POSTS}/{draft['id']}"
    saved = response_data(client.patch(f"{path}/autosave", headers=author, json={
        "body": "另一窗口的后续内容", "expected_version": draft["edit_version"],
    }))
    replay = client.post(POSTS, headers=author, json={"client_draft_key": key, "body": "本机稿"})
    assert response_data(replay)["edit_version"] == saved["edit_version"]
    assert response_data(replay)["body"] == saved["body"]
    assert replay.get_json()["meta"]["replayed"] is True
    assert client.get(f"{POSTS}/me?group=draft", headers=author).get_json()["meta"]["pagination"]["total"] == 1

    response_data(client.delete(path, headers=author))
    assert client.post(POSTS, headers=author, json={"client_draft_key": key}).status_code == 404
    assert client.get(f"{POSTS}/me/{draft['id']}", headers=author).status_code == 404
    replacement = response_data(client.post(POSTS, headers=author, json={"client_draft_key": str(uuid4())}), 201)
    assert replacement["id"] != draft["id"]


def test_studio_publish_applies_settings_and_private_uploads_in_one_transaction(client, author, reader):
    create_article(client, author, "taken")
    draft = create_article(client, author, "studio-publish", published=False)
    photo, _ = upload_jpeg(client, author)
    second, _ = upload_jpeg(client, author)
    publish = f"{POSTS}/{draft['id']}/publish"
    detail = f"{POSTS}/me/{draft['id']}"
    body = f"稿件。\n\n[[ym-media:{photo['id']}]]"
    fields = {
        "expected_version": draft["edit_version"], "body": body, "title": "新的标题",
        "attach_image_ids": [photo["id"], second["id"]], "cover_media_id": photo["id"],
        "location": "私下记录的位置", "show_location": False,
    }

    assert client.get(photo["manage_display_path"]).status_code == 401
    preview = client.get(photo["manage_display_path"], headers=author)
    assert preview.mimetype == "image/webp"
    assert client.get(photo["display_path"], headers=reader).status_code == 404
    assert client.post(publish, headers=author, json={**fields, "slug": "taken"}).status_code == 409
    unchanged = response_data(client.get(detail, headers=author))
    assert (unchanged["body"], unchanged["edit_version"], unchanged["bound_media"]) == (draft["body"], draft["edit_version"], [])
    assert client.post(publish, headers=author, json={**fields, "expected_version": 9}).status_code == 409
    assert client.post(publish, headers=author, json={**fields, "attach_image_ids": [9999]}).status_code == 404

    saved = response_data(client.post(publish, headers=author, json={**fields, "slug": "published-together"}))
    assert saved["status"] == "published" and len(saved["bound_media"]) == 2
    public = response_data(article_detail(client, "published-together", reader))
    assert public["title"] == "新的标题" and "location" not in public
    assert [item["id"] for item in public["bound_media"]] == [photo["id"]]
    assert client.get(photo["display_path"], headers=reader).status_code == 200
    assert client.get(second["display_path"], headers=reader).status_code == 404
    assert client.post(publish, headers=author, json=fields).status_code == 409

    response_data(client.patch(f"{POSTS}/{draft['id']}", headers=author, json={
        "expected_version": saved["edit_version"], "visibility": "private",
    }))
    assert article_detail(client, "published-together", reader).status_code == 404
    assert client.get(photo["display_path"], headers=reader).status_code == 404


def test_public_photo_derivatives_strip_exif(client, author, reader):
    zero = TiffImagePlugin.IFDRational(0)
    exif = Image.Exif()
    exif[271] = "Demo camera"
    exif[274] = 6
    exif[34853] = {1: "N", 2: (zero, zero, zero), 3: "E", 4: (zero, zero, zero)}
    photo, _ = upload_jpeg(client, author, (1200, 800), exif=exif)
    create_article(client, author, "walk", cover_media_id=photo["id"])

    for path, size in [(photo["display_path"], (800, 1200)), (photo["thumbnail_path"], (427, 640))]:
        response = client.get(path, headers=reader)
        assert response.status_code == 200
        assert response.mimetype == "image/webp"
        with Image.open(BytesIO(response.data)) as public:
            assert public.size == size
            assert not public.getexif()
            assert not {"exif", "xmp", "icc_profile"} & public.info.keys()

    response = client.get(photo["original_download_path"], headers=author)
    with Image.open(BytesIO(response.data)) as original:
        assert original.getexif().get_ifd(34853)[1] == "N"


def test_original_photo_stays_on_author_interface(client, author, reader):
    photo, original = upload_jpeg(client, author)
    create_article(client, author, "public-original", cover_media_id=photo["id"])
    path = photo["original_download_path"]
    assert client.get(path).status_code == 401
    assert client.get(photo["manage_path"]).status_code == 401
    assert client.get(path, headers=reader).status_code == 403
    assert client.get(photo["manage_path"], headers=reader).status_code == 403
    assert client.get(f"{photo['display_path']}/original").status_code == 404
    assert client.get(f"{UPLOADS}/gallery/{photo['public_id']}").status_code == 401

    response = client.get(path, headers=author)
    assert response.status_code == 200
    assert response.mimetype == "image/jpeg"
    assert response.data == original
    detail = response_data(article_detail(client, "public-original", reader))
    assert "original_download_path" not in detail["bound_media"][0]
    assert "original_filename" not in detail["cover_media"]


def test_author_profile_does_not_return_reader_accounts(client, reader):
    assert client.get(f"{USERS}/author", headers=reader).status_code == 404


def test_about_profile_and_derived_avatar_follow_author_settings(client, author, reader):
    profile_path = f"{USERS}/author"
    edit_path = f"{USERS}/me"
    assert client.get(profile_path).status_code == 401
    assert response_data(client.get(profile_path, headers=reader)) == {
        "nickname": "作者", "bio": None, "avatar_media": None,
    }

    exif = Image.Exif()
    exif[271] = "Author camera"
    photo, original = upload_jpeg(client, author, exif=exif)
    settings = {
        "nickname": "映墨的作者", "bio": "读书，写程序。", "region": "作者资料里的地区",
        "avatar_media_id": photo["id"],
    }
    assert client.patch(edit_path, headers=reader, json=settings).status_code == 403
    assert client.get(photo["display_path"], headers=reader).status_code == 404
    response_data(client.patch(edit_path, headers=author, json=settings))

    data = response_data(client.get(profile_path, headers=reader))
    assert set(data) == {"nickname", "bio", "avatar_media"}
    assert data["nickname"] == settings["nickname"] and data["bio"] == settings["bio"]
    avatar = data["avatar_media"]
    assert avatar["public_id"] == photo["public_id"]
    assert "original_download_path" not in avatar and "original_filename" not in avatar

    for key in ("display_path", "thumbnail_path"):
        assert avatar[key] == photo[key]
        assert client.get(avatar[key]).status_code == 401
        response = client.get(avatar[key], headers=reader)
        assert response.status_code == 200 and response.mimetype == "image/webp"
        with Image.open(BytesIO(response.data)) as derivative:
            assert not derivative.getexif()

    assert client.get(photo["original_download_path"], headers=reader).status_code == 403
    assert client.get(photo["original_download_path"], headers=author).data == original
    assert response_data(client.get(ALBUM, headers=reader)) == []

    replacement, _ = upload_jpeg(client, author)
    response_data(client.patch(edit_path, headers=author, json={"avatar_media_id": replacement["id"]}))
    updated = response_data(client.get(profile_path, headers=reader))
    assert updated["avatar_media"]["public_id"] == replacement["public_id"]
    for key in ("display_path", "thumbnail_path"):
        assert client.get(photo[key], headers=reader).status_code == 404
        assert client.get(replacement[key], headers=reader).status_code == 200

    response_data(client.patch(edit_path, headers=author, json={"avatar_media_id": None}))
    assert response_data(client.get(profile_path, headers=reader))["avatar_media"] is None
    for key in ("display_path", "thumbnail_path"):
        assert client.get(replacement[key], headers=reader).status_code == 404


def test_author_login_refresh_and_logout(app, author):
    browser = app.test_client()
    session = response_data(login(browser))
    assert "refresh_token" not in session
    assert response_data(browser.get(f"{AUTH}/me", headers=bearer(session)))["username"] == "author"

    refresh_name = "yingmo_refresh_token"
    csrf_name = "csrf_refresh_token"
    refresh_cookie = browser.get_cookie(refresh_name, path=AUTH)
    csrf_cookie = browser.get_cookie(csrf_name)
    assert refresh_cookie.http_only and not csrf_cookie.http_only
    assert browser.post(f"{AUTH}/refresh").status_code == 401

    renewed = response_data(browser.post(f"{AUTH}/refresh", headers={"X-CSRF-TOKEN": csrf_cookie.value}))
    assert renewed["access_token"] != session["access_token"]
    assert browser.get_cookie(refresh_name, path=AUTH).value != refresh_cookie.value

    new_csrf = browser.get_cookie(csrf_name).value
    assert browser.post(f"{AUTH}/logout").status_code == 401
    response_data(browser.post(f"{AUTH}/logout", headers={"X-CSRF-TOKEN": new_csrf}))
    assert browser.get_cookie(refresh_name, path=AUTH) is None
    assert browser.get_cookie(csrf_name) is None
    assert browser.get(f"{AUTH}/me", headers=bearer(renewed)).status_code == 401


def test_cli_allows_one_author_and_reset_revokes_sessions(app, client, author):
    result = create_author(app, "second")
    assert result.exit_code == 1
    assert "作者账号已存在" in result.output

    browser = app.test_client()
    previous = response_data(login(browser))
    csrf = browser.get_cookie("csrf_refresh_token").value
    current = response_data(browser.post(f"{AUTH}/refresh", headers={"X-CSRF-TOKEN": csrf}))
    csrf = browser.get_cookie("csrf_refresh_token").value

    new_password = "new-local-password"
    result = app.test_cli_runner().invoke(
        args=["reset-password"], input=f"{new_password}\n{new_password}\n",
    )
    assert result.exit_code == 0, result.output
    for headers in (author, bearer(previous), bearer(current)):
        assert client.get(f"{AUTH}/me", headers=headers).status_code == 401
    assert browser.post(f"{AUTH}/refresh", headers={"X-CSRF-TOKEN": csrf}).status_code == 401
    assert login(client).status_code == 401
    assert login(client, new_password).status_code == 200


def test_backup_restore_rolls_back_database_and_media_after_a_write_fails(app, client, author, tmp_path, monkeypatch):
    photo, _ = upload_jpeg(client, author)
    runner = app.test_cli_runner()
    backup = str(tmp_path / "snapshot.zip")
    with app.app_context():
        db.session.execute(db.text("PRAGMA foreign_keys=ON"))
        user = db.session.scalar(db.select(User))
        media = db.session.get(Media, photo["id"])
        user.avatar_media_id = media.id
        db.session.commit()
        storage = get_storage()
        keys = sorted((media.storage_key, media.display_key, media.thumbnail_key))
        original = {key: storage.read(key) for key in keys}

    result = runner.invoke(args=["backup-create", "--output", backup])
    assert result.exit_code == 0, result.output
    with app.app_context():
        db.session.scalar(db.select(User)).nickname = "恢复前的昵称"
        db.session.commit()
        storage.put(keys[0], b"previous file")
        for key in keys[1:]:
            storage.delete(key)

    restore = ["backup-restore", "--input", backup, "--confirm", "RESTORE"]
    put = storage.put

    def fail_last_file(key, content):
        put(key, content)
        if key == keys[2]:
            raise OSError("simulated media write failure")

    with monkeypatch.context() as failure:
        failure.setattr(storage, "put", fail_last_file)
        result = runner.invoke(args=restore)
    assert result.exit_code == 1
    assert "simulated media write failure" in result.output
    with app.app_context():
        assert db.session.scalar(db.select(User.nickname)) == "恢复前的昵称"
        assert db.session.execute(db.text("PRAGMA foreign_keys")).scalar() == 1
        assert storage.read(keys[0]) == b"previous file"
        assert all(not storage.exists(key) for key in keys[1:])

    result = runner.invoke(args=restore)
    assert result.exit_code == 0, result.output
    with app.app_context():
        user = db.session.scalar(db.select(User))
        assert user.nickname == "作者"
        assert user.avatar_media_id == photo["id"]
        assert {key: storage.read(key) for key in keys} == original


def test_backup_verify_rejects_missing_media_even_with_matching_checksums(app, client, author, tmp_path):
    photo, _ = upload_jpeg(client, author)
    runner = app.test_cli_runner()
    complete = tmp_path / "complete.zip"
    incomplete = tmp_path / "incomplete.zip"
    result = runner.invoke(args=["backup-create", "--output", str(complete)])
    assert result.exit_code == 0, result.output
    with app.app_context():
        missing = f"storage/{db.session.get(Media, photo['id']).thumbnail_key}"
    with ZipFile(complete) as source, ZipFile(incomplete, "w") as target:
        checksums = json.loads(source.read("checksums.json"))
        del checksums[missing]
        for name in checksums:
            target.writestr(name, source.read(name))
        target.writestr("checksums.json", json.dumps(checksums))

    result = runner.invoke(args=["backup-verify", "--input", str(incomplete)])
    assert result.exit_code == 1
    assert f"backup is missing referenced media: {missing}" in result.output


def test_document_shells_and_sitemap_expose_only_the_homepage(app, client, author, tmp_path):
    dist = tmp_path / "dist"
    dist.mkdir()
    (dist / "index.html").write_text(
        '<html><head><title>映墨</title><script nonce="__YINGMO_THEME_NONCE__"></script>'
        '<script type="module" src="/assets/index.js"></script></head><body><div id="root"></div></body></html>',
        encoding="utf-8",
    )
    app.config["WEB_DIST_DIR"] = dist
    site = app.config["SITE_URL"]

    create_article(client, author, "public-in-sitemap")
    create_article(client, author, "draft-not-in-sitemap", published=False)
    create_article(client, author, "private-not-in-sitemap", visibility="private")
    response_data(client.patch(f"{USERS}/me", headers=author, json={"bio": "author-bio-in-profile-only"}))

    for path in ("/studio", "/studio/new", "/studio/42"):
        response = client.get(path)
        assert response.status_code == 200, path
        assert DocumentHead(response).title == "写作后台 · 映墨"

    for path in ("/login", "/register", "/verify-email", "/forgot-password", "/reset-password"):
        response = client.get(path)
        assert response.status_code == 200, path
        assert DocumentHead(response).values("robots") == ["noindex,nofollow"]

    for path in ("/articles", "/random-missing", "/studio/foo/bar"):
        response = client.get(path)
        assert response.status_code == 404, path
        head = DocumentHead(response)
        assert head.title == "页面不存在 · 映墨"
        assert head.values("robots") == ["noindex,nofollow"]
        assert head.scripts[1]["src"] == "/assets/index.js"

    for path in (f"{API}/nonexistent", "/assets/missing.js", "/rss.xml"):
        response = client.get(path)
        assert response.status_code == 404, path
        assert response.mimetype == "application/json", path

    robots = client.get("/robots.txt")
    assert robots.status_code == 200
    robots_text = robots.get_data(as_text=True)
    assert "Disallow: /studio" in robots_text
    assert "Disallow: /posts" in robots_text
    assert "Disallow: /album" in robots_text
    assert "Disallow: /archive" in robots_text
    assert "Disallow: /categories" in robots_text
    assert "Disallow: /tags" in robots_text
    assert "Disallow: /search" in robots_text
    assert "Disallow: /api/" in robots_text
    assert "/articles" not in robots_text

    for path, title in (
        ("/posts", "文章 · 映墨"),
        ("/archive", "归档 · 映墨"),
        ("/archive/?year=2026&month=1", "归档 · 映墨"),
        ("/about", "关于 · 映墨"),
        ("/categories", "分类 · 映墨"),
        ("/categories/example/", "分类 · 映墨"),
        ("/tags", "标签 · 映墨"),
        ("/tags/example?page=2", "标签 · 映墨"),
        ("/search/?q=lookup", "搜索 · 映墨"),
    ):
        response = client.get(path)
        assert response.status_code == 200, path
        head = DocumentHead(response)
        assert head.title == title
        assert head.values("robots") == ["noindex,nofollow"]
        assert head.values("og:type") == []
        assert head.scripts[1]["src"] == "/assets/index.js"
        assert response.headers["Cache-Control"] == "private, no-store"
        body = response.get_data(as_text=True)
        assert "public-in-sitemap" not in body
        assert "private-not-in-sitemap" not in body
        assert "author-bio-in-profile-only" not in body

    sitemap = client.get("/sitemap.xml")
    assert sitemap.status_code == 200
    assert sitemap.mimetype == "application/xml"
    xml = sitemap.get_data(as_text=True)
    assert f"<loc>{site}/</loc>" in xml
    assert xml.count("<loc>") == 1
    assert "/about" not in xml
    assert "draft-not-in-sitemap" not in xml
    assert "private-not-in-sitemap" not in xml


def test_calendar_follows_beijing_time():
    instant = datetime(2026, 11, 19, 16, 30, tzinfo=timezone.utc)
    assert community_today(instant) == date(2026, 11, 20)


def test_archive_uses_beijing_months_for_filtering_counts_and_pagination(app, client, author, reader):
    december = create_article(client, author, "year-end")["id"]
    january = create_article(client, author, "new-year")["id"]
    response_data(client.patch(f"{POSTS}/{january}", headers=author, json={"slug": "beijing-new-year"}))

    def publish_note(**fields):
        draft = response_data(client.post(POSTS, headers=author, json={
            "post_type": "note", "body": "**随记正文**", **fields,
        }), 201)
        return response_data(client.post(f"{POSTS}/{draft['id']}/publish", headers=author, json={}))["id"]

    dated = publish_note(occurred_at="2026-01-01T00:00:00+08:00")
    undated = publish_note()
    with app.app_context():
        for post_id, timestamp in {
            december: "2025-12-31T15:59:59.999999Z",
            january: "2025-12-31T16:00:00Z",
            dated: "2026-02-02T00:00:00Z",
            undated: "2026-01-31T16:00:00Z",
        }.items():
            db.session.get(Post, post_id).published_at = datetime.fromisoformat(timestamp)
        db.session.commit()

    archive = response_data(client.get(ARCHIVE, headers=reader))
    facets = [
        {"year": 2026, "month": 2, "count": 1},
        {"year": 2026, "month": 1, "count": 2},
        {"year": 2025, "month": 12, "count": 1},
    ]
    assert archive["month_facets"] == facets
    assert [(item["id"], item["year"], item["month"]) for item in archive["items"]] == [
        (undated, 2026, 2), (dated, 2026, 1), (january, 2026, 1), (december, 2025, 12),
    ]
    fallback, note, article, _ = archive["items"]
    assert fallback["semantic_time"] == fallback["published_at"] == "2026-01-31T16:00:00Z"
    assert note["post_type"] == "note" and note["url"] == f"/notes/{dated}"
    assert note["semantic_time"] == "2025-12-31T16:00:00Z"
    assert note["title"] is None and note["content_excerpt"] == "随记正文"
    assert article["post_type"] == "article" and article["url"] == "/posts/beijing-new-year"
    assert article["content_excerpt"] == "午后散步。"

    year = response_data(client.get(f"{ARCHIVE}/2026", headers=reader))
    assert [item["id"] for item in year["items"]] == [undated, dated, january]
    for page, post_id in ((1, dated), (2, january)):
        response = client.get(f"{ARCHIVE}/2026/01", headers=reader, query_string={"page": page, "page_size": 1})
        data = response_data(response)
        assert [item["id"] for item in data["items"]] == [post_id]
        assert data["month_facets"] == facets
        assert response.json["meta"]["pagination"]["total"] == 2
        assert response.json["meta"]["pagination"]["has_next"] == (page == 1)

    for suffix in ("/0", "/10000", "/2026/13", "?page=0", "?page_size=101"):
        assert client.get(f"{ARCHIVE}{suffix}", headers=reader).status_code == 422
    empty = response_data(client.get(f"{ARCHIVE}/2026/03", headers=reader))
    assert empty == {"items": [], "month_facets": facets}


def test_archive_requires_a_session_and_counts_only_reader_visible_posts(app, client, author, reader):
    visible = create_article(client, author, "visible-archive", location="作者知道的地点", mood="平静")
    excluded = [
        (create_article(client, author, f"excluded-{index}")["id"], changed)
        for index, changed in enumerate((
            {"visibility": "private"}, {"status": "draft"}, {"status": "archived"},
            {"moderation_status": "hidden"}, {"deleted_at": datetime(2025, 1, 1, tzinfo=timezone.utc)},
        ))
    ]
    with app.app_context():
        db.session.get(Post, visible["id"]).published_at = datetime(2026, 3, 1, tzinfo=timezone.utc)
        for post_id, changed in excluded:
            post = db.session.get(Post, post_id)
            post.published_at = datetime(2025, 1, 1, tzinfo=timezone.utc)
            for field, value in changed.items():
                setattr(post, field, value)
        db.session.commit()

    for path in (ARCHIVE, f"{ARCHIVE}/2026", f"{ARCHIVE}/2026/3"):
        assert client.get(path).status_code == 401
        for headers in (reader, author):
            response = client.get(path, headers=headers)
            data = response_data(response)
            item, = data["items"]
            assert item["id"] == visible["id"]
            assert "location" not in item and "mood" not in item
            assert "body" not in item and "cover_media" not in item
            assert data["month_facets"] == [{"year": 2026, "month": 3, "count": 1}]
            assert response.json["meta"]["pagination"]["total"] == 1

    edit = f"{POSTS}/{visible['id']}"
    response_data(client.patch(edit, headers=author, json={"show_location": True}))
    item, = response_data(client.get(ARCHIVE, headers=reader))["items"]
    assert item["location"] == "作者知道的地点" and item["mood"] == "平静"
    response_data(client.patch(edit, headers=author, json={"visibility": "private"}))
    assert response_data(client.get(ARCHIVE, headers=reader)) == {"items": [], "month_facets": []}


def test_reader_taxonomy_agrees_across_index_detail_and_pages(app, client, author, reader):
    category = response_data(client.post(CATEGORIES, headers=author, json={"name": "技术笔记", "slug": "options"}), 201)
    private_category = response_data(client.post(CATEGORIES, headers=author, json={
        "name": "作者的分类", "slug": "private-topic",
    }), 201)
    common = {"category_id": category["id"], "tag_names": ["Research Notes"]}
    first = create_article(client, author, "tagged-first", **common)
    second = create_article(client, author, "tagged-second", location="隐藏地点", **common)
    response_data(client.patch(f"{POSTS}/{second['id']}", headers=author, json={"slug": "tagged-current"}))
    draft_note = response_data(client.post(POSTS, headers=author, json={
        "post_type": "note", "body": "**随记正文**", "tag_names": ["Research Notes"],
    }), 201)
    note = response_data(client.post(f"{POSTS}/{draft_note['id']}/publish", headers=author, json={}))
    create_article(client, author, "tagged-draft", published=False, **common)
    create_article(client, author, "tagged-private", visibility="private",
                   category_id=private_category["id"], tag_names=["Research Notes", "Only Private"])
    archived = create_article(client, author, "tagged-archived", **common)
    response_data(client.post(f"{POSTS}/{archived['id']}/archive", headers=author))
    deleted = create_article(client, author, "tagged-deleted", **common)
    response_data(client.delete(f"{POSTS}/{deleted['id']}", headers=author))
    hidden = create_article(client, author, "tagged-hidden", **common)
    missing_slug = create_article(client, author, "tagged-missing-slug", **common)

    with app.app_context():
        timestamp = datetime(2026, 11, 24, 16, tzinfo=timezone.utc)
        for item in (first, second, note):
            db.session.get(Post, item["id"]).published_at = timestamp
        db.session.get(Post, hidden["id"]).moderation_status = "hidden"
        slug = db.session.scalar(db.select(ArticleSlug).where(ArticleSlug.current_post_id == missing_slug["id"]))
        slug.current_post_id = None
        db.session.commit()

    category_path = f"{CATEGORIES}/slug/options"
    tag_path = f"{TAGS}/research-notes"
    for path in (CATEGORIES, TAGS, category_path, tag_path):
        assert client.get(path).status_code == 401
    assert client.get(f"{CATEGORIES}/options", headers=reader).status_code == 403
    assert client.get(f"{CATEGORIES}/private-topic", headers=reader).status_code == 404
    assert client.get(f"{TAGS}/only-private", headers=reader).status_code == 404

    categories = response_data(client.get(CATEGORIES, headers=reader))
    assert [(item["slug"], item["visible_post_count"]) for item in categories] == [("options", 2)]
    tags = response_data(client.get(TAGS, headers=reader))
    assert [(item["slug"], item["visible_post_count"]) for item in tags] == [("research-notes", 3)]
    assert response_data(client.get(CATEGORIES, headers=author)) == categories
    assert response_data(client.get(TAGS, headers=author)) == tags

    pages = (
        (category_path, [second["id"], first["id"]]),
        (tag_path, [note["id"], second["id"], first["id"]]),
    )
    for path, ordered_ids in pages:
        for page, post_id in enumerate(ordered_ids, 1):
            response = client.get(path, headers=reader, query_string={"page": page, "page_size": 1})
            listing = response_data(response)
            item, = listing["posts"]
            assert item["id"] == post_id and "body" not in item and "location" not in item
            assert listing["visible_post_count"] == len(ordered_ids)
            pagination = response.json["meta"]["pagination"]
            assert pagination["total"] == len(ordered_ids) and pagination["has_next"] == (page < len(ordered_ids))
        assert response_data(client.get(f"{path}?page=100000000000000000000", headers=reader))["posts"] == []

    item, _ = response_data(client.get(category_path, headers=reader))["posts"]
    assert item["url"] == "/posts/tagged-current" and item["content_excerpt"] == "午后散步。"
    for post_type, expected in (("note", [note["id"]]), ("article", [second["id"], first["id"]])):
        response = client.get(tag_path, headers=reader, query_string={"post_type": post_type})
        listing = response_data(response)
        assert listing["visible_post_count"] == 3
        assert [item["id"] for item in listing["posts"]] == expected
        assert response.json["meta"]["pagination"]["total"] == len(expected)
    note_only, = response_data(client.get(f"{tag_path}?post_type=note", headers=reader))["posts"]
    assert note_only["url"] == f"/notes/{note['id']}" and note_only["content_excerpt"] == "随记正文"
    assert client.get(f"{tag_path}?post_type=wrong", headers=reader).status_code == 422
    assert client.get(f"{category_path}?page_size=101", headers=reader).status_code == 422

    response_data(client.patch(f"{POSTS}/{second['id']}", headers=author, json={"visibility": "private"}))
    assert response_data(client.get(category_path, headers=reader))["visible_post_count"] == 1
    assert response_data(client.get(tag_path, headers=reader))["visible_post_count"] == 2
    subjects = ((CATEGORIES, category["id"], category_path), (TAGS, tags[0]["id"], tag_path))
    for prefix, item_id, path in subjects:
        response_data(client.patch(f"{prefix}/{item_id}", headers=author, json={
            "is_active": False, "reason": "撤下主题",
        }))
        assert response_data(client.get(prefix, headers=reader)) == []
        assert client.get(path, headers=reader).status_code == 404


def test_author_saves_publishes_and_edits_taxonomy(app, client, author, reader):
    settings = {"name": "系统", "slug": "systems"}
    assert client.post(CATEGORIES, headers=reader, json=settings).status_code == 403
    assert client.post(CATEGORIES, headers=author, json=["invalid"]).status_code == 422
    category = response_data(client.post(CATEGORIES, headers=author, json=settings), 201)
    assert response_data(client.get(f"{CATEGORIES}/options", headers=author)) == [category]
    options = f"{TAGS}/options/search?q=reading"
    assert client.get(options, headers=reader).status_code == 403

    draft = create_article(client, author, "taxonomy-workflow", published=False)
    edit = f"{POSTS}/{draft['id']}"
    version = {"expected_version": draft["edit_version"]}
    for invalid_id in (True, [], 1 << 80):
        response = client.patch(f"{edit}/autosave", headers=author, json={**version, "category_id": invalid_id})
        assert response.status_code == 422
    failed = client.patch(f"{edit}/autosave", headers=author, json={**version, "tag_names": ["Rolled Back", " "]})
    assert failed.status_code == 422
    with app.app_context():
        assert db.session.scalar(db.select(Tag.id).where(Tag.slug == "rolled-back")) is None

    saved = response_data(client.patch(f"{edit}/autosave", headers=author, json={
        **version, "category_id": category["id"], "tag_names": ["  Reading   Notes ", "reading notes"],
    }))
    assert saved["category"]["id"] == category["id"]
    assert [tag["name"] for tag in saved["tags"]] == ["Reading Notes"]
    suggestion, = response_data(client.get(options, headers=author))
    assert suggestion["slug"] == "reading-notes" and suggestion["visible_post_count"] == 0
    assert response_data(client.get(CATEGORIES, headers=reader)) == []
    assert response_data(client.get(TAGS, headers=reader)) == []

    published = response_data(client.post(f"{edit}/publish", headers=author, json={
        "expected_version": saved["edit_version"], "category_id": category["id"],
        "tag_names": ["Reading Notes", "Published"],
    }))
    assert {tag["name"] for tag in published["tags"]} == {"Reading Notes", "Published"}
    assert response_data(client.get(f"{CATEGORIES}/systems", headers=reader))["visible_post_count"] == 1
    assert response_data(client.get(options, headers=author))[0]["visible_post_count"] == 1

    replacement = response_data(client.post(CATEGORIES, headers=author, json={"name": "工具", "slug": "tools"}), 201)
    edited = response_data(client.patch(edit, headers=author, json={
        "expected_version": published["edit_version"], "category_id": replacement["id"], "tag_names": ["Edited"],
    }))
    tag, = edited["tags"]
    assert edited["category"]["first_used_at"] and tag["first_used_at"]
    assert client.get(f"{CATEGORIES}/systems", headers=reader).status_code == 404
    assert client.get(f"{TAGS}/reading-notes", headers=reader).status_code == 404
    assert response_data(client.get(f"{TAGS}/edited", headers=reader))["visible_post_count"] == 1
    for prefix, item in ((CATEGORIES, replacement), (TAGS, tag)):
        assert client.patch(f"{prefix}/{item['id']}", headers=author, json={"slug": "new-slug"}).status_code == 422

    # 公开阅读接口返回已启用的分类与标签，并自动过滤停用项。
    public_article = response_data(client.get(f"{POSTS}/slug/taxonomy-workflow", headers=reader))
    assert public_article["category"] == {"id": replacement["id"], "name": "工具", "slug": "tools"}
    assert public_article["tags"] == [{"id": tag["id"], "name": "Edited", "slug": "edited"}]
    latest_items = response_data(client.get(f"{POSTS}/latest", headers=reader))
    assert latest_items[0]["category"] == {"id": replacement["id"], "name": "工具", "slug": "tools"}

    note_draft = response_data(client.post(POSTS, headers=author, json={
        "post_type": "note", "body": "带标签的公开随记", "tag_names": ["Edited", "Hidden Tag"],
    }), 201)
    published_note = response_data(client.post(f"{POSTS}/{note_draft['id']}/publish", headers=author, json={}))
    hidden_tag = next(item for item in published_note["tags"] if item["slug"] == "hidden-tag")
    response_data(client.patch(f"{TAGS}/{hidden_tag['id']}", headers=author, json={
        "is_active": False, "reason": "停用测试标签",
    }))
    public_note = response_data(client.get(f"{POSTS}/notes/{published_note['id']}", headers=reader))
    assert public_note["tags"] == [{"id": tag["id"], "name": "Edited", "slug": "edited"}]

    response_data(client.patch(f"{CATEGORIES}/{replacement['id']}", headers=author, json={
        "is_active": False, "reason": "停用测试分类",
    }))
    after_disable = response_data(client.get(f"{POSTS}/slug/taxonomy-workflow", headers=reader))
    assert after_disable["category"] is None
    assert after_disable["tags"] == [{"id": tag["id"], "name": "Edited", "slug": "edited"}]


def test_search_scope_facets_and_suggestions_follow_publication(app, client, author, reader):
    category = response_data(client.post(CATEGORIES, headers=author, json={
        "name": "图模型笔记", "slug": "graphs",
    }), 201)
    private_category = response_data(client.post(CATEGORIES, headers=author, json={
        "name": "私稿分类", "slug": "private-graphs",
    }), 201)
    topic = {"category_id": category["id"], "tag_names": ["Graph Notes"]}
    first = create_article(client, author, "graph-start", title="图模型入门", location="作者的测试地点",
                           category_id=category["id"], tag_names=["Graph Notes", "Inactive Topic"])
    response_data(client.patch(f"{POSTS}/{first['id']}", headers=author, json={"slug": "graph-start-current"}))
    inactive_tag = next(tag for tag in first["tags"] if tag["slug"] == "inactive-topic")
    response_data(client.patch(f"{TAGS}/{inactive_tag['id']}", headers=author, json={
        "is_active": False, "reason": "撤下标签",
    }))
    summary_match = create_article(client, author, "training", title="训练备忘", summary="图模型训练摘要", **topic)
    create_article(client, author, "unrelated", title="周末笔记", **topic)
    draft = create_article(client, author, "graph-draft", title="图模型草稿", published=False, **topic)
    create_article(client, author, "graph-private", title="图模型私稿", visibility="private",
                   category_id=private_category["id"], tag_names=["Graph Notes", "Private Topic"])
    archived = create_article(client, author, "graph-archived", title="图模型已归档", **topic)
    response_data(client.post(f"{POSTS}/{archived['id']}/archive", headers=author))
    missing_slug = create_article(client, author, "graph-missing-slug", title="图模型失去网址", **topic)
    note_draft = response_data(client.post(POSTS, headers=author, json={
        "post_type": "note", "body": "**图模型图例**", "occurred_at": "2026-10-05T18:00:00+08:00",
        "tag_names": ["Graph Notes"],
    }), 201)
    note = response_data(client.post(f"{POSTS}/{note_draft['id']}/publish", headers=author, json={}))

    with app.app_context():
        time = datetime(2026, 10, 6, 1, tzinfo=timezone.utc)
        for post in (first, summary_match):
            db.session.get(Post, post["id"]).published_at = time
        db.session.get(Post, note["id"]).published_at = time.replace(day=7)
        slug = db.session.scalar(db.select(ArticleSlug).where(ArticleSlug.current_post_id == missing_slug["id"]))
        slug.current_post_id = None
        db.session.commit()

    query = {"q": "图模型"}
    suggestions_path = f"{SEARCH}/suggestions"
    for path in (SEARCH, suggestions_path):
        assert client.get(path, query_string=query).status_code == 401

    expected = [summary_match["id"], first["id"], note["id"]]
    for page, post_id in enumerate(expected, 1):
        response = client.get(SEARCH, headers=reader, query_string={**query, "page_size": 1, "page": page})
        data = response_data(response)
        assert [post["id"] for post in data["posts"]] == [post_id]
        assert [(item["slug"], item["count"]) for item in data["category_facets"]] == [("graphs", 2)]
        assert [(item["slug"], item["count"]) for item in data["tag_facets"]] == [("graph-notes", 3)]
        pagination = response.json["meta"]["pagination"]
        assert pagination["total"] == 3 and pagination["has_next"] == (page < 3)

    full = response_data(client.get(SEARCH, headers=reader, query_string=query))
    assert response_data(client.get(SEARCH, headers=author, query_string=query)) == full
    summary_result, first_result, note_result = full["posts"]
    assert summary_result["content_excerpt"] == "图模型训练摘要"
    assert first_result["url"] == "/posts/graph-start-current"
    assert "location" not in first_result and "body" not in first_result and "author" not in first_result
    assert note_result["url"] == f"/notes/{note['id']}" and note_result["content_excerpt"] == "图模型图例"
    assert response_data(client.get(suggestions_path, headers=reader, query_string=query))["post_titles"] == ["图模型入门"]
    assert response_data(client.get(suggestions_path, headers=author, query_string=query))["post_titles"] == ["图模型入门"]
    hidden_place = client.get(SEARCH, headers=reader, query_string={"q": "作者的测试地点"})
    assert response_data(hidden_place) == {"posts": [], "category_facets": [], "tag_facets": []}

    response_data(client.post(f"{POSTS}/{draft['id']}/publish", headers=author, json={}))
    response = client.get(SEARCH, headers=reader, query_string=query)
    published = response_data(response)
    assert response.json["meta"]["pagination"]["total"] == 4
    assert draft["id"] in {post["id"] for post in published["posts"]}
    assert published["category_facets"][0]["count"] == 3 and published["tag_facets"][0]["count"] == 4
    titles = response_data(client.get(suggestions_path, headers=reader, query_string=query))["post_titles"]
    assert set(titles) == {"图模型入门", "图模型草稿"}

    response_data(client.patch(f"{POSTS}/{first['id']}", headers=author, json={"visibility": "private"}))
    response_data(client.delete(f"{POSTS}/{draft['id']}", headers=author))
    response = client.get(SEARCH, headers=reader, query_string=query)
    remaining = response_data(response)
    assert response.json["meta"]["pagination"]["total"] == 2
    assert [post["id"] for post in remaining["posts"]] == [summary_match["id"], note["id"]]
    assert remaining["category_facets"][0]["count"] == 1 and remaining["tag_facets"][0]["count"] == 2
    assert response_data(client.get(suggestions_path, headers=reader, query_string=query))["post_titles"] == []


def test_search_matches_literal_terms_and_bounds_pagination(client, author, reader):
    literal_posts = {
        create_article(client, author, slug, title="Cache_100%")["id"]
        for slug in ("literal-one", "literal-two")
    }
    create_article(client, author, "similar-title", title="cacheX100 percent")
    for q in (" cache_100% ", "_", "%"):
        response = client.get(SEARCH, headers=reader, query_string={"q": q})
        data = response_data(response)
        assert {post["id"] for post in data["posts"]} == literal_posts
        assert response.json["meta"]["pagination"]["total"] == 2
        suggestions = response_data(client.get(f"{SEARCH}/suggestions", headers=reader, query_string={"q": q}))
        assert suggestions == {"post_titles": ["Cache_100%"]}

    response = client.get(SEARCH, headers=reader, query_string={"q": "cache", "page": 10**20})
    assert response_data(response)["posts"] == []
    assert response.json["meta"]["pagination"]["total"] == 3
    missing = client.get(SEARCH, headers=reader, query_string={"q": "irrelevant word"})
    assert response_data(missing) == {"posts": [], "category_facets": [], "tag_facets": []}
    assert missing.json["meta"]["pagination"]["total"] == 0
    for path in (SEARCH, f"{SEARCH}/suggestions"):
        for q in ("", "   ", "x" * 101):
            assert client.get(path, headers=reader, query_string={"q": q}).status_code == 422
    assert client.get(SEARCH, headers=reader, query_string={"q": "cache", "page_size": 51}).status_code == 422


def test_post_continuations_lifecycle_and_reader_privacy(client, author, reader):
    # 游客无权调用接续管理接口
    assert client.post(f"{POSTS}/1/continuations", json={}).status_code == 401
    assert client.get(f"{POSTS}/1/continuation-candidates").status_code == 401
    assert client.post(f"{POSTS}/1/continuation-links", json={"target_post_id": 2}).status_code == 401
    assert client.delete(f"{POSTS}/1/continuation-link").status_code == 401
    assert client.post(f"{POSTS}/1/continuation-chain/visibility", json={"visibility": "public"}).status_code == 401

    private_first = create_article(client, author, "nlp-private-1", title="私有前缀笔记", visibility="private")
    first = create_article(client, author, "nlp-part-1", title="自然语言处理", visibility="public")
    second = create_article(client, author, "nlp-part-2", title="注意力机制学习笔记", visibility="public")
    unrelated = create_article(client, author, "nlp-part-3", title="多头注意力", visibility="public")

    # 1. 「接着写」新建续写草稿并幂等返回
    draft1 = response_data(client.post(f"{POSTS}/{first['id']}/continuations", json={}, headers=author), 201)
    assert draft1["status"] == "draft"
    assert draft1["visibility"] == "public"
    assert draft1["continuation"]["is_continuation"] is True
    assert draft1["continuation"]["source"]["id"] == first["id"]
    replayed = response_data(client.post(f"{POSTS}/{first['id']}/continuations", json={}, headers=author), 200)
    assert replayed["id"] == draft1["id"]

    # 读者查阅第一篇时，详情不会带上续写草稿
    first_public = response_data(article_detail(client, "nlp-part-1", reader))
    assert first_public["continuation"]["later"] == []
    assert first_public["continuation"]["can_continue"] is False

    # 删除续写草稿释放关系
    response_data(client.delete(f"{POSTS}/{draft1['id']}", headers=author))

    # 2. 事后接上已有文章：早发的为来源，防重复接续、防成环
    linked = response_data(client.post(
        f"{POSTS}/{second['id']}/continuation-links",
        headers=author,
        json={"target_post_id": first["id"]},
    ))
    assert linked["continuation"]["source"]["id"] == first["id"]
    assert linked["edit_version"] >= second["edit_version"]

    same_chain = client.post(
        f"{POSTS}/{first['id']}/continuation-links",
        headers=author,
        json={"target_post_id": second["id"]},
    )
    assert same_chain.status_code == 409
    assert same_chain.get_json()["error"]["code"] == "CONTINUATION_ALREADY_CHAINED"

    # 从 second 的视角查询 earlier 候选，只返回比 second 早的（含 private_first），不含已在同串的 first 或较晚的 unrelated
    earlier = response_data(client.get(
        f"{POSTS}/{second['id']}/continuation-candidates?direction=earlier",
        headers=author,
    ))
    assert [item["id"] for item in earlier] == [private_first["id"]]

    # 为 third(unrelated) 接上 second -> 形成 first -> second -> unrelated
    response_data(client.post(
        f"{POSTS}/{unrelated['id']}/continuation-links",
        headers=author,
        json={"target_post_id": second["id"]},
    ))
    dup_source = client.post(
        f"{POSTS}/{unrelated['id']}/continuation-links",
        headers=author,
        json={"target_post_id": private_first["id"]},
    )
    assert dup_source.status_code == 409
    assert dup_source.get_json()["error"]["code"] == "CONTINUATION_SOURCE_TAKEN"

    # 3. 公开读 /posts/latest 与详情页正确展示上下游串联
    latest = response_data(client.get(LATEST, headers=reader))
    latest_map = {item["slug"]: item for item in latest}
    assert latest_map["nlp-part-2"]["continues"]["state"] == "available"
    assert latest_map["nlp-part-2"]["continues"]["slug"] == "nlp-part-1"
    assert latest_map["nlp-part-1"]["continues"] is None

    first_detail = response_data(article_detail(client, "nlp-part-1", reader))
    assert [item["slug"] for item in first_detail["continuation"]["later"]] == ["nlp-part-2", "nlp-part-3"]
    last_detail = response_data(article_detail(client, "nlp-part-3", reader))
    assert last_detail["continuation"]["source"]["slug"] == "nlp-part-2"

    # 4. 整串可见性管控与公开放大确认（两篇已发布之间）
    blocked_patch = client.patch(
        f"{POSTS}/{second['id']}",
        headers=author,
        json={"expected_version": linked["edit_version"], "visibility": "private"},
    )
    assert blocked_patch.status_code == 409
    assert blocked_patch.get_json()["error"]["code"] == "CONTINUATION_CHAIN_VISIBILITY"

    # 整串改为仅自己后，读者看不到任何一篇。恢复接续时仍需确认扩大可见范围。
    private_chain = response_data(client.post(
        f"{POSTS}/{second['id']}/continuation-chain/visibility",
        headers=author,
        json={"visibility": "private"},
    ))
    assert private_chain["visibility"] == "private"
    assert article_detail(client, "nlp-part-1", reader).status_code == 404
    assert article_detail(client, "nlp-part-2", reader).status_code == 404
    assert article_detail(client, "nlp-part-3", reader).status_code == 404

    unlinked = response_data(client.delete(f"{POSTS}/{unrelated['id']}/continuation-link", headers=author))
    response_data(client.patch(
        f"{POSTS}/{unrelated['id']}",
        headers=author,
        json={"expected_version": unlinked["edit_version"], "visibility": "public"},
    ))
    need_confirm = client.post(
        f"{POSTS}/{unrelated['id']}/continuation-links",
        headers=author,
        json={"target_post_id": second["id"]},
    )
    assert need_confirm.status_code == 409
    assert need_confirm.get_json()["error"]["code"] == "CONTINUATION_WIDEN_CONFIRM"
    assert {item["id"] for item in need_confirm.get_json()["error"]["details"]["posts"]} == {first["id"], second["id"]}

    confirmed = response_data(client.post(
        f"{POSTS}/{unrelated['id']}/continuation-links",
        headers=author,
        json={"target_post_id": second["id"], "confirm_widen_chain": True},
    ))
    assert confirmed["continuation"]["source"]["id"] == second["id"]
    assert article_detail(client, "nlp-part-1", reader).status_code == 200
    assert article_detail(client, "nlp-part-2", reader).status_code == 200

    # 5. 草稿接续私密文章并在发布时触发确认放大
    draft2 = create_article(
        client, author, "nlp-draft-2", published=False,
        title="未发草稿", body="接续私密前缀。", visibility="public",
    )
    assert response_data(client.get(
        f"{POSTS}/{draft2['id']}/continuation-candidates?direction=later", headers=author
    )) == []
    linked_draft = response_data(client.post(
        f"{POSTS}/{draft2['id']}/continuation-links",
        headers=author,
        json={"target_post_id": private_first["id"]},
    ))
    # 接上私密串后，草稿暂不提前暴露来源
    assert linked_draft["visibility"] == "private"
    assert article_detail(client, "nlp-private-1", reader).status_code == 404

    publish_need_confirm = client.post(
        f"{POSTS}/{draft2['id']}/publish",
        headers=author,
        json={"visibility": "public", "slug": "nlp-draft-2"},
    )
    assert publish_need_confirm.status_code == 409
    assert publish_need_confirm.get_json()["error"]["code"] == "CONTINUATION_WIDEN_CONFIRM"
    published_draft = response_data(client.post(
        f"{POSTS}/{draft2['id']}/publish",
        headers=author,
        json={"visibility": "public", "slug": "nlp-draft-2", "confirm_widen_chain": True},
    ))
    assert published_draft["visibility"] == "public"
    assert article_detail(client, "nlp-private-1", reader).status_code == 200

    # 软删来源后，读者只看到来源已不可用。
    response_data(client.delete(f"{POSTS}/{private_first['id']}", headers=author))
    after_delete = response_data(article_detail(client, "nlp-draft-2", reader))
    assert after_delete["continuation"]["source"] == {"state": "unavailable"}
