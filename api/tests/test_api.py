from datetime import date, datetime, timezone
from html.parser import HTMLParser
from io import BytesIO
from uuid import uuid4

import pytest
from PIL import Image, TiffImagePlugin

from app.common.time import community_today
from app.extensions import db
from app.models import Media, Post, User
from app.storage import get_storage


API = "/api/v1"
AUTH = f"{API}/auth"
POSTS = f"{API}/posts"
UPLOADS = f"{API}/uploads"
LATEST = f"{POSTS}/latest"
ALBUM = f"{UPLOADS}/album"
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

    for path in ("/studio", "/studio/new", "/studio/42"):
        response = client.get(path)
        assert response.status_code == 200, path
        assert DocumentHead(response).title == "写作后台 · 映墨"

    for path in ("/login", "/register", "/verify-email", "/forgot-password", "/reset-password"):
        response = client.get(path)
        assert response.status_code == 200, path
        assert DocumentHead(response).values("robots") == ["noindex,nofollow"]

    for path in ("/about", "/articles", "/random-missing", "/studio/foo/bar"):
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
    assert "Disallow: /api/" in robots_text
    assert "/articles" not in robots_text

    posts_page = client.get("/posts")
    assert posts_page.status_code == 200
    posts_head = DocumentHead(posts_page)
    assert posts_head.title == "文章 · 映墨"
    assert posts_head.values("robots") == ["noindex,nofollow"]
    assert posts_head.values("og:type") == []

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
