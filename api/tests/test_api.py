from datetime import date, datetime, timezone
from html.parser import HTMLParser
from io import BytesIO
from urllib.parse import urlsplit
from uuid import uuid4

import pytest
from flask_jwt_extended import create_access_token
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


def article_detail(client, slug):
    return client.get(f"{POSTS}/slug/{slug}")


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


def test_guest_visibility_agrees_across_list_detail_album_and_images(client, author):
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
        assert article_detail(client, slug).status_code == expected_status, slug
        for path in (photo["display_path"], photo["thumbnail_path"]):
            assert client.get(path).status_code == expected_status, (slug, path)
            if transition != "delete":
                assert client.get(path, headers=author).status_code == 200
        known_posts[slug] = post["id"]

    latest = response_data(client.get(LATEST))
    assert [article["slug"] for article in latest] == ["public"]
    assert latest[0]["cover_media"]["id"]
    assert "bound_media" not in latest[0]
    photo, = response_data(client.get(ALBUM))
    assert photo["post"]["slug"] == "public"
    assert photo["post"]["url"] == "/posts/public"
    assert photo["post"]["title"] == "public"
    detail = response_data(article_detail(client, "public"))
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
    assert article_detail(client, "public").status_code == 404
    assert client.get(photo["display_path"]).status_code == 404
    assert response_data(client.get(LATEST)) == []
    assert response_data(client.get(ALBUM)) == []


def bind_to_post(client, author, photo, post):
    response_data(client.post(
        f"{UPLOADS}/{photo['id']}/bind", headers=author, json={"bound_type": "post", "bound_id": post["id"]},
    ))


def test_article_neighbors_only_link_to_public_published_articles(app, client, author):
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

    detail = response_data(article_detail(client, "middle"))
    assert detail["previous"] == {"title": "before", "slug": "before", "url": "/posts/before"}
    assert detail["next"] == {"title": "after", "slug": "after", "url": "/posts/after"}
    assert response_data(article_detail(client, "before"))["previous"] is None
    assert response_data(article_detail(client, "after"))["next"]["slug"] == "newest"
    assert response_data(article_detail(client, "newest"))["next"] is None


def test_public_photos_are_the_cover_and_what_the_body_shows(client, author):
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
        detail = {photo["id"] for photo in response_data(article_detail(client, "photos"))["bound_media"]}
        assert {photo["id"] for photo in response_data(client.get(ALBUM))} == detail
        for photo in (cover, shown, unused, in_code):
            expected = 200 if photo["id"] in detail else 404
            assert client.get(photo["display_path"]).status_code == expected
            assert client.get(photo["thumbnail_path"]).status_code == expected
            assert client.get(photo["display_path"], headers=author).status_code == 200
        return detail

    # 绑在文章上、只出现在代码里的图都不公开
    assert public_ids() == {cover["id"], shown["id"]}

    # 作者从正文删掉这张图，即使没有解绑，游客也看不到了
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


def test_author_can_mark_a_public_cover_as_an_illustration(client, author):
    cover, _ = upload_jpeg(client, author)
    create_article(client, author, "ink-cover", cover_media_id=cover["id"])
    path = f"{UPLOADS}/manage/media/{cover['id']}"

    assert cover["is_illustration"] is False
    assert client.patch(path, json={"is_illustration": True}).status_code == 401
    assert client.patch(path, headers=author, json={"is_illustration": "true"}).status_code == 422

    for mark in (True, False):
        updated = response_data(client.patch(path, headers=author, json={"is_illustration": mark}))
        assert updated["is_illustration"] is mark
        detail = response_data(article_detail(client, "ink-cover"))
        latest, = response_data(client.get(LATEST))
        assert detail["cover_media"]["is_illustration"] is mark
        assert latest["cover_media"]["is_illustration"] is mark
        photos = response_data(client.get(ALBUM))
        assert [photo["id"] for photo in photos] == ([] if mark else [cover["id"]])


def test_excerpt_is_the_prose_a_reader_sees(client, author):
    photo, _ = upload_jpeg(client, author)
    body = (
        "## 三段路\n\n回家把步数 $s_i$ 抄进表格。[^1]\n\n```python\nprint(1)\n```\n\n"
        f"[[ym-media:{photo['id']}]]\n\n$$\n\\bar{{s}}\n$$\n\n| 段 | 步数 |\n|---|---|\n| 一 | 1850 |\n\n"
        "- 列表 **加粗**\n\n[^1]: 注脚"
    )
    create_article(client, author, "prose", body=body, cover_media_id=photo["id"])
    create_article(client, author, "summary", body=body, summary="  作者写的摘要。 ")
    excerpts = {article["slug"]: article["content_excerpt"] for article in response_data(client.get(LATEST))}
    assert excerpts == {"prose": "回家把步数 s_i 抄进表格。\n列表 加粗", "summary": "作者写的摘要。"}
    assert response_data(article_detail(client, "prose"))["content_excerpt"] == excerpts["prose"]


def test_share_html_uses_public_metadata_and_keeps_the_vite_build(app, client, author, tmp_path):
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
    assert head.title == f"{title} · 映墨"
    assert head.values("og:title") == [title]
    assert head.values("description") == head.values("og:description") == [description]
    assert head.values("og:type") == ["article"]
    assert head.values("og:url") == [f"{site}/posts/share-html"]
    assert head.values("og:image") == home_head.values("og:image")
    assert b'<img src="x">' not in response.data
    nonce = head.scripts[0]["nonce"]
    assert nonce != "__YINGMO_THEME_NONCE__"
    assert f"'nonce-{nonce}'" in response.headers["Content-Security-Policy"]
    assert head.scripts[1]["src"] == "/assets/index-qa.js"
    asset = client.get("/assets/index-qa.js")
    assert asset.data == b"export {}"
    assert asset.cache_control.public and asset.cache_control.immutable
    assert client.get("/mark.svg").status_code == 200


def test_share_images_use_the_public_display_and_crop_the_center(app, client, author):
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

    normal = client.get("/posts/share-images")
    wechat = client.get("/posts/share-images", headers={"User-Agent": "Mozilla/5.0 MicroMessenger/8.0"})
    normal_head, wechat_head = DocumentHead(normal), DocumentHead(wechat)
    assert "User-Agent" in normal.vary and "User-Agent" in wechat.vary
    assert normal_head.values("og:description") == ["从河边走过。 在桥上停一会。"]
    assert normal_head.values("og:image:width") == ["1200", "600"]
    assert normal_head.values("og:image:height") == ["675", "600"]
    assert normal_head.values("og:image:type") == ["image/jpeg", "image/jpeg"]
    urls = normal_head.values("og:image")
    assert wechat_head.values("og:image") == urls[::-1]
    for url, size in zip(urls, ((1200, 675), (600, 600)), strict=True):
        response = client.get(urlsplit(url).path)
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


def test_wide_share_image_fills_the_corners_of_a_portrait_cover(client, author):
    cover, _ = upload_jpeg(client, author, size=(480, 640))
    create_article(client, author, "share-portrait", cover_media_id=cover["id"])
    response = client.get(f"{API}/share/covers/{cover['public_id']}/wide.jpg")
    assert response.status_code == 200
    with Image.open(BytesIO(response.data)) as preview:
        assert preview.size == (1200, 675)
        for point in ((0, 0), (1199, 0), (0, 674), (1199, 674)):
            assert preview.getpixel(point) == pytest.approx((70, 130, 180), abs=5)


def test_album_share_uses_the_latest_album_photo_and_rechecks_visibility(app, client, author):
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
        response = client.get(ALBUM, query_string={"page_size": 1})
        return response_data(response), response.json["meta"]["next_cursor"]

    photos, cursor = photos_on_page()
    assert [photo["id"] for photo in photos] == [body_photo["id"]]
    assert photos[0]["post"]["url"] == "/posts/album-body"
    assert cursor
    assert [photo["id"] for photo in response_data(client.get(ALBUM, query_string={"cursor": cursor}))] == [cover["id"]]

    response = client.get("/album/?from=chat", headers={"Host": "untrusted.test"})
    head = DocumentHead(response)
    canonical = f"{app.config['SITE_URL']}/album"
    assert response.status_code == 200 and "User-Agent" in response.vary
    assert head.title == "相册 · 映墨" and head.values("og:title") == ["相册"]
    assert head.links["canonical"] == canonical and head.values("og:url") == [canonical]
    assert head.values("description") == head.values("og:description")
    paths = [f"{API}/share/album/{body_photo['public_id']}/{variant}.jpg" for variant in ("wide", "square")]
    urls = [f"{app.config['SITE_URL']}{path}" for path in paths]
    assert head.values("og:image") == urls
    wechat = DocumentHead(client.get("/album", headers={"User-Agent": "MicroMessenger"}))
    assert wechat.values("og:image") == urls[::-1]
    for path, size in zip(paths, ((1200, 675), (600, 600)), strict=True):
        image = client.get(path)
        assert image.status_code == 200 and image.mimetype == "image/jpeg"
        with Image.open(BytesIO(image.data)) as preview:
            assert preview.size == size and not preview.getexif()
    assert client.get(f"{API}/share/album/{private['public_id']}/wide.jpg", headers=author).status_code == 404

    response_data(client.patch(f"{UPLOADS}/manage/media/{body_photo['id']}", headers=author,
                               json={"is_illustration": True}))
    assert [photo["id"] for photo in photos_on_page()[0]] == [cover["id"]]
    assert client.get(paths[0]).status_code == 404
    assert client.get(body_photo["display_path"]).status_code == 200
    album_head = DocumentHead(client.get("/album"))
    assert album_head.values("og:image")[0].endswith(f"/album/{cover['public_id']}/wide.jpg")
    response_data(client.patch(f"{POSTS}/{first['id']}", headers=author, json={"visibility": "private"}))
    assert photos_on_page() == ([], None)
    assert client.get(urlsplit(album_head.values("og:image")[0]).path).status_code == 404
    assert DocumentHead(client.get("/album")).values("og:image") == DocumentHead(client.get("/")).values("og:image")


def test_share_previews_recheck_visibility_and_current_cover(client, author):
    for slug, fields in (("share-draft", {"published": False}), ("share-private", {"visibility": "private"})):
        cover, _ = upload_jpeg(client, author)
        create_article(client, author, slug, title="作者留存的标题", cover_media_id=cover["id"], **fields)
        response = client.get(f"/posts/{slug}", headers=author)
        assert response.status_code == 404
        assert DocumentHead(response).values("og:title") == []
        assert "作者留存的标题" not in response.get_data(as_text=True)
        assert client.get(f"{API}/share/covers/{cover['public_id']}/square.jpg", headers=author).status_code == 404

    cover, _ = upload_jpeg(client, author)
    article = create_article(client, author, "share-old", cover_media_id=cover["id"],
                             body=f"正文里也有这张。\n\n[[ym-media:{cover['id']}]]")
    edit = f"{POSTS}/{article['id']}"
    response_data(client.patch(edit, headers=author, json={"slug": "share-current"}))
    old = client.get("/posts/share-old?from=wx&track=2")
    assert old.status_code == 301
    assert old.headers["Location"] == "/posts/share-current?from=wx&track=2"
    assert article_detail(client, "share-old").status_code == 301
    share_image = f"{API}/share/covers/{cover['public_id']}/wide.jpg"
    assert client.get(share_image).status_code == 200

    response_data(client.patch(edit, headers=author, json={"visibility": "private"}))
    assert client.get("/posts/share-current").status_code == 404
    assert client.get("/posts/share-old").status_code == 404
    assert client.get(share_image).status_code == 404

    response_data(client.patch(edit, headers=author, json={"visibility": "public"}))
    assert client.get(share_image).status_code == 200
    response_data(client.patch(edit, headers=author, json={"cover_media_id": None}))
    assert client.get(share_image).status_code == 404
    assert client.get(cover["display_path"]).status_code == 200


def test_cursor_pagination_breaks_timestamp_ties_and_rejects_foreign_cursors(app, client, author):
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
        first = client.get(endpoint, query_string={"page_size": 2})
        assert [item["id"] for item in response_data(first)] == ids[:0:-1]
        cursor = first.json["meta"]["next_cursor"]
        assert cursor
        second = client.get(endpoint, query_string={"page_size": 2, "cursor": cursor})
        assert [item["id"] for item in response_data(second)] == ids[:1]
        assert second.json["meta"]["next_cursor"] is None
        assert client.get(endpoint, query_string={"cursor": "invalid"}).status_code == 422
        assert client.get(other, query_string={"cursor": cursor}).status_code == 422


def test_location_and_mood_are_opt_in_and_restore_with_revision(client, author):
    photo, _ = upload_jpeg(client, author)
    fields = {"location": "作者家附近", "mood": "平静"}
    post = create_article(client, author, "private-location", cover_media_id=photo["id"], **fields)
    assert post["show_location"] is False
    assert {key: post[key] for key in fields} == fields
    edit_url = f"{POSTS}/{post['id']}"

    def public_metadata():
        article, = response_data(client.get(LATEST))
        album_photo, = response_data(client.get(ALBUM))
        return article, response_data(article_detail(client, "private-location")), album_photo["post"]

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


def test_post_and_upload_writes_require_the_author(app, client, author):
    with app.app_context():
        reader = User(
            username="reader", username_normalized="reader", nickname="访客",
            email="reader@example.test", email_normalized="reader@example.test",
        )
        reader.set_password(PASSWORD)
        db.session.add(reader)
        db.session.commit()
        legacy_session = {"access_token": create_access_token(identity=str(reader.id))}
    assert client.post(
        f"{AUTH}/login", json={"identifier": "reader", "password": PASSWORD},
    ).status_code == 401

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
        assert client.open(path, method=method, headers=bearer(legacy_session), json={}).status_code == 403, (method, path)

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


def test_studio_publish_applies_settings_and_private_uploads_in_one_transaction(client, author):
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
    assert client.get(photo["display_path"]).status_code == 404
    assert client.post(publish, headers=author, json={**fields, "slug": "taken"}).status_code == 409
    unchanged = response_data(client.get(detail, headers=author))
    assert (unchanged["body"], unchanged["edit_version"], unchanged["bound_media"]) == (draft["body"], draft["edit_version"], [])
    assert client.post(publish, headers=author, json={**fields, "expected_version": 9}).status_code == 409
    assert client.post(publish, headers=author, json={**fields, "attach_image_ids": [9999]}).status_code == 404

    saved = response_data(client.post(publish, headers=author, json={**fields, "slug": "published-together"}))
    assert saved["status"] == "published" and len(saved["bound_media"]) == 2
    public = response_data(article_detail(client, "published-together"))
    assert public["title"] == "新的标题" and "location" not in public
    assert [item["id"] for item in public["bound_media"]] == [photo["id"]]
    assert client.get(photo["display_path"]).status_code == 200
    assert client.get(second["display_path"]).status_code == 404
    assert client.post(publish, headers=author, json=fields).status_code == 409

    response_data(client.patch(f"{POSTS}/{draft['id']}", headers=author, json={
        "expected_version": saved["edit_version"], "visibility": "private",
    }))
    assert article_detail(client, "published-together").status_code == 404
    assert client.get(photo["display_path"]).status_code == 404


def test_public_photo_derivatives_strip_exif(client, author):
    zero = TiffImagePlugin.IFDRational(0)
    exif = Image.Exif()
    exif[271] = "Demo camera"
    exif[274] = 6
    exif[34853] = {1: "N", 2: (zero, zero, zero), 3: "E", 4: (zero, zero, zero)}
    photo, _ = upload_jpeg(client, author, (1200, 800), exif=exif)
    create_article(client, author, "walk", cover_media_id=photo["id"])

    for path, size in [(photo["display_path"], (800, 1200)), (photo["thumbnail_path"], (427, 640))]:
        response = client.get(path)
        assert response.status_code == 200
        assert response.mimetype == "image/webp"
        with Image.open(BytesIO(response.data)) as public:
            assert public.size == size
            assert not public.getexif()
            assert not {"exif", "xmp", "icc_profile"} & public.info.keys()

    response = client.get(photo["original_download_path"], headers=author)
    with Image.open(BytesIO(response.data)) as original:
        assert original.getexif().get_ifd(34853)[1] == "N"


def test_original_photo_stays_on_author_interface(client, author):
    photo, original = upload_jpeg(client, author)
    create_article(client, author, "public-original", cover_media_id=photo["id"])
    path = photo["original_download_path"]
    assert client.get(path).status_code == 401
    assert client.get(photo["manage_path"]).status_code == 401
    assert client.get(f"{photo['display_path']}/original").status_code == 404
    assert client.get(f"{UPLOADS}/gallery/{photo['public_id']}").status_code == 401

    response = client.get(path, headers=author)
    assert response.status_code == 200
    assert response.mimetype == "image/jpeg"
    assert response.data == original
    detail = response_data(article_detail(client, "public-original"))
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


def test_calendar_follows_beijing_time():
    instant = datetime(2026, 11, 19, 16, 30, tzinfo=timezone.utc)
    assert community_today(instant) == date(2026, 11, 20)
