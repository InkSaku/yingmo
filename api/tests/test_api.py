from contextlib import contextmanager
from datetime import date, datetime, timezone
import hashlib
from html.parser import HTMLParser
from io import BytesIO
import json
from pathlib import Path
from shutil import copytree
from uuid import uuid4
from zipfile import ZipFile

from botocore.exceptions import ClientError
from botocore.response import StreamingBody
from botocore.stub import Stubber
import pytest
from PIL import Image, TiffImagePlugin
from sqlalchemy import event

from app.common.time import community_today
from app.extensions import db, limiter
from app.models import ArticleSlug, Media, Post, PostRevision, Tag, User
from app.storage import S3PrivateStorage, get_storage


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


def upload_jpeg(client, author, size=(20, 12), *, filename="walk.jpg", **save_options):
    image = BytesIO()
    Image.new("RGB", size, "steelblue").save(image, "JPEG", **save_options)
    original = image.getvalue()
    image.seek(0)
    response = client.post(f"{UPLOADS}/images", headers=author, data={"file": (image, filename)})
    return response_data(response, 201), original


def test_note_breaks_preserve_markdown_and_article_soft_wraps(client, author):
    from app.common.markdown import render_safe_markdown_document

    body = ("雨停了。\n**船没来。**\n再等一会儿。\n\n"
            "[码头](https://example.org/)  \n回家。\n\n"
            "- 湖边\n- 山上\n\n```\nfirst\nsecond\n```")
    draft = response_data(client.post(POSTS, headers=author, json={"post_type": "note", "body": body}), 201)
    response_data(client.post(f"{POSTS}/{draft['id']}/publish", headers=author))
    html = response_data(client.get(f"{POSTS}/notes/{draft['id']}"))["rendered_html"]
    assert "<p>雨停了。<br>\n<strong>船没来。</strong><br>\n再等一会儿。</p>" in html
    assert html.count("<br>") == 3
    assert 'href="https://example.org/"' in html and html.count("<li>") == 2
    assert "first\nsecond" in html
    assert response_data(client.get(f"{POSTS}/me/{draft['id']}", headers=author))["body"] == body
    assert render_safe_markdown_document(body)["html"].count("<br>") == 1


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
    assert response_data(client.get(f"{POSTS}/notes")) == []
    for path in (note_path, photo["display_path"], photo["thumbnail_path"]):
        assert client.get(path).status_code == 404
    assert client.post(POSTS, headers=reader, json={"post_type": "note", "body": body}).status_code == 403

    publish = response_data(client.post(f"{edit_path}/publish", headers=author))
    detail = response_data(client.get(note_path))
    assert "<strong>风停了一会儿</strong>" in detail["rendered_html"]
    assert [image["id"] for image in detail["gallery_media"]] == [photo["id"], illustration["id"]]
    assert "location" not in detail and not detail["show_location"]
    first, = response_data(client.get(f"{POSTS}/notes"))
    assert first["visual_count"] == 2 and first["content_excerpt"] == "傍晚去河边，风停了一会儿。"
    tile, = response_data(client.get(ALBUM))
    assert tile["id"] == photo["id"] and tile["post"] == {key: detail[key] for key in tile["post"]}
    assert tile["post"]["url"] == f"/notes/{draft['id']}"
    assert client.get(photo["display_path"]).mimetype == "image/webp"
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
    assert client.get(photo["thumbnail_path"]).status_code == 404
    assert not response_data(client.get(ALBUM))
    assert response_data(client.get(note_path))["location"] == "只记给自己看的地点"
    response_data(client.patch(edit_path, headers=author, json={
        "expected_version": removed["edit_version"], "visibility": "private",
    }))
    assert client.get(note_path).status_code == 404
    assert client.get(illustration["display_path"]).status_code == 404
    assert not response_data(client.get(f"{POSTS}/notes"))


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


def test_public_visibility_agrees_across_list_detail_album_and_images(client, author, reader):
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
        assert client.get(f"{POSTS}/slug/{slug}").status_code == expected_status, slug
        assert article_detail(client, slug, reader).status_code == expected_status, slug
        for path in (photo["display_path"], photo["thumbnail_path"]):
            assert client.get(path).status_code == expected_status, (slug, path)
            assert client.get(path, headers=reader).status_code == expected_status, (slug, path)
            if transition != "delete":
                assert client.get(path, headers=author).status_code == 200
        known_posts[slug] = post["id"]

    latest = response_data(client.get(LATEST))
    assert response_data(client.get(LATEST, headers=reader)) == latest
    assert [article["slug"] for article in latest] == ["public"]
    assert latest[0]["cover_media"]["id"]
    assert "bound_media" not in latest[0]
    photo, = response_data(client.get(ALBUM))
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
    assert client.get(f"{POSTS}/slug/public").status_code == 404
    assert client.get(photo["display_path"]).status_code == 404
    assert response_data(client.get(LATEST)) == []
    assert response_data(client.get(ALBUM)) == []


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
        detail = {photo["id"] for photo in response_data(client.get(f"{POSTS}/slug/photos"))["bound_media"]}
        assert {photo["id"] for photo in response_data(client.get(ALBUM))} == detail
        for photo in (cover, shown, unused, in_code):
            expected = 200 if photo["id"] in detail else 404
            assert client.get(photo["display_path"]).status_code == expected
            assert client.get(photo["thumbnail_path"]).status_code == expected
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


def test_cover_illustration_mark_is_saved_with_the_article(client, author, reader):
    cover, _ = upload_jpeg(client, author)
    post = create_article(client, author, "ink-save", cover_media_id=cover["id"])
    path = f"{POSTS}/{post['id']}"

    def reader_sees():
        detail = response_data(article_detail(client, "ink-save", reader))
        album = [photo["id"] for photo in response_data(client.get(ALBUM, headers=reader))]
        return detail["cover_media"]["is_illustration"], album

    assert reader_sees() == (False, [cover["id"]])
    for mark, album in ((True, []), (False, [cover["id"]])):
        saved = response_data(client.patch(path, headers=author, json={
            "cover_is_illustration": mark, "expected_version": post["edit_version"],
        }))
        assert saved["cover_media"]["is_illustration"] is mark
        assert saved["edit_version"] > post["edit_version"]
        assert reader_sees() == (mark, album)
        post = saved

    assert client.patch(path, headers=author, json={"cover_is_illustration": "yes"}).status_code == 422
    plain = create_article(client, author, "no-cover")
    assert client.patch(f"{POSTS}/{plain['id']}", headers=author,
                        json={"cover_is_illustration": True}).status_code == 422
    draft = response_data(client.post(POSTS, headers=author, json={"title": "换题图"}), 201)
    other, _ = upload_jpeg(client, author, filename="other.jpg")
    marked = response_data(client.patch(f"{POSTS}/{draft['id']}/autosave", headers=author, json={
        "cover_media_id": other["id"], "cover_is_illustration": True, "expected_version": draft["edit_version"],
    }))
    assert marked["cover_media"]["id"] == other["id"] and marked["cover_media"]["is_illustration"] is True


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


def test_latest_carries_the_sanitized_opening_for_a_stable_article_preview(client, author, reader):
    create_article(client, author, "opening", title="卷首",
                   body="# 卷首\n\n第一段 **加粗**，留在卷首。\n\n## 一节\n\n正文。")
    create_article(client, author, "chapter-first", body="## 第一节\n\n正文从这里开始。")
    create_article(client, author, "opening-too-large", body="字" * 4100)
    cover, _ = upload_jpeg(client, author)
    create_article(client, author, "cover-first", cover_media_id=cover["id"],
                   body=f"[[ym-media:{cover['id']}]]\n\n这段在正文里才排到卷首。")

    previews = {article["slug"]: article["opening_html"]
                for article in response_data(client.get(LATEST, headers=reader))}
    detail = response_data(article_detail(client, "opening", reader))
    assert previews["opening"].startswith("<h1 ")
    assert previews["opening"].endswith("<p>第一段 <strong>加粗</strong>，留在卷首。</p>")
    assert detail["rendered_html"].replace("\n", "").startswith(previews["opening"])
    assert previews["chapter-first"] == ""
    assert previews["opening-too-large"] is None
    assert previews["cover-first"] is None


def test_auto_excerpt_skips_hand_written_contents_and_closes_each_paragraph(client, author, reader):
    body = (
        "# 学习笔记\n\n> 从 `I love you` 读懂架构\n\n## 目录\n\n"
        "1. [统一符号](#s01)\n2. [整体架构](#s02)\n\n"
        "## 1. 统一符号\n\n读取数据集\n\nN-gram（N 元语法模型）\n\n"
        "- 见 [第二节](#s02) 的图\n\n“好的。”\n\nTail line"
    )
    create_article(client, author, "notes-toc", body=body)
    excerpt = response_data(article_detail(client, "notes-toc", reader))["content_excerpt"]
    assert excerpt == (
        "从 I love you 读懂架构。\n读取数据集。\nN-gram（N 元语法模型）。\n见 第二节 的图。\n“好的。”\nTail line"
    )

    note = response_data(client.post(POSTS, headers=author, json={"post_type": "note", "body": "第一段\n\n第二段"}), 201)
    response_data(client.post(f"{POSTS}/{note['id']}/publish", headers=author, json={}))
    notes = response_data(client.get(f"{POSTS}/notes", headers=reader))
    assert [item["content_excerpt"] for item in notes if item["id"] == note["id"]] == ["第一段\n第二段"]


def test_home_share_and_reader_shell_keep_the_vite_build(app, client, author, tmp_path):
    dist = tmp_path / "dist"
    app.config["WEB_DIST_DIR"] = dist
    site = app.config["SITE_URL"]

    home = client.get("/", headers={"Host": "untrusted.test"})
    assert home.status_code == 200
    home_head = DocumentHead(home)
    assert home_head.title == "映墨"
    assert "preload" not in home_head.links
    assert home_head.values("og:type") == ["website"]
    assert home_head.values("og:url") == [f"{site}/"]
    assert home_head.links["canonical"] == f"{site}/"
    assert home_head.values("description") == home_head.values("og:description")
    assert home_head.values("og:image") == [f"{site}/api/v1/share/home/{name}.jpg" for name in ("wide", "square")]
    assert home_head.values("og:image:alt") == ["垂柳下的西湖，薄雾中的远山和水边的亭子"] * 2
    for variant, size in (("wide", (1200, 675)), ("square", (600, 600))):
        response = client.get(f"{API}/share/home/{variant}.jpg")
        assert response.status_code == 200
        with Image.open(BytesIO(response.data)) as preview:
            assert preview.size == size
            assert preview.format == "JPEG"
            assert not preview.getexif()
    wechat = client.get("/", headers={"User-Agent": "MicroMessenger"})
    assert "User-Agent" in wechat.vary
    assert DocumentHead(wechat).values("og:image") == home_head.values("og:image")[::-1]

    assets = dist / "assets"
    assets.mkdir(parents=True)
    (assets / "index-qa.js").write_text("export {}", encoding="utf-8")
    (dist / "index.html").write_text(
        '<html><head><title>初始标题</title><style nonce="__YINGMO_THEME_NONCE__">/* boot */</style>'
        '<script nonce="__YINGMO_THEME_NONCE__">/* theme */</script>'
        '<script type="module" src="/assets/index-qa.js"></script></head><body><div id="root"></div></body></html>',
        encoding="utf-8",
    )
    (dist / ".vite").mkdir()
    (dist / ".vite" / "manifest.json").write_text(
        '{"src/assets/home/west-lake-2400.webp": {"file": "assets/west-lake-qa.webp"}}',
        encoding="utf-8",
    )
    assert DocumentHead(client.get("/")).links["preload"] == "/assets/west-lake-qa.webp"
    assert "preload" not in DocumentHead(client.get("/posts")).links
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
    assert f"script-src 'self' 'nonce-{nonce}'" in response.headers["Content-Security-Policy"]
    # 冷打开显影页的内联样式与主题脚本共用同一个 nonce（D-115）。
    assert f"style-src 'self' 'nonce-{nonce}'" in response.headers["Content-Security-Policy"]
    assert f'<style nonce="{nonce}">' in response.get_data(as_text=True)
    assert "__YINGMO_THEME_NONCE__" not in response.get_data(as_text=True)
    assert head.scripts[1]["src"] == "/assets/index-qa.js"
    asset = client.get("/assets/index-qa.js")
    assert asset.data == b"export {}"
    assert asset.cache_control.public and asset.cache_control.immutable
    assert client.get("/mark.svg").status_code == 200


def test_pwa_install_metadata_and_legacy_launch(app, client, tmp_path):
    web = Path(__file__).resolve().parents[2] / "web"
    dist = tmp_path / "dist"
    copytree(web / "public" / "assets" / "pwa", dist / "assets" / "pwa")
    (dist / "index.html").write_bytes((web / "index.html").read_bytes())
    (dist / "app.webmanifest").write_bytes((web / "public" / "app.webmanifest").read_bytes())
    app.config["WEB_DIST_DIR"] = dist

    home = client.get("/home?source=pwa", follow_redirects=True)
    assert home.history[0].status_code == 308
    assert home.history[0].location == "/?source=pwa"
    assert home.status_code == 200
    links = DocumentHead(home).links
    assert links["manifest"] == "/app.webmanifest"
    assert links["icon"] == "/mark.svg"

    manifest = client.get(links["manifest"])
    assert manifest.status_code == 200
    assert manifest.mimetype == "application/manifest+json"
    assert manifest.cache_control.max_age == 0
    metadata = manifest.get_json()
    assert metadata["id"] == metadata["start_url"] == metadata["scope"] == "/"
    assert metadata["name"] == "映墨"
    assert metadata["display"] == "standalone"
    assert {(icon["sizes"], icon["purpose"]) for icon in metadata["icons"]} == {
        ("192x192", "any"), ("512x512", "any"), ("1024x1024", "maskable"),
    }

    icons = {icon["src"]: icon["sizes"] for icon in metadata["icons"]}
    icons[links["apple-touch-icon"]] = "180x180"
    for url, size in icons.items():
        response = client.get(url)
        assert response.status_code == 200
        assert response.mimetype == "image/png"
        with Image.open(BytesIO(response.data)) as icon:
            assert f"{icon.width}x{icon.height}" == size


def test_mermaid_renderer_styles_are_isolated_from_the_reading_document(app, client, tmp_path):
    app.config["WEB_DIST_DIR"] = tmp_path
    assets = tmp_path / "assets"
    renderer = assets / "mermaid"
    renderer.mkdir(parents=True)
    (renderer / "renderer.html").write_text("<!doctype html><title>Mermaid</title>", encoding="utf-8")
    (renderer / "renderer.js").write_text("", encoding="utf-8")
    (assets / "index.js").write_text("export {}", encoding="utf-8")
    (tmp_path / "index.html").write_text(
        '<html><head><title>映墨</title><script nonce="__YINGMO_THEME_NONCE__"></script></head>'
        '<body><div id="root"></div></body></html>',
        encoding="utf-8",
    )

    frame = client.get("/assets/mermaid/renderer.html")
    assert frame.status_code == 200
    assert frame.headers["X-Frame-Options"] == "SAMEORIGIN"
    policy = frame.headers["Content-Security-Policy"]
    assert "sandbox allow-scripts" in policy and "allow-same-origin" not in policy
    assert "style-src 'unsafe-inline'" in policy
    assert "frame-ancestors 'self'" in policy
    assert frame.cache_control.max_age == 0 and not frame.cache_control.immutable

    bootstrap = client.get("/assets/mermaid/renderer.js")
    assert bootstrap.status_code == 200 and bootstrap.cache_control.max_age == 0
    asset = client.get("/assets/index.js")
    assert asset.headers["X-Frame-Options"] == "DENY"
    assert "frame-ancestors 'none'" in asset.headers["Content-Security-Policy"]
    assert asset.cache_control.immutable
    document = client.get("/posts/transformer")
    assert document.status_code == 200
    assert document.headers["X-Frame-Options"] == "DENY"
    assert "style-src 'unsafe-inline'" not in document.headers["Content-Security-Policy"]


def test_author_fragment_anchors_survive_preview_and_published_rendering(client, author, reader):
    body = (
        '[解码器](#s07)\n\n'
        '[完整章节网址](https://example.test/posts/fragment-test#s07)\n\n'
        '[公式 $Q$](<https://example.test/a(b)/$x$#s07> "章节")\n\n'
        '<a id="s07" style="color:red"></a>\n\n'
        '## 7. 解码器 {#ym-h-decoder}\n\n'
        '<a id="invalid id">普通文字</a>\n'
    )
    preview = response_data(client.post(f"{POSTS}/preview", headers=author, json={"body": body}))
    create_article(client, author, "fragment-test", body=body)
    article = response_data(article_detail(client, "fragment-test", reader))

    assert article["rendered_html"] == preview["rendered_html"]
    html = article["rendered_html"]
    assert '<a href="#s07">解码器</a>' in html
    assert '<a href="https://example.test/posts/fragment-test#s07">完整章节网址</a>' in html
    assert '<a href="https://example.test/a(b)/$x$#s07" title="章节">' in html
    assert '<span class="math-inline" data-math="Q">Q</span></a>' in html
    assert '<a id="s07"></a>' in html
    assert 'id="invalid id"' not in html and 'style=' not in html
    assert 'id="7-解码器"' in html and 'class="heading-anchor-alias"' in html
    assert article["outline"] == [{"id": "ym-h-decoder", "level": 2, "label": "7. 解码器"}]


@pytest.mark.parametrize("app_config", [{"RATELIMIT_ENABLED": True, "RATE_LIMIT_UPLOAD": "2 per hour"}])
def test_author_uploads_are_not_counted_against_the_limit(client, author, reader):
    try:
        def upload(headers):
            image = BytesIO()
            Image.new("RGB", (4, 4), "steelblue").save(image, "PNG")
            image.seek(0)
            return client.post(f"{UPLOADS}/images", headers=headers, data={"file": (image, "a.png")}).status_code

        # 一篇笔记带几十上百张图是常事；别的账号本来就传不了，仍然计次。
        assert [upload(author) for _ in range(4)] == [201] * 4
        assert [upload(reader) for _ in range(3)] == [403, 403, 429]
        assert upload(author) == 201
        assert upload({}) == 401
    finally:
        limiter.reset()
        limiter.enabled = False


def test_an_article_can_attach_more_than_a_hundred_images_at_once(app, client, author):
    first, _ = upload_jpeg(client, author)
    with app.app_context():
        source = db.session.get(Media, first["id"])
        copies = [Media(
            owner_id=source.owner_id, kind=source.kind, status=source.status, original_filename=f"{index}.jpg",
            mime_type=source.mime_type, byte_size=source.byte_size, width=source.width, height=source.height,
            storage_key=f"images/copy-{index}.jpg", public_id=uuid4().hex,
        ) for index in range(120)]
        db.session.add_all(copies)
        db.session.commit()
        ids = [copy.id for copy in copies]
    body = "\n\n".join(f"[[ym-media:{media_id}]]" for media_id in ids)
    saved = response_data(client.post(POSTS, headers=author, json={"title": "多图", "body": body, "attach_image_ids": ids}), 201)
    assert len(saved["bound_media"]) == 120
    labels = {str(media_id): "曲线" for media_id in ids}
    assert client.patch(f"{POSTS}/{saved['id']}", headers=author, json={
        "expected_version": saved["edit_version"], "image_alt_texts": labels,
    }).status_code == 200
    # 随记仍是最多一百张。
    assert client.post(POSTS, headers=author, json={"post_type": "note", "attach_image_ids": ids}).status_code == 422


def test_math_text_underscores_survive_preview_and_reading(client, author):
    projection = r"Q=XW_Q,\qquad K=\text{key\_values}\,W_K,\qquad V=\text{key\_values}\,W_V."
    body = (
        f"$$\n{projection}\n$$\n\n"
        r"行内 $x\_i+\text {a\_{b\_c}\}d\_e}+y\_j$" "\n\n"
        r"\[ z\_k+\text{key\_values} \]"
    )
    preview = response_data(client.post(f"{POSTS}/preview", headers=author, json={"body": body}))
    create_article(client, author, "math-text", body=body)
    article = response_data(article_detail(client, "math-text", {}))
    html = article["rendered_html"]
    assert html == preview["rendered_html"]
    assert f'data-math="{projection}"' in html
    assert r'data-math="x_i+\text {a\_{b\_c}\}d\_e}+y_j"' in html
    assert r'data-math="z_k+\text{key\_values}"' in html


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

    for variant, size in (("wide", (1200, 675)), ("square", (600, 600))):
        path = f"{API}/share/covers/{photo['public_id']}/{variant}.jpg"
        response = client.get(path)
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


def test_public_album_share_rechecks_visibility(client, author):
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
    remaining = client.get(ALBUM, query_string={"cursor": cursor})
    assert [photo["id"] for photo in response_data(remaining)] == [cover["id"]]

    response = client.get("/album/?from=chat", headers={"Host": "untrusted.test"})
    head = DocumentHead(response)
    assert response.status_code == 200 and head.title == "相册 · 映墨"
    assert head.values("og:image") == []
    assert body_photo["public_id"] not in response.get_data(as_text=True)
    paths = [f"{API}/share/album/{body_photo['public_id']}/{variant}.jpg" for variant in ("wide", "square")]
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
    cover_path = f"{API}/share/album/{cover['public_id']}/wide.jpg"
    assert client.get(cover_path).status_code == 200
    response_data(client.patch(f"{POSTS}/{first['id']}", headers=author, json={"visibility": "private"}))
    assert photos_on_page() == ([], None)
    assert client.get(cover_path).status_code == 404


def test_album_excludes_notebook_figures_before_pagination(client, author, reader):
    first, _ = upload_jpeg(client, author)
    create_article(client, author, "first-photo", cover_media_id=first["id"])
    second, _ = upload_jpeg(client, author)
    create_article(client, author, "second-photo", cover_media_id=second["id"])
    diagram, _ = upload_jpeg(client, author, filename="notebook-image-1.jpg")
    post = create_article(client, author, "notebook-figure", published=False,
                          body=f"注意力图。\n\n[[ym-media:{diagram['id']}]]")
    bind_to_post(client, author, diagram, post)
    response_data(client.post(f"{POSTS}/{post['id']}/publish", headers=author, json={}))

    query = {"page_size": 1}
    first_page = client.get(ALBUM, query_string=query)
    assert [photo["id"] for photo in response_data(first_page)] == [second["id"]]
    cursor = first_page.json["meta"]["next_cursor"]
    assert cursor
    next_page = client.get(ALBUM, headers=reader, query_string={**query, "cursor": cursor})
    assert [photo["id"] for photo in response_data(next_page)] == [first["id"]]
    assert next_page.json["meta"]["next_cursor"] is None

    album = response_data(client.get(ALBUM, headers=reader))
    assert [photo["id"] for photo in album] == [second["id"], first["id"]]
    assert client.get(f"{API}/share/album/{diagram['public_id']}/wide.jpg", headers=reader).status_code == 404
    detail = response_data(article_detail(client, "notebook-figure", reader))
    assert [photo["id"] for photo in detail["bound_media"]] == [diagram["id"]]
    assert client.get(diagram["display_path"], headers=reader).status_code == 200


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
    old_article = client.get(f"{POSTS}/slug/share-old")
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


def test_note_photo_order_reaches_gallery_list_and_revisions(client, author, reader):
    first, second, third, fourth = [upload_jpeg(client, author)[0] for _ in range(4)]
    uploaded = [first["id"], second["id"], third["id"]]
    draft = response_data(client.post(POSTS, headers=author, json={
        "post_type": "note", "attach_image_ids": uploaded,
    }), 201)
    edit = f"{POSTS}/{draft['id']}"
    published = response_data(client.post(f"{edit}/publish", headers=author, json={}))
    assert [photo["id"] for photo in published["bound_media"]] == uploaded

    def gallery_ids():
        note = response_data(client.get(f"{POSTS}/notes/{draft['id']}", headers=reader))
        return [item["id"] for item in note["gallery_media"]]

    def patch(current, **fields):
        return client.patch(edit, headers=author, json={"expected_version": current["edit_version"], **fields})

    reordered = [third["id"], first["id"], second["id"]]
    updated = response_data(patch(published, image_order=reordered))
    assert [photo["id"] for photo in updated["bound_media"]] == reordered
    assert gallery_ids() == reordered
    listed, = response_data(client.get(f"{POSTS}/notes", headers=reader))
    assert listed["display_media"]["id"] == third["id"]

    # 排过之后新加的照片接在后面。
    appended = response_data(patch(updated, attach_image_ids=[fourth["id"]]))
    assert gallery_ids() == [*reordered, fourth["id"]]

    for invalid, status in (([third["id"], third["id"]], 422), ([third["id"], 1 << 40], 404), ("3,1,2", 422)):
        assert patch(appended, image_order=invalid).status_code == status
    article = create_article(client, author, "ordered-article")
    assert client.patch(f"{POSTS}/{article['id']}", headers=author, json={
        "expected_version": article["edit_version"], "image_order": [],
    }).status_code == 422

    # 调顺序会留下修订，恢复时连顺序一起恢复。
    history = f"{POSTS}/me/{draft['id']}/revisions"
    _, before_reorder = response_data(client.get(history, headers=author))
    assert before_reorder["changed_fields"] == ["note_media_ids"]
    restored = response_data(client.post(f"{history}/{before_reorder['id']}/restore", headers=author, json={
        "expected_version": appended["edit_version"],
    }))
    assert restored["warnings"] == [] and gallery_ids() == uploaded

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


def test_studio_saves_article_and_chain_visibility_in_one_transaction(client, author, reader):
    first = create_article(client, author, "private-series-first", visibility="private")
    second = create_article(client, author, "private-series-second", visibility="private")
    response_data(client.post(f"{POSTS}/{second['id']}/continuation-links", headers=author, json={
        "target_post_id": first["id"],
    }))
    path = f"{POSTS}/{second['id']}"
    drafts = [f"{POSTS}/me/{post['id']}" for post in (first, second)]
    before = [response_data(client.get(url, headers=author)) for url in drafts]
    payload = {
        "expected_version": before[1]["edit_version"],
        "sync_chain_visibility": True,
        "visibility": "public",
        "title": "更新后的后篇",
        "slug": first["slug"],
    }

    rejected = client.patch(path, headers=author, json=payload)
    assert rejected.status_code == 409 and rejected.json["error"]["code"] == "DUPLICATE_RESOURCE"
    for post, url in zip(before, drafts):
        saved = response_data(client.get(url, headers=author))
        assert (saved["visibility"], saved["title"], saved["edit_version"]) == (
            "private", post["title"], post["edit_version"],
        )
        assert article_detail(client, post["slug"], reader).status_code == 404
        assert response_data(client.get(f"{url}/revisions", headers=author)) == []

    stale = client.patch(path, headers=author, json={
        **payload, "expected_version": payload["expected_version"] - 1, "slug": second["slug"],
    })
    assert stale.status_code == 409 and stale.json["error"]["code"] == "EDIT_CONFLICT"
    assert article_detail(client, first["slug"], reader).status_code == 404

    corrected = {**payload, "slug": "updated-series-second"}
    confirmation = client.patch(path, headers=author, json=corrected)
    assert confirmation.status_code == 409 and confirmation.json["error"]["code"] == "CONTINUATION_WIDEN_CONFIRM"
    assert {entry["id"] for entry in confirmation.json["error"]["details"]["posts"]} == {first["id"], second["id"]}
    for post, url in zip(before, drafts):
        assert article_detail(client, post["slug"], reader).status_code == 404
        saved = response_data(client.get(url, headers=author))
        assert (saved["slug"], saved["title"], saved["edit_version"]) == (
            post["slug"], post["title"], post["edit_version"],
        )
        assert response_data(client.get(f"{url}/revisions", headers=author)) == []

    updated = response_data(client.patch(path, headers=author, json={**corrected, "confirm_widen_chain": True}))
    assert (updated["visibility"], updated["title"], updated["slug"]) == (
        "public", payload["title"], "updated-series-second",
    )
    for url, slug, changes in zip(drafts, (first["slug"], updated["slug"]), (
        {"visibility"}, {"visibility", "title", "slug"},
    )):
        assert article_detail(client, slug, reader).status_code == 200
        revision, = response_data(client.get(f"{url}/revisions", headers=author))
        assert set(revision["changed_fields"]) == changes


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
    totals = client.get(f"{url}&group=draft", headers=author).get_json()["meta"]["group_totals"]
    assert totals == {"draft": 1, "published": 1, "private": 2}
    notes = client.get(f"{POSTS}/me?post_type=note&group=draft", headers=author).get_json()["meta"]
    assert notes["group_totals"] == {"draft": 1, "published": 0, "private": 0}
    searched = client.get(f"{url}&group=private&q=没有这样的字", headers=author).get_json()["meta"]
    assert searched["group_totals"] == {"draft": 0, "published": 0, "private": 0}


def test_studio_local_matches_respect_author_group_type_and_pagination(client, author, reader):
    draft = create_article(client, author, "rain", published=False, client_draft_key=str(uuid4()))
    second = create_article(client, author, "evening", published=False)
    live = create_article(client, author, "light", client_draft_key=str(uuid4()))
    note = response_data(client.post(POSTS, headers=author, json={"post_type": "note", "body": "夜色"}), 201)
    local = ",".join(str(post["id"]) for post in (note, live, draft))
    path = f"{POSTS}/me?group=draft&post_type=article&page_size=1&local_ids={local}"
    assert client.get(path).status_code == 401
    assert client.get(path, headers=reader).status_code == 403
    assert response_data(client.get(path, headers=author))[0]["id"] == draft["id"]
    assert response_data(client.get(path + "&page=2", headers=author))[0]["id"] == second["id"]
    searched = client.get(path + "&q=本机新写的句子", headers=author)
    assert [post["id"] for post in response_data(searched)] == [draft["id"]]
    assert searched.get_json()["meta"]["group_totals"] == {"draft": 1, "private": 0, "published": 1}
    assert "client_draft_key" not in response_data(client.get(path.replace("group=draft", "group=published"), headers=author))[0]
    for invalid in ("-2", "3,x", "1," * 100 + "2", "9" * 80):
        assert client.get(f"{POSTS}/me?local_ids={invalid}", headers=author).status_code == 422


def test_studio_list_uses_first_note_photo_as_thumbnail(client, author):
    first, _ = upload_jpeg(client, author, filename="first.jpg")
    second, _ = upload_jpeg(client, author, filename="second.jpg")
    response_data(client.post(POSTS, headers=author, json={
        "post_type": "note", "body": "雨后", "attach_image_ids": [first["id"], second["id"]],
    }), 201)
    response_data(client.post(POSTS, headers=author, json={"post_type": "note", "body": "只有字"}), 201)
    create_article(client, author, "studio-no-cover", published=False)

    notes = response_data(client.get(f"{POSTS}/me?post_type=note&group=draft", headers=author))
    thumbs = {item["content_excerpt"]: item["thumbnail_media"] for item in notes}
    assert {item["content_excerpt"]: item["visual_count"] for item in notes} == {"只有字": 0, "雨后": 2}
    assert thumbs["只有字"] is None
    assert thumbs["雨后"]["id"] == first["id"]
    assert thumbs["雨后"]["manage_thumbnail_path"].endswith("/thumbnail")
    article, = response_data(client.get(f"{POSTS}/me?post_type=article&group=draft", headers=author))
    assert article["thumbnail_media"] is None


def test_studio_list_names_untitled_articles_by_opening_text(client, author):
    response_data(client.post(POSTS, headers=author, json={
        "post_type": "article", "body": "## 小节\n\n先记下实验跑通的那一步。\n\n第二段。",
    }), 201)
    create_article(client, author, "studio-titled", published=False)

    items = response_data(client.get(f"{POSTS}/me?post_type=article&group=draft", headers=author))
    untitled = next(item for item in items if not item["title"])
    titled = next(item for item in items if item["title"])
    assert untitled["content_excerpt"].startswith("先记下实验跑通的那一步。")
    assert "content_excerpt" not in titled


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

    listed, = response_data(client.get(f"{POSTS}/me?group=draft", headers=author))
    assert listed["client_draft_key"] == key
    response_data(client.delete(path, headers=author))
    assert not response_data(client.get(f"{POSTS}/me?local_ids={draft['id']}", headers=author))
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


def test_public_photo_derivatives_strip_exif(client, author):
    zero = TiffImagePlugin.IFDRational(0)
    exif = Image.Exif()
    exif[271] = "Demo camera"
    exif[274] = 6
    exif[34853] = {1: "N", 2: (zero, zero, zero), 3: "E", 4: (zero, zero, zero)}
    photo, _ = upload_jpeg(client, author, (1800, 1200), exif=exif)
    create_article(client, author, "walk", cover_media_id=photo["id"])

    for path, size in [
        (photo["display_path"], (1200, 1800)),
        (photo["medium_path"], (853, 1280)),
        (photo["thumbnail_path"], (427, 640)),
    ]:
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


def test_medium_image_follows_visibility_and_backfills_old_photos(app, client, author, reader):
    small, _ = upload_jpeg(client, author, (1280, 853), filename="small.jpg")
    assert small["medium_path"] is None
    # 没有中间图时，接口退回展示图。
    create_article(client, author, "small-photo", cover_media_id=small["id"])
    fallback = client.get(f"{UPLOADS}/images/{small['public_id']}/medium")
    assert fallback.status_code == 200 and fallback.data == client.get(small["display_path"]).data

    photo, _ = upload_jpeg(client, author, (2400, 1600), filename="large.jpg")
    path = photo["medium_path"]
    assert path == f"{UPLOADS}/images/{photo['public_id']}/medium"
    post = create_article(client, author, "large-photo", cover_media_id=photo["id"])
    assert client.get(path).status_code == 200
    assert response_data(client.get(f"{POSTS}/slug/large-photo"))["cover_media"]["medium_path"] == path
    assert {item["id"]: item["medium_path"] for item in response_data(client.get(ALBUM))} == {
        small["id"]: None, photo["id"]: path,
    }

    with app.app_context():
        media = db.session.get(Media, photo["id"])
        before = get_storage().read_if_exists(media.medium_key)
        get_storage().delete(media.medium_key)
        media.medium_key = None
        db.session.commit()
    runner = app.test_cli_runner()
    first = runner.invoke(args=["backfill-medium-images"])
    assert first.exit_code == 0 and "created=1, skipped=1" in first.output
    again = runner.invoke(args=["backfill-medium-images"])
    assert again.exit_code == 0 and "created=0, skipped=1" in again.output
    with app.app_context():
        assert get_storage().read_if_exists(db.session.get(Media, photo["id"]).medium_key)
    with Image.open(BytesIO(client.get(path).data)) as restored, Image.open(BytesIO(before)) as original:
        assert restored.size == original.size == (1280, 853)
        assert not {"exif", "xmp", "icc_profile"} & restored.info.keys()

    response_data(client.patch(f"{POSTS}/{post['id']}", headers=author, json={"visibility": "private"}))
    assert client.get(path).status_code == 404
    assert client.get(path, headers=reader).status_code == 404
    assert client.get(path, headers=author).status_code == 200


def test_backup_includes_medium_images(app, client, author, tmp_path):
    from app.backup import create_backup

    photo, _ = upload_jpeg(client, author, (2400, 1600))
    with app.app_context():
        key = db.session.get(Media, photo["id"]).medium_key
        create_backup(tmp_path / "with-medium.zip")
    with ZipFile(tmp_path / "with-medium.zip") as archive:
        assert f"storage/{key}" in archive.namelist()


def test_backup_from_before_medium_images_still_restores(app, client, author, tmp_path):
    from app.backup import create_backup, restore_backup, verify_backup

    photo, _ = upload_jpeg(client, author, (2400, 1600))
    source, old = tmp_path / "current.zip", tmp_path / "old.zip"
    with app.app_context():
        key = db.session.get(Media, photo["id"]).medium_key
        create_backup(source)
        # 还原成没有 medium_key 那一列、也没有中间图文件的旧备份。
        with ZipFile(source) as archive:
            database = json.loads(archive.read("database.json"))
            table = next(item for item in database["tables"] if item["name"] == "media")
            table["columns"].remove("medium_key")
            for row in table["rows"]:
                del row["medium_key"]
            payload = json.dumps(database).encode()
            checksums = json.loads(archive.read("checksums.json"))
            del checksums[f"storage/{key}"]
            checksums["database.json"] = hashlib.sha256(payload).hexdigest()
            with ZipFile(old, "w") as output:
                output.writestr("database.json", payload)
                output.writestr("checksums.json", json.dumps(checksums))
                for name in set(checksums) - {"database.json"}:
                    output.writestr(name, archive.read(name))
        verify_backup(old)
        restore_backup(old)
        assert db.session.get(Media, photo["id"]).medium_key is None
    result = app.test_cli_runner().invoke(args=["backfill-medium-images"])
    assert result.exit_code == 0 and "created=1" in result.output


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
    assert response_data(client.get(profile_path)) == {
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

    data = response_data(client.get(profile_path))
    assert set(data) == {"nickname", "bio", "avatar_media"}
    assert data["nickname"] == settings["nickname"] and data["bio"] == settings["bio"]
    avatar = data["avatar_media"]
    assert avatar["public_id"] == photo["public_id"]
    assert "original_download_path" not in avatar and "original_filename" not in avatar

    for key in ("display_path", "thumbnail_path"):
        assert avatar[key] == photo[key]
        response = client.get(avatar[key])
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


@pytest.mark.parametrize("missing_kind", ["thumbnail", "attachment"])
def test_backup_verify_rejects_missing_media_even_with_matching_checksums(app, client, author, tmp_path, missing_kind):
    photo, _ = upload_jpeg(client, author)
    attachment = response_data(client.post(
        f"{UPLOADS}/files", headers=author,
        data={"file": (BytesIO(b"%PDF-1.4\n"), "paper.pdf")}, content_type="multipart/form-data",
    ), 201)
    runner = app.test_cli_runner()
    complete = tmp_path / "complete.zip"
    incomplete = tmp_path / "incomplete.zip"
    result = runner.invoke(args=["backup-create", "--output", str(complete)])
    assert result.exit_code == 0, result.output
    with app.app_context():
        from app.models import Attachment
        key = (
            db.session.get(Media, photo["id"]).thumbnail_key if missing_kind == "thumbnail"
            else db.session.get(Attachment, attachment["id"]).storage_key
        )
        missing = f"storage/{key}"
    with ZipFile(complete) as source, ZipFile(incomplete, "w") as target:
        checksums = json.loads(source.read("checksums.json"))
        del checksums[missing]
        for name in checksums:
            target.writestr(name, source.read(name))
        target.writestr("checksums.json", json.dumps(checksums))

    assert runner.invoke(args=["backup-verify", "--input", str(complete)]).exit_code == 0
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

    for prefix in ("", "/tools/spark"):
        for page in ("login", "register", "verify-email", "forgot-password", "reset-password"):
            path = f"{prefix}/{page}"
            response = client.get(path)
            assert response.status_code == 200, path
            head = DocumentHead(response)
            assert head.title.endswith(" · 续火花 · 映墨")
            assert head.values("robots") == ["noindex,nofollow"]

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
    assert empty == {"items": [], "month_facets": facets, "year_plates": {}}


def test_archive_counts_only_public_posts_for_every_session(app, client, author, reader):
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
        for headers in (None, reader, author):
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
    assert response_data(client.get(ARCHIVE, headers=reader)) == {"items": [], "month_facets": [], "year_plates": {}}


def test_archive_real_photo_plates_and_category_respect_privacy_and_filters(app, client, author, reader):
    cat = response_data(client.post(CATEGORIES, headers=author, json={"name": "散步", "slug": "walks"}), 201)
    real_cover, _ = upload_jpeg(client, author, filename="window-sea.jpg")
    illustration, _ = upload_jpeg(client, author, filename="ink-cover.jpg")
    notebook_fig, _ = upload_jpeg(client, author, filename="notebook-image-1.png")
    note_photo, _ = upload_jpeg(client, author, filename="river-dusk.jpg")
    private_photo, _ = upload_jpeg(client, author, filename="secret-photo.jpg")

    response_data(client.patch(f"{UPLOADS}/manage/media/{illustration['id']}", headers=author,
                               json={"is_illustration": True}))

    article_real = create_article(
        client, author, "real-photo-article",
        cover_media_id=real_cover["id"], category_id=cat["id"], location="临江",
    )
    response_data(client.patch(f"{POSTS}/{article_real['id']}", headers=author, json={"show_location": True}))

    article_non_photo = create_article(
        client, author, "illus-and-diagram-article",
        cover_media_id=illustration["id"],
        body=f"插画封面加图表。\n\n[[ym-media:{notebook_fig['id']}]]",
        attach_image_ids=[notebook_fig["id"]],
    )

    draft_note = response_data(client.post(POSTS, headers=author, json={
        "post_type": "note",
        "title": "河边暮色",
        "body": "拍了一张暮色。",
        "occurred_at": "2026-10-12T10:00:00+08:00",
        "attach_image_ids": [note_photo["id"]],
        "location": "不公开地点",
    }), 201)
    published_note = response_data(client.post(f"{POSTS}/{draft_note['id']}/publish", headers=author, json={}))

    private_article = create_article(
        client, author, "private-photo-article",
        cover_media_id=private_photo["id"],
    )
    response_data(client.patch(f"{POSTS}/{private_article['id']}", headers=author, json={"visibility": "private"}))

    with app.app_context():
        db.session.get(Post, article_real["id"]).published_at = datetime(2026, 11, 20, 8, 0, tzinfo=timezone.utc)
        db.session.get(Post, article_non_photo["id"]).published_at = datetime(2026, 11, 10, 8, 0, tzinfo=timezone.utc)
        db.session.get(Post, private_article["id"]).published_at = datetime(2025, 6, 1, 8, 0, tzinfo=timezone.utc)
        db.session.commit()

    data = response_data(client.get(ARCHIVE, headers=reader))
    by_id = {item["id"]: item for item in data["items"]}
    assert by_id[article_real["id"]]["photo"]["public_id"] == real_cover["public_id"]
    assert by_id[article_real["id"]]["category"]["name"] == "散步"
    assert by_id[article_non_photo["id"]]["photo"] is None
    assert by_id[published_note["id"]]["photo"]["public_id"] == note_photo["public_id"]
    assert private_article["id"] not in by_id

    plates_2026 = data["year_plates"]["2026"]
    assert [p["entry_id"] for p in plates_2026] == [article_real["id"], published_note["id"]]
    assert plates_2026[0]["location"] == "临江"
    assert "location" not in plates_2026[1]
    assert "2025" not in data["year_plates"]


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
    assert client.get(f"{CATEGORIES}/options").status_code == 401
    assert client.get(f"{CATEGORIES}/options", headers=reader).status_code == 403
    assert client.get(f"{CATEGORIES}/private-topic", headers=reader).status_code == 404
    assert client.get(f"{TAGS}/only-private", headers=reader).status_code == 404

    categories = response_data(client.get(CATEGORIES))
    assert [(item["slug"], item["visible_post_count"]) for item in categories] == [("options", 2)]
    recent = categories[0]["recent_posts"]
    assert [item["id"] for item in recent] == [second["id"], first["id"]]
    assert recent[0]["url"] == "/posts/tagged-current"
    assert all(set(item) == {"id", "title", "url", "published_at"} for item in recent)
    tags = response_data(client.get(TAGS))
    assert [(item["slug"], item["visible_post_count"]) for item in tags] == [("research-notes", 3)]
    assert response_data(client.get(CATEGORIES, headers=author)) == categories
    assert response_data(client.get(TAGS, headers=author)) == tags

    pages = (
        (category_path, [second["id"], first["id"]]),
        (tag_path, [note["id"], second["id"], first["id"]]),
    )
    for path, ordered_ids in pages:
        for page, post_id in enumerate(ordered_ids, 1):
            response = client.get(path, query_string={"page": page, "page_size": 1})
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


def test_category_index_lists_three_newest_readable_articles(client, author, reader):
    category = response_data(client.post(CATEGORIES, headers=author, json={
        "name": "深度学习", "slug": "deep-learning",
    }), 201)
    other = response_data(client.post(CATEGORIES, headers=author, json={"name": "短篇小说", "slug": "fiction"}), 201)
    ids = [create_article(client, author, f"dl-{n}", category_id=category["id"])["id"] for n in range(4)]
    create_article(client, author, "dl-draft", published=False, category_id=category["id"])
    create_article(client, author, "dl-private", visibility="private", category_id=category["id"])
    story = create_article(client, author, "story", category_id=other["id"])

    entries = {item["slug"]: item for item in response_data(client.get(CATEGORIES, headers=reader))}
    assert entries["deep-learning"]["visible_post_count"] == 4
    assert [item["id"] for item in entries["deep-learning"]["recent_posts"]] == ids[::-1][:3]
    assert [item["id"] for item in entries["fiction"]["recent_posts"]] == [story["id"]]


def test_category_index_uses_one_real_photo_from_a_listed_article(client, author, reader):
    tech = response_data(client.post(CATEGORIES, headers=author, json={"name": "笔记", "slug": "tech"}), 201)
    fiction = response_data(client.post(CATEGORIES, headers=author, json={"name": "小说", "slug": "fiction"}), 201)
    old_photo, _ = upload_jpeg(client, author, filename="old-cover.jpg")
    illustration, _ = upload_jpeg(client, author, filename="ink-cover.jpg")
    diagram, _ = upload_jpeg(client, author, filename="notebook-image-1.png")
    unused, _ = upload_jpeg(client, author, filename="bound-only.jpg")
    body_photo, _ = upload_jpeg(client, author, filename="river.jpg")
    cover, _ = upload_jpeg(client, author, filename="window.jpg")
    second_photo, _ = upload_jpeg(client, author, filename="steps.jpg")
    draft_photo, _ = upload_jpeg(client, author, filename="draft.jpg")
    response_data(client.patch(f"{UPLOADS}/manage/media/{illustration['id']}", headers=author,
                               json={"is_illustration": True}))

    create_article(client, author, "older-entry", category_id=tech["id"], cover_media_id=old_photo["id"])
    create_article(client, author, "binding-only", category_id=tech["id"], attach_image_ids=[unused["id"]])
    create_article(client, author, "ink-cover", category_id=tech["id"], cover_media_id=illustration["id"])
    create_article(client, author, "diagram", category_id=tech["id"], cover_media_id=diagram["id"])
    older_story = create_article(
        client, author, "older-story", category_id=fiction["id"],
        body=f"散步。\n\n[[ym-media:{body_photo['id']}]]", attach_image_ids=[body_photo["id"]],
    )
    newest_story = create_article(
        client, author, "newest-story", category_id=fiction["id"], cover_media_id=cover["id"],
        body=f"雨停了。\n\n[[ym-media:{second_photo['id']}]]", attach_image_ids=[second_photo["id"]],
    )
    create_article(client, author, "new-draft", published=False,
                   category_id=fiction["id"], cover_media_id=draft_photo["id"])

    def index_photos(headers):
        entries = response_data(client.get(CATEGORIES, headers=headers))
        return [post for category in entries for post in category["recent_posts"] if "photo" in post]

    selected, = index_photos(reader)
    assert selected["id"] == newest_story["id"]
    assert selected["photo"]["public_id"] == cover["public_id"]
    photo_path = selected["photo"]["thumbnail_path"]
    assert client.get(photo_path).mimetype == "image/webp"

    response_data(client.patch(f"{POSTS}/{newest_story['id']}", headers=author, json={"visibility": "private"}))
    assert client.get(photo_path, headers=reader).status_code == 404
    fallback, = index_photos(reader)
    assert fallback["id"] == older_story["id"]
    assert fallback["photo"]["public_id"] == body_photo["public_id"]
    assert index_photos(author) == [fallback]

    response_data(client.patch(f"{POSTS}/{older_story['id']}", headers=author, json={"visibility": "private"}))
    assert index_photos(reader) == []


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
    expected = [summary_match["id"], first["id"], note["id"]]
    for page, post_id in enumerate(expected, 1):
        response = client.get(SEARCH, headers=reader, query_string={**query, "page_size": 1, "page": page})
        data = response_data(response)
        assert [post["id"] for post in data["posts"]] == [post_id]
        assert [(item["slug"], item["count"]) for item in data["category_facets"]] == [("graphs", 2)]
        assert [(item["slug"], item["count"]) for item in data["tag_facets"]] == [("graph-notes", 3)]
        pagination = response.json["meta"]["pagination"]
        assert pagination["total"] == 3 and pagination["has_next"] == (page < 3)

    full = response_data(client.get(SEARCH, query_string=query))
    assert response_data(client.get(SEARCH, headers=author, query_string=query)) == full
    summary_result, first_result, note_result = full["posts"]
    assert summary_result["content_excerpt"] == "图模型训练摘要"
    assert first_result["url"] == "/posts/graph-start-current"
    assert "location" not in first_result and "body" not in first_result and "author" not in first_result
    assert note_result["url"] == f"/notes/{note['id']}" and note_result["content_excerpt"] == "图模型图例"
    assert response_data(client.get(suggestions_path, query_string=query))["post_titles"] == ["图模型入门"]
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


def test_search_hit_points_at_visible_prose_and_its_section(client, author, reader):
    body = (
        "1. [位置编码](#3-顺序信息)\n\n"
        "```mermaid\nflowchart TB\n  A[位置编码]\n```\n\n"
        "公式 $\\text{位置编码}$ 只是记号。\n\n"
        "## 3. 顺序信息\n\n"
        + "前面铺垫一段很长的话，" * 6
        + "接着把位置编码加到词向量上，模型才知道每个词排在第几位，"
        + "后面还有很长的解释，" * 8
    )
    deep = create_article(client, author, "hit-deep", title="顺序", body=body)
    title_only = create_article(client, author, "hit-title", title="位置编码速记", body="## 一段路\n\n午后散步。")
    note = response_data(client.post(POSTS, headers=author, json={
        "post_type": "note", "body": "早上\n在地铁上想通了位置编码。", "content_format": "plain",
    }), 201)
    client.post(f"{POSTS}/{note['id']}/publish", headers=author, json={})

    posts = response_data(client.get(SEARCH, headers=reader, query_string={"q": " 位置编码 "}))["posts"]
    hits = {post["id"]: post["search_hit"] for post in posts}
    assert hits[title_only["id"]] is None
    deep_hit = hits[deep["id"]]
    assert deep_hit["section"] == "3. 顺序信息"
    assert "位置编码加到词向量上" in deep_hit["text"]
    assert deep_hit["text"].startswith("…") and deep_hit["text"].endswith("…")
    assert len(deep_hit["text"]) < 110
    assert hits[note["id"]] == {"text": "在地铁上想通了位置编码。", "section": None}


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


def test_latest_articles_supports_category_filter_series_short_and_notebook_cover(client, author, reader):
    cat_dl = response_data(client.post(CATEGORIES, headers=author, json={"name": "深度学习", "slug": "deep-learning"}), 201)
    cat_fic = response_data(client.post(CATEGORIES, headers=author, json={"name": "短篇小说", "slug": "fiction"}), 201)
    cat_off = response_data(client.post(CATEGORIES, headers=author, json={"name": "已停用", "slug": "retired"}), 201)
    response_data(client.patch(
        f"{CATEGORIES}/{cat_off['id']}",
        headers=author,
        json={"is_active": False, "reason": "测试停用分类不返回"},
    ))

    # 1. 短文（无封面、单段短句）
    short_post = create_article(
        client, author, "rain-stopped",
        title="雨停了",
        body="关灯以后，还能听见楼下有人在收伞。",
    )

    # 2. Notebook 图表作为封面 → is_notebook_diagram = True
    notebook_fig, _ = upload_jpeg(client, author, filename="notebook-image-2.png")
    part1 = create_article(
        client, author, "att-1",
        published=False,
        title="多头注意力",
        body="多头注意力把同一组输入投射到多个子空间。\n\n第二段展开说明。",
        category_id=cat_dl["id"],
    )
    ink_cover, _ = upload_jpeg(client, author, filename="multi-head-cover.jpg")
    bind_to_post(client, author, ink_cover, part1)
    response_data(client.patch(
        f"{UPLOADS}/manage/media/{ink_cover['id']}",
        headers=author,
        json={"is_illustration": True},
    ))
    part1 = response_data(client.patch(
        f"{POSTS}/{part1['id']}",
        headers=author,
        json={"expected_version": part1["edit_version"], "cover_media_id": ink_cover["id"]},
    ))
    part1 = response_data(client.post(f"{POSTS}/{part1['id']}/publish", headers=author, json={}))

    part2 = create_article(
        client, author, "att-2",
        published=False,
        title="Bahdanau 注意力",
        body="引入注意力机制的 Seq2Seq 模型。\n\n详细推导如下。",
        category_id=cat_dl["id"],
    )
    bind_to_post(client, author, notebook_fig, part2)
    part2 = response_data(client.patch(
        f"{POSTS}/{part2['id']}",
        headers=author,
        json={"expected_version": part2["edit_version"], "cover_media_id": notebook_fig["id"]},
    ))
    part2 = response_data(client.post(f"{POSTS}/{part2['id']}/publish", headers=author, json={}))
    response_data(client.post(
        f"{POSTS}/{part2['id']}/continuation-links",
        headers=author,
        json={"target_post_id": part1["id"]},
    ))

    # 挂一篇未发草稿在连载末尾，验证不泄露进 series
    draft_tail = create_article(
        client, author, "att-draft-3",
        published=False,
        title="未发草稿第三篇",
        body="草稿内容不应出现在读者接口里。",
        category_id=cat_dl["id"],
    )
    response_data(client.post(
        f"{POSTS}/{draft_tail['id']}/continuation-links",
        headers=author,
        json={"target_post_id": part2["id"]},
    ))

    # 3. 另一分类长文（带短摘要但正文长 → is_short 必须为 False）
    novel = create_article(
        client, author, "midnight-rain",
        title="雨停在零点之后",
        summary="一句短摘要。",
        body="这是一篇超过八十字的长篇小说开头，绝对不应该因为作者写了短摘要就被当成一句话换气短文来排版展示。" * 3,
        category_id=cat_fic["id"],
    )

    # 4. 私密文章不计入 total / all_total
    create_article(
        client, author, "secret-diary",
        title="私密记录",
        body="只有作者看得见。",
        visibility="private",
        category_id=cat_fic["id"],
    )

    # 全量读取：按 page_size=2 分页，验证 meta.total / all_total，以及即使 part1 在下一页，part2 也带完整 2 篇 series
    page1_resp = client.get(f"{LATEST}?page_size=2", headers=reader)
    page1 = response_data(page1_resp)
    meta1 = page1_resp.get_json()["meta"]
    assert meta1["total"] == 4
    assert meta1["all_total"] == 4
    assert meta1["next_cursor"] is not None
    assert [item["slug"] for item in page1] == ["midnight-rain", "att-2"]

    novel_item, part2_item = page1
    assert novel_item["is_short"] is False
    assert novel_item["series"] is None
    assert part2_item["cover_media"]["is_notebook_diagram"] is True
    assert part2_item["cover_media"]["is_illustration"] is False
    assert part2_item["series"]["id"] == part1["id"]
    assert [m["slug"] for m in part2_item["series"]["members"]] == ["att-1", "att-2"]
    assert part2_item["series"]["members"][0]["cover_media"]["is_illustration"] is True
    assert part2_item["series"]["members"][0]["cover_media"]["is_notebook_diagram"] is False
    assert part2_item["series"]["members"][1]["cover_media"]["is_notebook_diagram"] is True

    page2_resp = client.get(f"{LATEST}?page_size=2&cursor={meta1['next_cursor']}", headers=reader)
    page2 = response_data(page2_resp)
    assert [item["slug"] for item in page2] == ["att-1", "rain-stopped"]
    assert page2[1]["id"] == short_post["id"]
    assert page2[1]["is_short"] is True

    # 分类筛选与游标域隔离
    dl_resp = client.get(f"{LATEST}?category=deep-learning&page_size=1", headers=reader)
    dl_page1 = response_data(dl_resp)
    dl_meta = dl_resp.get_json()["meta"]
    assert dl_meta["total"] == 2
    assert dl_meta["all_total"] == 4
    assert [item["slug"] for item in dl_page1] == ["att-2"]
    # 把全量游标传给分类筛选应报 422
    assert client.get(
        f"{LATEST}?category=deep-learning&cursor={meta1['next_cursor']}",
        headers=reader,
    ).status_code == 422

    # 停用或不存在的分类返回空列表且保留 all_total
    retired_resp = client.get(f"{LATEST}?category=retired", headers=reader)
    assert response_data(retired_resp) == []
    assert retired_resp.get_json()["meta"]["total"] == 0
    assert retired_resp.get_json()["meta"]["all_total"] == 4


def test_featured_articles_follow_pin_order_and_fill_from_each_latest_list(client, author, reader):
    category_ids = []
    for slug in ("one", "two"):
        category = response_data(client.post(
            CATEGORIES, headers=author, json={"name": slug, "slug": slug},
        ), 201)
        category_ids.append(category["id"])
    posts = [
        create_article(client, author, f"essay-{index}", category_id=category_ids[index % 2])
        for index in range(6)
    ]
    pin_path = f"{POSTS}/me/article-pins"

    def set_pin(index, method=client.put, status=200):
        return response_data(method(f"{pin_path}/{posts[index]['id']}", headers=author), status)

    def featured(*indices, pinned=0, category="", cursor=None):
        params = {"include_featured": 1, "page_size": 1}
        if category:
            params["category"] = category
        if cursor:
            params["cursor"] = cursor
        response = client.get(LATEST, headers=reader, query_string=params)
        data = response_data(response)
        meta = response.get_json()["meta"]
        items = meta["featured_articles"]
        assert [item["id"] for item in items] == [posts[index]["id"] for index in indices]
        assert [item["is_pinned"] for item in items] == [index < pinned for index in range(len(items))]
        assert [item["url"] for item in items] == [f"/posts/essay-{index}" for index in indices]
        return data, meta

    data, meta = featured(5, 4, 3)
    assert data[0]["id"] == posts[5]["id"]
    assert response_data(client.get(pin_path, headers=author)) == []
    assert set_pin(0) == [{"id": posts[0]["id"], "title": "essay-0"}]
    data, _ = featured(0, 5, 4, pinned=1, cursor=meta["next_cursor"])
    assert data[0]["id"] == posts[4]["id"]
    set_pin(2)
    set_pin(1)
    assert [item["id"] for item in set_pin(0)] == [posts[index]["id"] for index in (0, 2, 1)]
    full = client.put(f"{pin_path}/{posts[3]['id']}", headers=author)
    assert full.status_code == 409
    assert full.get_json()["error"]["code"] == "ARTICLE_PIN_LIMIT"

    featured(0, 2, 1, pinned=3)
    featured(0, 2, 4, pinned=2, category="one")
    featured(1, 5, 3, pinned=1, category="two")
    featured(category="unknown")
    latest, = response_data(client.get(f"{LATEST}?page_size=1", headers=reader))
    assert latest["id"] == posts[5]["id"]

    set_pin(2, client.delete)
    set_pin(2, client.delete)
    featured(0, 1, 5, pinned=2)
    set_pin(4)
    featured(0, 1, 4, pinned=3)
    original = response_data(client.get(f"{POSTS}/me/{posts[0]['id']}", headers=author))
    assert original["edit_version"] == posts[0]["edit_version"]
    assert original["updated_at"] == posts[0]["updated_at"]


def test_studio_pins_include_cover_thumbnail_independently_of_post_list(client, author):
    photo, _ = upload_jpeg(client, author)
    post = create_article(client, author, "pinned-cover", cover_media_id=photo["id"])
    path = f"{POSTS}/me/article-pins"
    pins = response_data(client.put(f"{path}/{post['id']}", headers=author))
    assert pins == response_data(client.get(path, headers=author))
    assert pins[0]["cover_media"] == {
        "width": photo["width"],
        "height": photo["height"],
        "manage_thumbnail_path": photo["manage_thumbnail_path"],
    }
    response_data(client.patch(f"{POSTS}/{post['id']}", headers=author, json={"cover_media_id": None}))
    assert "cover_media" not in response_data(client.get(path, headers=author))[0]


def test_article_pins_require_author_and_clear_when_articles_leave_publication(client, author, reader):
    pin_path = f"{POSTS}/me/article-pins"
    public = [
        create_article(client, author, slug, location="不公开的地点")
        for slug in ("pinned-private", "pinned-archive", "pinned-delete")
    ]
    draft = create_article(client, author, "draft-pin", published=False)
    private = create_article(client, author, "private-pin", visibility="private")
    note = response_data(client.post(POSTS, headers=author, json={"post_type": "note", "body": "一则随记"}), 201)
    response_data(client.post(f"{POSTS}/{note['id']}/publish", headers=author, json={}))

    first_path = f"{pin_path}/{public[0]['id']}"
    assert client.get(f"{LATEST}?include_featured=1").status_code == 200
    for method, path in ((client.get, pin_path), (client.put, first_path), (client.delete, first_path)):
        assert method(path).status_code == 401
        assert method(path, headers=reader).status_code == 403
    for invalid in (draft, private, note):
        assert client.put(f"{pin_path}/{invalid['id']}", headers=author).status_code == 422
    for post in public:
        response_data(client.put(f"{pin_path}/{post['id']}", headers=author))

    first = client.get(f"{LATEST}?include_featured=1", headers=reader).get_json()["meta"]["featured_articles"][0]
    assert "location" not in first

    response_data(client.patch(f"{POSTS}/{public[0]['id']}", headers=author, json={"visibility": "private"}))
    response_data(client.post(f"{POSTS}/{public[1]['id']}/archive", headers=author))
    response_data(client.delete(f"{POSTS}/{public[2]['id']}", headers=author))
    assert response_data(client.get(pin_path, headers=author)) == []
    latest = client.get(f"{LATEST}?include_featured=1", headers=reader).get_json()
    assert latest["meta"]["featured_articles"] == []
    assert latest["data"] == []

    response_data(client.patch(f"{POSTS}/{public[0]['id']}", headers=author, json={"visibility": "public"}))
    latest = client.get(f"{LATEST}?include_featured=1", headers=reader).get_json()
    republished, = latest["meta"]["featured_articles"]
    assert republished["id"] == public[0]["id"]
    assert republished["is_pinned"] is False
    response_data(client.put(first_path, headers=author))


def test_latest_articles_real_photo_fallback_and_cover_plates(client, author, reader):
    # 插画与 Notebook 图表不进入 photo 与 meta.cover_plates；正文实拍进入 photo 与 cover_plates 且遵守地点隐私。
    body_photo, _ = upload_jpeg(client, author, filename="lake-snow.jpg", size=(1200, 800))
    ink_cover, _ = upload_jpeg(client, author, filename="ink-cover.jpg", size=(1210, 800))
    hidden_photo, _ = upload_jpeg(client, author, filename="hidden-loc.jpg", size=(1220, 800))
    private_photo, _ = upload_jpeg(client, author, filename="private-only.jpg", size=(1230, 800))

    post_with_body_photo = create_article(
        client, author, "essay-body-photo",
        published=False,
        title="湖岸冬枝",
        body=f"雪落湖岸。\n\n[[ym-media:{body_photo['id']}]]",
        location="西湖断桥",
        show_location=True,
    )
    bind_to_post(client, author, body_photo, post_with_body_photo)
    bind_to_post(client, author, ink_cover, post_with_body_photo)
    response_data(client.patch(
        f"{UPLOADS}/manage/media/{ink_cover['id']}",
        headers=author,
        json={"is_illustration": True},
    ))
    post_with_body_photo = response_data(client.patch(
        f"{POSTS}/{post_with_body_photo['id']}",
        headers=author,
        json={"expected_version": post_with_body_photo["edit_version"], "cover_media_id": ink_cover["id"]},
    ))
    response_data(client.post(f"{POSTS}/{post_with_body_photo['id']}/publish", headers=author, json={}))

    post_hidden_loc = create_article(
        client, author, "essay-hidden-loc",
        published=False,
        title="未公开地点实拍",
        body=f"窗外有风。\n\n[[ym-media:{hidden_photo['id']}]]",
        location="不应泄露的地址",
        show_location=False,
    )
    bind_to_post(client, author, hidden_photo, post_hidden_loc)
    response_data(client.post(f"{POSTS}/{post_hidden_loc['id']}/publish", headers=author, json={}))

    private_post = create_article(
        client, author, "private-photo-post",
        published=False,
        title="仅自己实拍",
        body=f"私密照片。\n\n[[ym-media:{private_photo['id']}]]",
        visibility="private",
    )
    bind_to_post(client, author, private_photo, private_post)
    response_data(client.post(f"{POSTS}/{private_post['id']}/publish", headers=author, json={}))

    resp = client.get(f"{LATEST}?page_size=10&include_featured=1", headers=reader)
    items = response_data(resp)
    meta = resp.get_json()["meta"]
    by_slug = {item["slug"]: item for item in items}

    # 虽封面为旧版插画，但 photo 自动回退到正文真实实拍，绝不返回插画
    assert by_slug["essay-body-photo"]["cover_media"]["is_illustration"] is True
    assert by_slug["essay-body-photo"]["photo"]["id"] == body_photo["id"]
    assert by_slug["essay-hidden-loc"]["photo"]["id"] == hidden_photo["id"]
    assert [item["photo"]["id"] for item in meta["featured_articles"]] == [hidden_photo["id"], body_photo["id"]]

    plates = meta["cover_plates"]
    plate_media_ids = [p["id"] for p in plates]
    assert body_photo["id"] in plate_media_ids
    assert hidden_photo["id"] in plate_media_ids
    assert ink_cover["id"] not in plate_media_ids
    assert private_photo["id"] not in plate_media_ids

    by_plate_id = {p["id"]: p for p in plates}
    assert by_plate_id[body_photo["id"]].get("location") == "西湖断桥"
    assert "location" not in by_plate_id[hidden_photo["id"]]


def test_taxonomy_detail_real_photo_plate_respects_filters_and_privacy(client, author, reader):
    tech = response_data(client.post(CATEGORIES, headers=author, json={"name": "深度学习", "slug": "deep-learning"}), 201)
    fiction = response_data(client.post(CATEGORIES, headers=author, json={"name": "短篇小说", "slug": "fiction"}), 201)

    diagram, _ = upload_jpeg(client, author, filename="notebook-image-1.png", size=(1000, 700))
    illustration, _ = upload_jpeg(client, author, filename="ink-art.jpg", size=(1200, 800))
    unused, _ = upload_jpeg(client, author, filename="unused-bound.jpg", size=(1200, 800))
    body_photo, _ = upload_jpeg(client, author, filename="river-body.jpg", size=(1200, 800))
    cover_photo, _ = upload_jpeg(client, author, filename="window-cover.jpg", size=(1200, 800))
    note_photo, _ = upload_jpeg(client, author, filename="stairwell-note.jpg", size=(900, 1200))
    private_photo, _ = upload_jpeg(client, author, filename="private-shot.jpg", size=(1200, 800))

    response_data(client.patch(
        f"{UPLOADS}/manage/media/{illustration['id']}",
        headers=author,
        json={"is_illustration": True},
    ))

    # 纯技术分类只含 Notebook 图表、插画与未入正文图：详情返回 plate=None
    create_article(client, author, "dl-diagram", category_id=tech["id"], cover_media_id=diagram["id"], tag_names=["纯技术"])
    create_article(client, author, "dl-ink", category_id=tech["id"], cover_media_id=illustration["id"])
    create_article(client, author, "dl-unused", category_id=tech["id"], attach_image_ids=[unused["id"]])

    tech_detail = response_data(client.get(f"{CATEGORIES}/slug/deep-learning"))
    assert tech_detail["plate"] is None

    # 分类与标签详情挑选最新可读实拍（封面优先于正文，排除仅自己与草稿）
    older = create_article(
        client, author, "older-rain",
        category_id=fiction["id"],
        body=f"雨声。\n\n[[ym-media:{body_photo['id']}]]",
        attach_image_ids=[body_photo["id"]],
        tag_names=["雨夜"],
    )
    newest = create_article(
        client, author, "newest-rain",
        category_id=fiction["id"],
        cover_media_id=cover_photo["id"],
        tag_names=["雨夜"],
    )
    create_article(
        client, author, "private-rain",
        category_id=fiction["id"],
        cover_media_id=private_photo["id"],
        visibility="private",
        tag_names=["雨夜"],
    )

    fiction_detail = response_data(client.get(f"{CATEGORIES}/slug/fiction", headers=reader))
    assert fiction_detail["plate"]["post_id"] == newest["id"]
    assert fiction_detail["plate"]["url"] == "/posts/newest-rain"
    assert fiction_detail["plate"]["photo"]["public_id"] == cover_photo["public_id"]
    plate_thumb = fiction_detail["plate"]["photo"]["thumbnail_path"]
    assert client.get(plate_thumb).mimetype == "image/webp"

    # 发布一条带实拍的新随记并打上「雨夜」标签：标签详情优先取最新实拍，且按 post_type 筛选时保持稳定
    note_draft = response_data(client.post(POSTS, headers=author, json={
        "post_type": "note",
        "title": "雨停后的楼梯间",
        "body": "光线透亮起来。",
        "attach_image_ids": [note_photo["id"]],
        "tag_names": ["雨夜"],
    }), 201)
    note = response_data(client.post(f"{POSTS}/{note_draft['id']}/publish", headers=author, json={}))

    tag_slug = response_data(client.get(TAGS, headers=reader))
    rain_slug = next(item["slug"] for item in tag_slug if item["name"] == "雨夜")
    pure_tech_slug = next(item["slug"] for item in tag_slug if item["name"] == "纯技术")

    assert response_data(client.get(f"{TAGS}/{pure_tech_slug}", headers=reader))["plate"] is None

    rain_all = response_data(client.get(f"{TAGS}/{rain_slug}"))
    assert rain_all["plate"]["post_id"] == note["id"]
    assert rain_all["plate"]["post_type"] == "note"
    assert rain_all["plate"]["url"] == f"/notes/{note['id']}"
    assert rain_all["plate"]["photo"]["public_id"] == note_photo["public_id"]

    # 按文章筛选时，左栏主题图版保持稳定不闪烁
    rain_articles = response_data(client.get(f"{TAGS}/{rain_slug}?post_type=article", headers=reader))
    assert rain_articles["plate"]["photo"]["public_id"] == note_photo["public_id"]

    # 将最新分类文章改为仅自己后，分类详情自动回退到较早的正文实拍
    response_data(client.patch(f"{POSTS}/{newest['id']}", headers=author, json={"visibility": "private"}))
    fallback = response_data(client.get(f"{CATEGORIES}/slug/fiction", headers=reader))
    assert fallback["plate"]["post_id"] == older["id"]
    assert fallback["plate"]["photo"]["public_id"] == body_photo["public_id"]


def test_continuation_source_preview_metadata_and_photo_filters(client, author, reader):
    dl = response_data(client.post(CATEGORIES, headers=author, json={"name": "深度学习", "slug": "dl-notes"}), 201)
    retired = response_data(client.post(CATEGORIES, headers=author, json={"name": "旧分类", "slug": "old-cat"}), 201)

    diagram, _ = upload_jpeg(client, author, filename="notebook-image-1.png", size=(1000, 700))
    illustration, _ = upload_jpeg(client, author, filename="ink-cover.jpg", size=(1200, 800))
    unused, _ = upload_jpeg(client, author, filename="unused-source.jpg", size=(1200, 800))
    real_photo, _ = upload_jpeg(client, author, filename="river-source.jpg", size=(1200, 800))
    response_data(client.patch(
        f"{UPLOADS}/manage/media/{illustration['id']}",
        headers=author,
        json={"is_illustration": True},
    ))

    # 原帖只有插画封面、Notebook 图表和未入正文图时，source.photo 为 None，仍提供分类与阅读时长
    tech_source = create_article(
        client, author, "transformer-notes",
        title="Transformer",
        body=f"多头自注意力把输入拆成几组并行子空间。\n\n[[ym-media:{diagram['id']}]]",
        category_id=dl["id"],
        cover_media_id=illustration["id"],
        attach_image_ids=[diagram["id"], unused["id"]],
    )
    follow_tech = create_article(
        client, author, "transformer-reflection",
        title="随想",
        body="至此算是把动手学深度学习过了一遍。",
    )
    response_data(client.post(
        f"{POSTS}/{follow_tech['id']}/continuation-links",
        headers=author,
        json={"target_post_id": tech_source["id"]},
    ))

    tech_detail = response_data(article_detail(client, "transformer-reflection", reader))
    source_info = tech_detail["continuation"]["source"]
    assert source_info["state"] == "available"
    assert source_info["title"] == "Transformer"
    assert source_info["category"] == {"id": dl["id"], "name": "深度学习", "slug": "dl-notes"}
    assert source_info["reading_minutes"] >= 1
    assert source_info["photo"] is None

    # 原帖带正文实拍且分类随后停用时，source.photo 返回可读实拍图，停用分类不泄露
    photo_source = create_article(
        client, author, "river-walk-source",
        title="沿河走了一趟",
        body=f"傍晚的河风很轻。\n\n[[ym-media:{real_photo['id']}]]",
        category_id=retired["id"],
        attach_image_ids=[real_photo["id"]],
    )
    response_data(client.patch(
        f"{CATEGORIES}/{retired['id']}",
        headers=author,
        json={"is_active": False, "reason": "停用分类不在原帖预览暴露"},
    ))
    follow_photo = create_article(
        client, author, "river-walk-follow",
        title="第二天再去看河",
        body="水色和昨天完全不一样。",
    )
    response_data(client.post(
        f"{POSTS}/{follow_photo['id']}/continuation-links",
        headers=author,
        json={"target_post_id": photo_source["id"]},
    ))

    photo_detail = response_data(article_detail(client, "river-walk-follow", reader))
    photo_source_info = photo_detail["continuation"]["source"]
    assert photo_source_info["category"] is None
    assert photo_source_info["photo"]["public_id"] == real_photo["public_id"]
    thumb_path = photo_source_info["photo"]["thumbnail_path"]
    assert client.get(thumb_path).mimetype == "image/webp"

    # 软删原帖后只返回 unavailable，不泄露任何扩展字段
    response_data(client.delete(f"{POSTS}/{photo_source['id']}", headers=author))
    missing_detail = response_data(article_detail(client, "river-walk-follow", reader))
    assert missing_detail["continuation"]["source"] == {"state": "unavailable"}


def test_home_contents_gives_guests_counts_and_dates_only(app, client, author):
    contents_path = f"{API}/home/contents"
    assert response_data(client.get(contents_path)) == {
        "articles": {"count": 0, "latest_at": None},
        "notes": {"count": 0, "latest_at": None},
        "photos": {"count": 0},
        "archive": {"first_at": None},
    }

    photo, _ = upload_jpeg(client, author)
    illustration, _ = upload_jpeg(client, author)
    response_data(client.patch(f"{UPLOADS}/manage/media/{illustration['id']}", headers=author,
                               json={"is_illustration": True}))
    early = create_article(client, author, "home-early", cover_media_id=photo["id"])["id"]
    late = create_article(client, author, "home-late", title="访客首页不该出现的标题")["id"]
    create_article(client, author, "home-draft", published=False)
    create_article(client, author, "home-private", visibility="private")
    note_draft = response_data(client.post(POSTS, headers=author, json={
        "post_type": "note", "body": "河边", "occurred_at": "2026-03-01T09:00:00+08:00",
        "attach_image_ids": [illustration["id"]],
    }), 201)
    response_data(client.post(f"{POSTS}/{note_draft['id']}/publish", headers=author, json={}))
    with app.app_context():
        for post_id, timestamp in {early: "2026-01-02T00:00:00Z", late: "2026-04-05T00:00:00Z"}.items():
            db.session.get(Post, post_id).published_at = datetime.fromisoformat(timestamp)
        db.session.commit()

    response = client.get(contents_path)
    assert response_data(response) == {
        "articles": {"count": 2, "latest_at": "2026-04-05T00:00:00Z"},
        "notes": {"count": 1, "latest_at": "2026-03-01T01:00:00Z"},
        "photos": {"count": 1},
        "archive": {"first_at": "2026-01-02T00:00:00Z"},
    }
    body = response.get_data(as_text=True)
    assert "访客首页不该出现的标题" not in body and "home-late" not in body


def test_studio_delete_receipt_restores_pin_and_cannot_be_replayed(client, author, reader, monkeypatch):
    article = create_article(client, author, "undo-first")
    second = create_article(client, author, "undo-second")
    edit = f"{POSTS}/{article['id']}"
    undo = f"{edit}/undo-delete"
    pins = f"{POSTS}/me/article-pins"
    for post in [article, second]:
        response_data(client.put(f"{pins}/{post['id']}", headers=author))
    previous = response_data(client.get(pins, headers=author))
    assert client.delete(edit, headers=author, json={"expected_version": 999}).status_code == 409
    token = response_data(client.delete(edit, headers=author, json={"expected_version": article["edit_version"]}))
    assert client.get(f"{POSTS}/slug/undo-first").status_code == 404
    assert response_data(client.get(pins, headers=author)) == previous[1:]
    assert client.post(undo, json=token).status_code == 401
    assert client.post(undo, headers=reader, json=token).status_code == 403
    assert client.post(f"{POSTS}/{second['id']}/undo-delete", headers=author, json=token).status_code == 404
    assert client.post(undo, headers=author, json={"undo_token": "invalid"}).status_code == 409
    restored = response_data(client.post(undo, headers=author, json=token))
    assert restored["edit_version"] > article["edit_version"]
    assert response_data(client.get(pins, headers=author)) == previous
    assert client.get(f"{POSTS}/slug/undo-first").status_code == 200
    token2 = response_data(client.delete(edit, headers=author))
    assert client.post(undo, headers=author, json=token).status_code == 409
    from itsdangerous import TimestampSigner
    timestamp = TimestampSigner.get_timestamp
    monkeypatch.setattr(TimestampSigner, "get_timestamp", lambda self: timestamp(self) + 30)
    assert client.post(undo, headers=author, json=token2).status_code == 409
    assert client.get(f"{POSTS}/slug/undo-first").status_code == 404


def test_studio_undo_draft_and_private_series(client, author):
    first = create_article(client, author, "undo-series")
    source = f"{POSTS}/{first['id']}"
    draft = response_data(client.post(f"{source}/continuations", headers=author), 201)
    edit = f"{POSTS}/{draft['id']}"
    token = response_data(client.delete(edit, headers=author))
    response_data(client.post(f"{edit}/undo-delete", headers=author, json=token))
    assert response_data(client.post(f"{source}/continuations", headers=author))["id"] == draft["id"]
    second = create_article(client, author, "undo-next")
    response_data(client.post(f"{POSTS}/{second['id']}/continuation-links", headers=author,
                              json={"target_post_id": first["id"]}))
    fields = {"expected_version": first["edit_version"], "sync_chain_visibility": True, "visibility": "private"}
    assert client.patch(source, headers=author, json={**fields, "expected_chain_ids": []}).status_code == 409
    token = response_data(client.delete(source, headers=author))
    response_data(client.patch(f"{POSTS}/{second['id']}", headers=author, json={"visibility": "private"}))
    result = response_data(client.post(f"{source}/undo-delete", headers=author, json=token))
    assert result["warnings"]
    assert client.get(f"{POSTS}/slug/undo-series").status_code == 404
    assert response_data(client.get(f"{POSTS}/me/{first['id']}", headers=author))["visibility"] == "private"


@pytest.mark.parametrize("kind", ["article", "note"])
def test_draft_cut_snapshot_and_restore_only_body(client, author, reader, kind):
    original = "原文。" * 500
    post = response_data(client.post(POSTS, headers=author, json={
        "post_type": kind, "body": original, "title": "旧标题",
    }), 201)
    edit = f"{POSTS}/{post['id']}/autosave"
    history = f"{POSTS}/me/{post['id']}/revisions"

    def save(post, **changes):
        return response_data(client.patch(edit, headers=author, json={"expected_version": post["edit_version"], **changes}))

    post = save(post, body=original + "。")
    assert response_data(client.get(history, headers=author)) == []
    before = post
    post = save(post, body="保留。" * 200)
    post = save(post, body="保留。" * 90)
    post = save(post, body="保留。", title="新标题", visibility="private")
    revision, = response_data(client.get(history, headers=author))
    assert revision["draft_body"] and revision["source_edit_version"] == before["edit_version"]
    path = f"{history}/{revision['id']}"
    assert client.get(path, headers=reader).status_code == 403
    assert client.get(path).status_code == 401
    assert client.post(f"{path}/restore", headers=author, json={"expected_version": 1}).status_code == 409
    data = response_data(client.post(f"{path}/restore", headers=author, json={"expected_version": post["edit_version"]}))
    assert data["post"]["body"] == before["body"]
    assert data["post"]["title"] == "新标题"
    assert data["post"]["status"] == "draft" and data["post"]["visibility"] == "private"
    backup, old = response_data(client.get(history, headers=author))
    assert old == revision and backup["reason"] == "restore"
    assert response_data(client.get(f"{history}/{backup['id']}", headers=author))["snapshot"]["body"] == "保留。"


def test_draft_snapshots_bounded_and_transactional(client, author):
    original = "段" * 1000
    post = create_article(client, author, "cuts", body=original, published=False)
    edit = f"{POSTS}/{post['id']}"
    history = f"{POSTS}/me/{post['id']}/revisions"
    invalid = {"expected_version": post["edit_version"], "body": "短稿", "show_location": 1}
    assert client.patch(edit, headers=author, json=invalid).status_code == 422
    assert response_data(client.get(history, headers=author)) == []
    for i in range(12):
        for body in ("短稿", original + str(i)):
            post = response_data(client.patch(edit, headers=author, json={
                "expected_version": post["edit_version"], "body": body,
            }))
    assert len(response_data(client.get(history, headers=author))) == 10
    post = response_data(client.post(f"{edit}/publish", headers=author, json={
        "expected_version": post["edit_version"], "body": "发表正文",
    }))
    snapshots = response_data(client.get(history, headers=author))
    assert len(snapshots) == 10
    assert snapshots[0]["draft_body"] and snapshots[0]["source_edit_version"] < post["edit_version"]


def test_empty_draft_backup_cannot_erase_a_published_article(client, author):
    original = "正文。" * 100
    draft = create_article(client, author, "draft-backup", body=original, published=False)
    edit = f"{POSTS}/{draft['id']}"
    history = f"{POSTS}/me/{draft['id']}/revisions"
    empty = response_data(client.patch(f"{edit}/autosave", headers=author, json={
        "expected_version": draft["edit_version"], "body": None,
    }))
    snapshot, = response_data(client.get(history, headers=author))
    response_data(client.post(f"{history}/{snapshot['id']}/restore", headers=author,
                              json={"expected_version": empty["edit_version"]}))
    backup, _ = response_data(client.get(history, headers=author))
    published = response_data(client.post(f"{edit}/publish", headers=author, json={}))
    refused = client.post(f"{history}/{backup['id']}/restore", headers=author,
                          json={"expected_version": published["edit_version"]})
    assert refused.status_code == 422
    assert response_data(client.get(f"{POSTS}/me/{draft['id']}", headers=author))["body"] == original


def test_article_alt_text_follows_save_version_and_image_ownership(client, author, reader):
    image, _ = upload_jpeg(client, author)
    key = str(image["id"])
    post = create_article(client, author, "alt-draft", published=False, cover_media_id=image["id"],
                          image_alt_texts={key: " 初稿题图 "})
    assert post["cover_media"]["alt_text"] == "初稿题图"
    edit = f"{POSTS}/{post['id']}"
    post = response_data(client.patch(f"{edit}/autosave", headers=author, json={
        "expected_version": post["edit_version"], "image_alt_texts": {key: "原说明"},
    }))
    response_data(client.post(f"{edit}/publish", headers=author, json={"expected_version": post["edit_version"]}))
    current = response_data(client.get(f"{POSTS}/me/{post['id']}", headers=author))
    payload = {"image_alt_texts": {key: "河边的台阶"}}
    assert client.patch(edit, headers=reader, json=payload).status_code == 403
    other = create_article(client, author, "other-alt")
    assert client.patch(f"{POSTS}/{other['id']}", headers=author, json=payload).status_code == 404
    assert client.patch(edit, headers=author, json={**payload, "expected_version": 1}).status_code == 409
    assert client.patch(edit, headers=author, json={"image_alt_texts": {key: "长" * 301}}).status_code == 422
    assert response_data(client.get(f"{POSTS}/slug/alt-draft"))["cover_media"]["alt_text"] == "原说明"
    saved = response_data(client.patch(edit, headers=author, json={**payload, "expected_version": current["edit_version"]}))
    assert response_data(client.get(f"{POSTS}/slug/alt-draft"))["cover_media"]["alt_text"] == "河边的台阶"
    history = f"{POSTS}/me/{post['id']}/revisions"
    revision, = response_data(client.get(history, headers=author))
    assert revision["changed_fields"] == ["image_alt_texts"]
    snapshot = response_data(client.get(f"{history}/{revision['id']}", headers=author))["snapshot"]
    assert snapshot["bound_media"][0]["alt_text"] == "原说明"
    restored = response_data(client.post(f"{history}/{revision['id']}/restore", headers=author,
                                         json={"expected_version": saved["edit_version"]}))
    assert restored["post"]["cover_media"]["alt_text"] == "原说明"


def test_markdown_render_cache_isolates_callers_and_modes(monkeypatch):
    import markdown as md_lib
    from app.common.markdown import clear_markdown_cache, plain_text_from_html, render_safe_markdown_document

    clear_markdown_cache()
    builds = 0
    real_markdown = md_lib.Markdown

    def counting_markdown(*args, **kwargs):
        nonlocal builds
        builds += 1
        return real_markdown(*args, **kwargs)

    monkeypatch.setattr(md_lib, "Markdown", counting_markdown)
    source = "## 第一节\n\n第一行\n第二行"
    first = render_safe_markdown_document(source)
    first["outline"].append({"id": "mutated", "level": 2, "label": "polluted"})
    second = render_safe_markdown_document(source)
    assert builds == 1
    assert second["html"] == first["html"]
    assert [item["label"] for item in second["outline"]] == ["第一节"]

    with_breaks = render_safe_markdown_document(source, preserve_line_breaks=True)
    assert builds == 2
    assert "<br" in with_breaks["html"]
    assert render_safe_markdown_document(source, preserve_line_breaks=True)["html"] == with_breaks["html"]
    assert builds == 2
    assert plain_text_from_html(second["html"]) == "第一行 第二行"


def test_latest_omits_cover_plates_without_include_featured(client, author):
    photo, _ = upload_jpeg(client, author, filename="home-check.jpg", size=(1200, 800))
    create_article(client, author, "home-check-post", cover_media_id=photo["id"])
    compact_meta = client.get(f"{LATEST}?page_size=1").get_json()["meta"]
    assert "cover_plates" not in compact_meta
    featured_meta = client.get(f"{LATEST}?page_size=1&include_featured=1").get_json()["meta"]
    assert len(featured_meta["cover_plates"]) == 1


def test_public_image_etag_304_respects_revocation_and_exempts_rate_limit(app, client, author, monkeypatch):
    photo, _ = upload_jpeg(client, author, filename="etag-photo.jpg", size=(1600, 1200))
    small, _ = upload_jpeg(client, author, filename="etag-small.jpg", size=(1200, 800))
    post = create_article(client, author, "etag-article", cover_media_id=photo["id"])
    create_article(client, author, "etag-small-article", cover_media_id=small["id"])

    for path in (
        f"{UPLOADS}/images/{photo['public_id']}/thumbnail",
        f"{UPLOADS}/images/{photo['public_id']}/medium",
        f"{UPLOADS}/images/{small['public_id']}/medium",
        f"{UPLOADS}/images/{photo['public_id']}",
    ):
        first = client.get(path)
        assert first.status_code == 200
        assert first.headers["Cache-Control"] == "private, no-cache"
        assert "Authorization" in first.headers.get("Vary", "")
        assert "X-RateLimit-Remaining" not in first.headers
        etag = first.headers.get("ETag")
        assert etag

        with app.app_context():
            storage = get_storage()
            monkeypatch.setattr(storage, "open_if_exists", lambda _key: (_ for _ in ()).throw(AssertionError("should not read storage on 304")))
            cached = client.get(path, headers={"If-None-Match": etag})
        assert cached.status_code == 304
        assert cached.data == b""
        assert cached.headers["ETag"] == etag
        assert cached.headers["Cache-Control"] == "private, no-cache"
        monkeypatch.undo()

        authed = client.get(path, headers=author)
        assert authed.status_code == 200
        assert authed.headers["Cache-Control"] == "private, no-store"
        assert "ETag" not in authed.headers

    # 撤回公开后，即使携带先前有效的 ETag 也必须立刻返回 404，不泄露旧图。
    saved = response_data(client.get(f"{POSTS}/me/{post['id']}", headers=author))
    response_data(client.patch(
        f"{POSTS}/{post['id']}", headers=author,
        json={"expected_version": saved["edit_version"], "visibility": "private"},
    ))
    for suffix in ("", "/medium", "/thumbnail"):
        revoked = client.get(f"{UPLOADS}/images/{photo['public_id']}{suffix}", headers={"If-None-Match": etag})
        assert revoked.status_code == 404
        assert revoked.headers["Cache-Control"] == "private, no-store"


def test_document_head_emits_modulepreload_and_home_imagesrcset(app, client, tmp_path):
    dist = tmp_path / "dist-preload"
    (dist / ".vite").mkdir(parents=True)
    (dist / "index.html").write_text(
        '<!doctype html><html><head><title>映墨</title>'
        '<script nonce="__YINGMO_THEME_NONCE__"></script>'
        '<script type="module" crossorigin src="/assets/index-qa.js"></script>'
        '</head><body><div id="root"></div></body></html>',
        encoding="utf-8",
    )
    (dist / ".vite" / "manifest.json").write_text(
        '{'
        '"index.html": {"file": "assets/index-qa.js", "isEntry": true},'
        '"_shared.js": {"file": "assets/shared-qa.js"},'
        '"src/pages/WelcomePage.jsx": {"file": "assets/WelcomePage-qa.js", "css": ["assets/WelcomePage-qa.css"], "isDynamicEntry": true, "imports": ["index.html", "_shared.js"]},'
        '"src/pages/PostsPage.jsx": {"file": "assets/PostsPage-qa.js", "css": ["assets/PostsPage-qa.css"], "isDynamicEntry": true, "imports": ["index.html"]},'
        '"src/assets/home/west-lake-2400.webp": {"file": "assets/west-lake-2400-qa.webp"},'
        '"src/assets/home/west-lake-1600.webp": {"file": "assets/west-lake-1600-qa.webp"},'
        '"src/assets/home/west-lake-portrait.webp": {"file": "assets/west-lake-portrait-qa.webp"}'
        '}',
        encoding="utf-8",
    )
    app.config["WEB_DIST_DIR"] = dist

    home_html = client.get("/").get_data(as_text=True)
    assert '<link rel="preload" as="style" crossorigin href="/assets/WelcomePage-qa.css">' in home_html
    assert '<link rel="modulepreload" crossorigin href="/assets/WelcomePage-qa.js">' in home_html
    assert '<link rel="modulepreload" crossorigin href="/assets/shared-qa.js">' in home_html
    assert 'href="/assets/index-qa.js"' not in home_html
    assert home_html.count('rel="preload" as="image"') == 2
    assert 'href="/assets/west-lake-portrait-qa.webp" media="(max-aspect-ratio: 2/3)"' in home_html
    assert 'href="/assets/west-lake-2400-qa.webp" media="not all and (max-aspect-ratio: 2/3)"' in home_html
    assert 'imagesrcset="/assets/west-lake-1600-qa.webp 1600w, /assets/west-lake-2400-qa.webp 2400w"' in home_html
    assert 'imagesizes="100vw"' in home_html

    posts_html = client.get("/posts").get_data(as_text=True)
    assert '<link rel="preload" as="style" crossorigin href="/assets/PostsPage-qa.css">' in posts_html
    assert '<link rel="modulepreload" crossorigin href="/assets/PostsPage-qa.js">' in posts_html
    assert "west-lake-" not in posts_html


def test_share_jpeg_cache_avoids_reencoding_and_respects_revocation(client, author, monkeypatch):
    from app import share_preview

    share_preview.clear_share_jpeg_cache()
    calls = 0
    real_encode = share_preview._encode_share_jpeg

    def counting_encode(source, variant):
        nonlocal calls
        calls += 1
        return real_encode(source, variant)

    monkeypatch.setattr(share_preview, "_encode_share_jpeg", counting_encode)
    assert client.get(f"{API}/share/home/wide.jpg").status_code == 200
    assert client.get(f"{API}/share/home/wide.jpg").status_code == 200
    assert calls == 1

    photo, _ = upload_jpeg(client, author, filename="share-cache.jpg", size=(1200, 800))
    post = create_article(client, author, "share-cache-post", cover_media_id=photo["id"])
    cover_url = f"{API}/share/covers/{photo['public_id']}/square.jpg"
    first = client.get(cover_url)
    second = client.get(cover_url)
    assert first.status_code == 200 and second.status_code == 200
    assert second.headers["Cache-Control"] == "private, no-store"
    assert calls == 2

    saved = response_data(client.get(f"{POSTS}/me/{post['id']}", headers=author))
    response_data(client.patch(
        f"{POSTS}/{post['id']}", headers=author,
        json={"expected_version": saved["edit_version"], "visibility": "private"},
    ))
    assert client.get(cover_url).status_code == 404


def test_search_runs_single_like_scan_and_preserves_facets(app, client, author):
    from sqlalchemy import event

    cat = response_data(client.post(CATEGORIES, headers=author, json={"name": "系统", "slug": "sys"}), 201)
    create_article(
        client, author, "search-opt-1", title="缓存笔记", body="讨论条件缓存策略。",
        category_id=cat["id"], tag_names=["缓存", "性能"],
    )
    create_article(
        client, author, "search-opt-2", title="索引记录", body="补充条件缓存与索引。",
        category_id=cat["id"], tag_names=["缓存"],
    )
    note = response_data(client.post(POSTS, headers=author, json={
        "post_type": "note", "body": "一条提到条件缓存的随记。", "tag_names": ["性能"],
    }), 201)
    response_data(client.post(f"{POSTS}/{note['id']}/publish", headers=author, json={}))

    like_queries = []

    def track(_conn, _cursor, statement, _params, _ctx, _execmany):
        if "LIKE" in statement.upper():
            like_queries.append(statement)

    with app.app_context():
        event.listen(db.engine, "before_cursor_execute", track)
        try:
            resp = client.get(f"{API}/search?q=条件缓存")
        finally:
            event.remove(db.engine, "before_cursor_execute", track)

    assert resp.status_code == 200
    assert len(like_queries) == 1
    payload = resp.get_json()
    assert payload["meta"]["pagination"]["total"] == 3
    assert len(payload["data"]["posts"]) == 3
    assert payload["data"]["category_facets"] == [{"id": cat["id"], "name": "系统", "slug": "sys", "count": 2}]
    assert {item["name"]: item["count"] for item in payload["data"]["tag_facets"]} == {"缓存": 2, "性能": 2}


def test_archive_year_plates_prefers_distinct_posts_and_falls_back(app, client, author):
    from datetime import datetime, timezone

    p1a, _ = upload_jpeg(client, author, filename="y26-1a.jpg", size=(1200, 800))
    p1b, _ = upload_jpeg(client, author, filename="y26-1b.jpg", size=(1200, 800))
    p2a, _ = upload_jpeg(client, author, filename="y26-2a.jpg", size=(1200, 800))
    p3a, _ = upload_jpeg(client, author, filename="y25-1a.jpg", size=(1200, 800))
    p3b, _ = upload_jpeg(client, author, filename="y25-1b.jpg", size=(1200, 800))
    p3c, _ = upload_jpeg(client, author, filename="y25-1c.jpg", size=(1200, 800))

    post_26_a = create_article(
        client, author, "y26-a", cover_media_id=p1a["id"], attach_image_ids=[p1b["id"]],
        body=f"图 [[ym-media:{p1b['id']}]]",
    )
    post_26_b = create_article(client, author, "y26-b", cover_media_id=p2a["id"], body="单图")
    post_25 = create_article(
        client, author, "y25-only", cover_media_id=p3a["id"], attach_image_ids=[p3b["id"], p3c["id"]],
        body=f"两张 [[ym-media:{p3b['id']}]] [[ym-media:{p3c['id']}]]",
    )
    with app.app_context():
        db.session.get(Post, post_26_a["id"]).published_at = datetime(2026, 6, 2, tzinfo=timezone.utc)
        db.session.get(Post, post_26_b["id"]).published_at = datetime(2026, 5, 1, tzinfo=timezone.utc)
        db.session.get(Post, post_25["id"]).published_at = datetime(2025, 8, 15, tzinfo=timezone.utc)
        db.session.commit()

    plates = response_data(client.get(f"{API}/archive"))["year_plates"]
    assert [item["photo"]["id"] for item in plates["2026"]] == [p1a["id"], p2a["id"]]
    assert [item["photo"]["id"] for item in plates["2025"]] == [p3a["id"], p3b["id"]]


# ---------- 文章附件（D-179） ----------

def upload_file(client, headers, content=b"%PDF-1.4\n%test\n", filename="论文.pdf"):
    return client.post(
        f"{UPLOADS}/files", headers=headers,
        data={"file": (BytesIO(content), filename)}, content_type="multipart/form-data",
    )


def test_article_attachments_follow_the_body_and_the_article(client, author, reader):
    pdf = response_data(upload_file(client, author), 201)
    table = response_data(upload_file(client, author, b"col\n1\n", "数据.csv"), 201)
    in_code = response_data(upload_file(client, author, b"x", "code.txt"), 201)
    assert pdf["mime_type"] == "application/pdf" and pdf["opens_inline"] is True
    assert table["opens_inline"] is False and table["filename"] == "数据.csv"

    # 还没写进任何一篇：只有作者能取
    assert client.get(pdf["path"]).status_code == 404
    assert client.get(pdf["path"], headers=reader).status_code == 404
    assert client.get(pdf["path"], headers=author).status_code == 200

    body = (
        f"论文附在这里：\n\n[[ym-file:{pdf['id']}]]\n\n数据 [[ym-file:{table['id']}]] 一并附上。\n\n"
        f"占位符这样写：\n\n```text\n[[ym-file:{in_code['id']}]]\n```"
    )
    post = create_article(client, author, "with-files", published=False, body=body)
    for item in (pdf, table):
        assert client.get(item["path"]).status_code == 404
    studio = response_data(client.get(f"{POSTS}/me/{post['id']}", headers=author))
    assert {item["id"] for item in studio["attachments"]} == {pdf["id"], table["id"], in_code["id"]}
    response_data(client.post(f"{POSTS}/{post['id']}/publish", headers=author, json={}))

    detail = response_data(client.get(f"{POSTS}/slug/with-files"))
    assert [item["id"] for item in detail["attachments"]] == [pdf["id"], table["id"]]
    assert f'<a data-file-id="{pdf["id"]}"></a>' in detail["rendered_html"]
    assert "post_id" not in detail["attachments"][0]

    opened = client.get(pdf["path"])
    assert opened.status_code == 200 and opened.data.startswith(b"%PDF-")
    assert opened.mimetype == "application/pdf"
    assert opened.headers["Content-Disposition"].startswith("inline")
    assert client.get(pdf["path"], headers={"If-None-Match": opened.headers["ETag"]}).status_code == 304
    saved = client.get(table["path"], headers=reader)
    assert saved.status_code == 200 and saved.data == b"col\n1\n"
    assert saved.mimetype == "application/octet-stream"
    assert saved.headers["Content-Disposition"].startswith("attachment")
    assert "filename*=UTF-8''" in saved.headers["Content-Disposition"]
    assert "sandbox" in saved.headers["Content-Security-Policy"]
    assert client.get(in_code["path"]).status_code == 404

    # 改成仅自己，读者就取不到；改回公开又能取
    edit = f"{POSTS}/{post['id']}"
    response_data(client.patch(edit, headers=author, json={"visibility": "private"}))
    assert client.get(pdf["path"]).status_code == 404
    assert client.get(pdf["path"], headers=reader).status_code == 404
    response_data(client.patch(edit, headers=author, json={"visibility": "public"}))
    assert client.get(pdf["path"]).status_code == 200

    # 从正文删掉，立刻取不到；恢复修订时跟着正文回来
    edited = response_data(client.patch(edit, headers=author, json={"body": "只剩文字。"}))
    assert client.get(pdf["path"]).status_code == 404
    assert response_data(client.get(f"{POSTS}/slug/with-files"))["attachments"] == []
    revisions_url = f"{POSTS}/me/{post['id']}/revisions"
    revision = next(item for item in response_data(client.get(revisions_url, headers=author))
                    if "body" in item["changed_fields"])
    response_data(client.post(
        f"{revisions_url}/{revision['id']}/restore", headers=author,
        json={"expected_version": edited["edit_version"]},
    ))
    assert client.get(pdf["path"]).status_code == 200

    # 已经归到这一篇的附件，写进另一篇也不会在那一篇公开
    create_article(client, author, "borrow", body=f"借用：[[ym-file:{table['id']}]]")
    assert response_data(client.get(f"{POSTS}/slug/borrow"))["attachments"] == []


def test_attachment_uploads_are_author_only_and_never_served_as_pages(app, client, author, reader):
    assert client.post(f"{UPLOADS}/files").status_code == 401
    assert upload_file(client, reader).status_code == 403

    photo = BytesIO()
    Image.new("RGB", (4, 4)).save(photo, "JPEG")
    refused = upload_file(client, author, photo.getvalue(), "walk.jpg")
    assert refused.status_code == 422 and "插入图片" in refused.get_json()["error"]["message"]
    assert upload_file(client, author, b"", "empty.txt").status_code == 422

    page = response_data(upload_file(client, author, b"<script>alert(1)</script>", "../../evil.html"), 201)
    assert page["filename"] == "evil.html"
    served = client.get(page["path"], headers=author)
    assert served.mimetype == "application/octet-stream"
    assert served.headers["Content-Disposition"].startswith("attachment")
    named_pdf = response_data(upload_file(client, author, b"not a pdf", "fake.pdf"), 201)
    assert named_pdf["opens_inline"] is False and named_pdf["mime_type"] == "application/octet-stream"

    export = client.get(f"{API}/data/export", headers=author)
    assert export.status_code == 200
    with ZipFile(BytesIO(export.data)) as bundle:
        listed = json.loads(bundle.read("attachments.json"))
        exported = next(item for item in listed if item["id"] == page["id"])
        assert bundle.read(exported["archive_path"]) == b"<script>alert(1)</script>"

    # 附件接口单独放宽请求体，其余接口仍按全站上限
    app.config.update(MAX_CONTENT_LENGTH=2048, FILE_MAX_BYTES=8192)
    assert upload_file(client, author, b"a" * 4096, "data.bin").status_code == 201
    too_large = upload_file(client, author, b"a" * 8193, "data.bin")
    assert too_large.status_code == 413 and "8 KB" in too_large.get_json()["error"]["message"]


def test_stored_files_are_sent_in_pieces(app, client, author, monkeypatch):
    """取图与下载边读边发，不整份读进内存（D-188）。"""
    content = b"%PDF-1.4\n" + bytes(range(256)) * 400
    pdf = response_data(upload_file(client, author, content), 201)
    photo, _ = upload_jpeg(client, author, filename="pieces.jpg", size=(1600, 1200))
    create_article(client, author, "pieces", cover_media_id=photo["id"], body=f"[[ym-file:{pdf['id']}]]")
    image = f"{UPLOADS}/images/{photo['public_id']}"
    manage = f"{UPLOADS}/manage/images/{photo['public_id']}"
    with app.app_context():
        storage = get_storage()
        media = db.session.get(Media, photo["id"])
        stored = {
            pdf["path"]: content,
            image: storage.read(media.display_key),
            f"{image}/medium": storage.read(media.medium_key),
            f"{image}/thumbnail": storage.read(media.thumbnail_key),
            manage: storage.read(media.storage_key),
            f"{manage}/display": storage.read(media.display_key),
            f"{manage}/thumbnail": storage.read(media.thumbnail_key),
            f"{manage}/original": storage.read(media.storage_key),
        }

    opened = []
    open_file = storage.open_if_exists

    def remember(key):
        found = open_file(key)
        opened.append(found[0])
        return found

    def whole_file(_key):
        raise AssertionError("should not load the whole file")

    monkeypatch.setattr(storage, "open_if_exists", remember)
    monkeypatch.setattr(storage, "read", whole_file)
    monkeypatch.setattr(storage, "read_if_exists", whole_file)
    for path, expected in stored.items():
        headers = author if "/manage/" in path else {}
        with client.get(path, headers=headers) as response:
            assert response.status_code == 200
            assert response.headers["Content-Length"] == str(len(expected))
            pieces = list(response.iter_encoded())
        assert b"".join(pieces) == expected
        assert max(map(len, pieces)) <= 8192
        # 中途断开与只取响应头时，文件也要关上。
        with client.get(path, headers=headers) as response:
            next(response.iter_encoded())
        with client.head(path, headers=headers) as response:
            assert response.headers["Content-Length"] == str(len(expected))
            assert response.data == b""
    assert len(opened) == len(stored) * 3 and all(stream.closed for stream in opened)
    monkeypatch.undo()

    for file in (storage.root / "files").iterdir():
        file.unlink()
    missing = client.get(pdf["path"])
    assert missing.status_code == 404
    assert missing.get_json()["error"]["message"] == "文件不存在。"


def test_object_storage_opens_files_without_reading_them(app):
    app.config.update(
        S3_BUCKET="qa-bucket", S3_REGION="us-east-1",
        S3_ACCESS_KEY_ID="qa", S3_SECRET_ACCESS_KEY="qa",
    )
    storage = S3PrivateStorage(app)
    raw = BytesIO(b"a" * 20000)
    asked = {"Bucket": "qa-bucket", "Key": "yingmo-media/files/a.pdf"}
    with Stubber(storage.client) as stub:
        stub.add_response("get_object", {"Body": StreamingBody(raw, 20000), "ContentLength": 20000}, asked)
        stream, size = storage.open_if_exists("files/a.pdf")
        assert size == 20000 and raw.tell() == 0
        assert stream.read(8192) == b"a" * 8192 and raw.tell() == 8192
        stream.close()
        assert raw.closed
        stub.add_client_error("get_object", "NoSuchKey", http_status_code=404, expected_params=asked)
        assert storage.open_if_exists("files/a.pdf") is None
        stub.add_client_error("get_object", "AccessDenied", http_status_code=403, expected_params=asked)
        with pytest.raises(ClientError):
            storage.open_if_exists("files/a.pdf")
        stub.assert_no_pending_responses()
    with pytest.raises(ValueError):
        storage.open_if_exists("../outside")


@contextmanager
def recorded_queries(app):
    statements = []

    def remember(_connection, _cursor, statement, *_args):
        statements.append(statement)

    with app.app_context():
        engine = db.engine
    event.listen(engine, "before_cursor_execute", remember)
    try:
        yield statements
    finally:
        event.remove(engine, "before_cursor_execute", remember)


def test_checking_who_may_read_a_file_leaves_the_article_text_alone(app, client, author, reader):
    """每张图、每个附件都要核对权限，正文不跟着读出来（D-188）。"""
    pdf = response_data(upload_file(client, author, _sample_pdf()), 201)
    photo, _ = upload_jpeg(client, author, filename="light.jpg", size=(1600, 1200))
    post = create_article(client, author, "light", cover_media_id=photo["id"], body=f"[[ym-file:{pdf['id']}]]")
    image = f"{UPLOADS}/images/{photo['public_id']}"
    paths = (image, f"{image}/medium", f"{image}/thumbnail", pdf["path"], f"{pdf['path']}/thumbnail")
    etags = {path: client.get(path).headers["ETag"] for path in paths}

    with recorded_queries(app) as statements:
        for path in paths:
            for headers in ({}, reader, author):
                assert client.get(path, headers=headers).status_code == 200
            assert client.get(path, headers={"If-None-Match": etags[path]}).status_code == 304
    assert any("posts" in statement for statement in statements)
    assert not any("posts.body" in statement for statement in statements)

    response_data(client.patch(f"{POSTS}/{post['id']}", headers=author, json={"visibility": "private"}))
    for path in paths:
        for headers in ({}, reader, {"If-None-Match": etags[path]}):
            assert client.get(path, headers=headers).status_code == 404
        assert client.get(path, headers=author).status_code == 200


def _sample_pdf(title="Deep Residual Learning", lines=("Abstract", "Deeper neural networks are more difficult to train."), *, pages=2, width=420, height=595):
    """构造最小合法多页 PDF，带文档标题和首页可提取文字，供预览渲染与元数据测试。"""
    def esc(text):
        return text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")

    top_y = max(72, height - 75)
    stream_ops = ["BT", "/F1 14 Tf", f"48 {top_y} Td"]
    for idx, line in enumerate(lines):
        if idx > 0:
            stream_ops.append("0 -22 Td")
        stream_ops.append(f"({esc(line)}) Tj")
    stream_ops.append("ET")
    content = "\n".join(stream_ops).encode("latin1")

    objects = [
        b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
        f"2 0 obj\n<< /Type /Pages /Kids [{' '.join(f'{4 + i * 2} 0 R' for i in range(pages))}] /Count {pages} >>\nendobj\n".encode(),
        b"3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
    ]
    for i in range(pages):
        page_obj = 4 + i * 2
        content_obj = page_obj + 1
        page_content = content if i == 0 else f"BT /F1 14 Tf 48 520 Td (Page {i + 1}) Tj ET".encode("latin1")
        objects.append(
            f"{page_obj} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 {width} {height}] "
            f"/Resources << /Font << /F1 3 0 R >> >> /Contents {content_obj} 0 R >>\nendobj\n".encode()
        )
        objects.append(
            f"{content_obj} 0 obj\n<< /Length {len(page_content)} >>\nstream\n".encode()
            + page_content
            + b"\nendstream\nendobj\n"
        )
    info_num = 4 + pages * 2
    objects.append(f"{info_num} 0 obj\n<< /Title ({esc(title)}) >>\nendobj\n".encode())

    out = bytearray(b"%PDF-1.4\n")
    offsets = [0]
    for obj in objects:
        offsets.append(len(out))
        out.extend(obj)
    xref_start = len(out)
    out.extend(f"xref\n0 {len(offsets)}\n".encode())
    out.extend(b"0000000000 65535 f \n")
    for off in offsets[1:]:
        out.extend(f"{off:010d} 00000 n \n".encode())
    out.extend(
        f"trailer\n<< /Size {len(offsets)} /Root 1 0 R /Info {info_num} 0 R >>\n"
        f"startxref\n{xref_start}\n%%EOF\n".encode()
    )
    return bytes(out)


def test_attachment_previews_and_thumbnails_follow_article_visibility(app, client, author, reader, tmp_path):
    pdf_bytes = _sample_pdf()
    pdf = response_data(upload_file(client, author, pdf_bytes, "resnet.pdf"), 201)
    assert pdf["page_count"] == 2
    assert pdf["preview_title"] == "Deep Residual Learning"
    assert "Deeper neural networks" in (pdf["preview_excerpt"] or "")
    assert pdf["thumbnail"] is not None
    assert pdf["thumbnail"]["width"] > 0 and pdf["thumbnail"]["height"] > pdf["thumbnail"]["width"]
    assert pdf["manage_thumbnail_path"] == f"/api/v1/uploads/manage/files/{pdf['public_id']}/thumbnail"

    # ZIP 与 CSV 提取轻量摘要，不生成缩略图
    zip_buf = BytesIO()
    with ZipFile(zip_buf, "w") as bundle:
        bundle.writestr("__MACOSX/._ignore", b"x")
        bundle.writestr(".DS_Store", b"x")
        bundle.writestr("train.py", b"print('hi')\n")
        bundle.writestr("models/resnet.py", b"class ResNet: pass\n")
    archive = response_data(upload_file(client, author, zip_buf.getvalue(), "ablation.zip"), 201)
    assert archive["preview_meta"] == "2 个文件"
    assert "train.py" in archive["preview_excerpt"] and "__MACOSX" not in archive["preview_excerpt"]
    assert archive["thumbnail"] is None

    table = response_data(upload_file(client, author, b"depth,err\n20,8.75\n56,6.97\n", "metrics.csv"), 201)
    assert table["preview_meta"] == "3 行 × 2 列"
    assert table["preview_is_code"] is True
    assert "depth,err" in table["preview_excerpt"]
    assert table["thumbnail"] is None

    # 损坏的 PDF 不阻断上传，预览字段安静留空
    broken = response_data(upload_file(client, author, b"%PDF-1.4\nbroken", "broken.pdf"), 201)
    assert broken["opens_inline"] is True
    assert broken["thumbnail"] is None and broken["page_count"] is None

    # 未发布前：公开缩略图 404，作者后台接口 200 WebP，普通读者 403
    thumb_url = pdf["thumbnail"]["path"]
    manage_thumb_url = pdf["manage_thumbnail_path"]
    assert client.get(thumb_url).status_code == 404
    assert client.get(thumb_url, headers=reader).status_code == 404
    assert client.get(manage_thumb_url).status_code == 401
    assert client.get(manage_thumb_url, headers=reader).status_code == 403
    owner_thumb = client.get(manage_thumb_url, headers=author)
    assert owner_thumb.status_code == 200 and owner_thumb.mimetype == "image/webp"

    # 发布公开文章后：缩略图对访客开放且支持 ETag 304；撤回公开或删出正文立刻 404
    post = create_article(
        client, author, "pdf-preview-post",
        body=f"论文：\n\n[[ym-file:{pdf['id']}]]\n\n[[ym-file:{archive['id']}]]\n\n[[ym-file:{table['id']}]]",
    )
    detail = response_data(client.get(f"{POSTS}/slug/pdf-preview-post"))
    detail_pdf = next(item for item in detail["attachments"] if item["id"] == pdf["id"])
    assert detail_pdf["page_count"] == 2 and detail_pdf["thumbnail"]["path"] == thumb_url
    assert "manage_thumbnail_path" not in detail_pdf

    public_thumb = client.get(thumb_url)
    assert public_thumb.status_code == 200 and public_thumb.mimetype == "image/webp"
    with Image.open(BytesIO(public_thumb.data)) as thumb_img:
        assert thumb_img.format == "WEBP"
    assert client.get(thumb_url, headers={"If-None-Match": public_thumb.headers["ETag"]}).status_code == 304

    # 备份校验应包含附件缩略图
    from app.backup import create_backup, verify_backup
    backup_file = tmp_path / "with-attachment-thumb.zip"
    with app.app_context():
        create_backup(backup_file)
        verify_backup(backup_file)
        with ZipFile(backup_file, "r") as bundle:
            assert any(name.startswith("storage/file-thumbnails/") for name in bundle.namelist())

    # 改为仅自己，缩略图立刻 404
    response_data(client.patch(f"{POSTS}/{post['id']}", headers=author, json={"visibility": "private"}))
    assert client.get(thumb_url).status_code == 404
    assert client.get(thumb_url, headers=reader).status_code == 404
    assert client.get(thumb_url, headers=author).status_code == 200

    # backfill-attachment-previews 能为清空预览字段的历史附件重新补齐缩略图和元数据
    from app.models import Attachment
    with app.app_context():
        row = db.session.get(Attachment, pdf["id"])
        row.preview_title = None
        row.preview_excerpt = None
        row.page_count = None
        row.thumbnail_key = None
        row.thumbnail_width = None
        row.thumbnail_height = None
        db.session.commit()
    result = app.test_cli_runner().invoke(args=["backfill-attachment-previews"])
    assert result.exit_code == 0 and "updated=1" in result.output
    with app.app_context():
        row = db.session.get(Attachment, pdf["id"])
        assert row.page_count == 2 and row.preview_title == "Deep Residual Learning" and row.thumbnail_key is not None


def _link_page(title, *, description=None, image=None):
    meta = f'<meta property="og:title" content="{title}">'
    if description:
        meta += f'<meta name="description" content="{description}">'
    if image:
        meta += f'<meta property="og:image" content="{image}">'
    return f"<!doctype html><html><head><title>备用标题</title>{meta}</head><body>正文</body></html>".encode()


@pytest.fixture
def fake_web(app, monkeypatch):
    """替换链接预览的网络层：测试不连外网，记下每一次请求。"""
    import app.link_previews as link_previews

    card = BytesIO()
    exif = Image.Exif()
    exif[0x010F] = "SecretCamera"
    Image.new("RGB", (900, 300), (200, 120, 80)).save(card, "JPEG", exif=exif.tobytes())
    pages = {
        "https://paper.example/abs/1": ("text/html; charset=utf-8", _link_page(
            "Deep Residual Learning", description="Deeper networks &amp; residual learning.", image="/card.jpg",
        )),
        "https://paper.example/card.jpg": ("image/jpeg", card.getvalue()),
        "https://code.example/repo": ("text/html", b"<html><head><title> code  repo </title></head></html>"),
        # 配图取不到（比如超时）：先排文字
        "https://slow.example/p": ("text/html", _link_page("Slow page", image="https://slow.example/img.png")),
    }
    calls = []

    def fake_get(url, *, accept, limit, allowed=()):
        calls.append(url)
        if url not in pages:
            raise link_previews.FetchError("对方返回 403")
        content_type, body = pages[url]
        return url, content_type, body[:limit + 1]

    monkeypatch.setattr(link_previews, "_http_get", fake_get)
    app.config["LINK_PREVIEW_FETCH"] = True
    return calls


def test_standalone_links_become_previews_fetched_only_while_writing(app, client, author, reader, fake_web):
    cover, _ = upload_jpeg(client, author, size=(120, 80))
    create_article(client, author, "target", title="成长档案", summary="从本科生到工程师", cover_media_id=cover["id"])
    body = (
        "原文：\n\nhttps://paper.example/abs/1\n\n"
        "代码：\n\n[作者的仓库](https://code.example/repo)\n\n"
        "知乎：\n\nhttps://blocked.example/q\n\n"
        "慢的：\n\nhttps://slow.example/p\n\n"
        "我之前写过：\n\n[成长档案](/posts/target)\n\n"
        "句中的 https://inline.example/x 不算，代码里的也不算：\n\n```text\nhttps://code-block.example/\n```"
    )
    refresh = f"{POSTS}/link-previews"
    assert client.post(refresh, json={"body": body}).status_code == 401
    assert client.post(refresh, headers=reader, json={"body": body}).status_code == 403
    assert client.post(refresh, headers=author, json={"body": 3}).status_code == 422

    previews = response_data(client.post(refresh, headers=author, json={"body": body}))
    assert sorted(fake_web) == sorted([
        "https://paper.example/abs/1", "https://paper.example/card.jpg",
        "https://code.example/repo", "https://blocked.example/q",
        "https://slow.example/p", "https://slow.example/img.png",
    ])
    assert [item["url"] for item in previews] == [
        "https://paper.example/abs/1", "https://code.example/repo", "https://slow.example/p", "/posts/target",
    ]
    paper, code, slow, internal = previews
    assert slow["title"] == "Slow page" and slow["image"] is None
    assert paper["kind"] == "external" and paper["title"] == "Deep Residual Learning"
    assert paper["description"] == "Deeper networks & residual learning."
    assert code["title"] == "code repo" and code["image"] is None and code["description"] is None
    assert internal["kind"] == "post" and internal["path"] == "/posts/target"
    assert internal["title"] == "成长档案" and internal["description"] == "从本科生到工程师"
    assert internal["image"]["id"] == cover["id"]

    # 小图重新编码成 WebP：比例夹到 2:1，宽至多 480，不带对方图里的元数据
    image = client.get(paper["image"]["path"])
    assert image.status_code == 200 and image.mimetype == "image/webp"
    with Image.open(BytesIO(image.data)) as thumbnail:
        assert thumbnail.size == (paper["image"]["width"], paper["image"]["height"]) == (480, 240)
        assert not thumbnail.getexif()
    assert client.get(paper["image"]["path"], headers={"If-None-Match": image.headers["ETag"]}).status_code == 304

    # 再存一次不重抓；抓不到的、配图没取到的过一小时再试
    response_data(client.post(refresh, headers=author, json={"body": body}))
    assert len(fake_web) == 6
    with app.app_context():
        from app.models import LinkPreview
        rows = {row.url: row for row in db.session.scalars(db.select(LinkPreview))}
        assert rows["https://blocked.example/q"].ok is False and rows["https://blocked.example/q"].error == "对方返回 403"
        assert rows["https://slow.example/p"].ok is True and rows["https://slow.example/p"].error == "配图没取到"
        assert rows["https://paper.example/abs/1"].error is None
        for url in ("https://blocked.example/q", "https://slow.example/p"):
            rows[url].fetched_at = datetime(2020, 1, 1, tzinfo=timezone.utc)
        db.session.commit()
    response_data(client.post(refresh, headers=author, json={"body": body}))
    assert sorted(fake_web[6:]) == ["https://blocked.example/q", "https://slow.example/img.png", "https://slow.example/p"]

    # 读者打开文章只读缓存，不替读者去连对方网站
    calls = len(fake_web)
    create_article(client, author, "links", body=body)
    detail = response_data(client.get(f"{POSTS}/slug/links"))
    assert [item["url"] for item in detail["link_previews"]] == [
        "https://paper.example/abs/1", "https://code.example/repo", "https://slow.example/p", "/posts/target",
    ]
    assert len(fake_web) == calls

    # 被链接的文章改成仅自己，站内预览随之消失
    target = response_data(client.get(f"{POSTS}/slug/target"))
    response_data(client.patch(f"{POSTS}/{target['id']}", headers=author, json={"visibility": "private"}))
    detail = response_data(client.get(f"{POSTS}/slug/links"))
    assert [item["kind"] for item in detail["link_previews"]] == ["external", "external", "external"]


def test_link_preview_fetching_only_reaches_public_addresses(app):
    import ipaddress

    from app.common.markdown import render_safe_markdown, standalone_links_in_html
    from app.link_previews import FetchError, _http_get, _public_address, fetch_preview

    for host in ("127.0.0.1", "localhost", "10.1.2.3", "169.254.169.254", "::1", "::ffff:127.0.0.1", "100.64.0.1"):
        with pytest.raises(FetchError):
            _public_address(host, 80)
    # 本机代理的 fake-ip 段只在显式放行时才连
    assert _public_address("127.0.0.1", 80, (ipaddress.ip_network("127.0.0.0/8"),)) == ("127.0.0.1", 80)
    for url in ("http://127.0.0.1/", "https://example.com:8443/", "ftp://example.com/", "http://user:pw@example.com/"):
        with pytest.raises(FetchError):
            _http_get(url, accept="*/*", limit=10)
    assert fetch_preview("http://localhost/admin")["ok"] is False

    def links(markdown):
        return standalone_links_in_html(render_safe_markdown(markdown))

    assert links("https://a.example/x?q=1&b=2") == ["https://a.example/x?q=1&b=2"]
    assert links("[**原文**](https://a.example/)") == ["https://a.example/"]
    for markdown in (
        "看 https://a.example/ 这里", "看[这里](https://a.example/)吧", "[a](https://a.example/) [b](https://b.example/)",
        "- https://a.example/", "> https://a.example/", "`https://a.example/`", "[[ym-file:3]]",
    ):
        assert links(markdown) == [], markdown
