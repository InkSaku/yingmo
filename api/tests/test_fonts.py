import concurrent.futures
import json
import os
import threading
import time
from io import BytesIO

import pytest
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont

from app import create_app, fonts
from app.extensions import limiter


CODEPOINTS = [0x41, 0x42, 0x4E2D, 0x6587, 0x58A8, 0x6620, 0x7684, 0x4E00, 0x662F, 0x5199]
MISSING = 0x1D40


def _square():
    pen = TTGlyphPen(None)
    pen.moveTo((100, 0))
    pen.lineTo((100, 700))
    pen.lineTo((600, 700))
    pen.lineTo((600, 0))
    pen.closePath()
    return pen.glyph()


def _slice_font(path):
    # 和 fontsource 的分片一样，排在最前的空格没有轮廓。
    names = [".notdef", "space"] + [f"uni{cp:04X}" for cp in CODEPOINTS]
    builder = FontBuilder(1000, isTTF=True)
    builder.setupGlyphOrder(names)
    builder.setupCharacterMap({0x20: "space", **{cp: f"uni{cp:04X}" for cp in CODEPOINTS}})
    builder.setupGlyf({name: TTGlyphPen(None).glyph() if name == "space" else _square() for name in names})
    builder.setupHorizontalMetrics({name: (700, 100) for name in names})
    builder.setupHorizontalHeader(ascent=880, descent=-120)
    builder.setupNameTable({"familyName": "Test Serif", "styleName": "Regular"})
    builder.setupOS2()
    builder.setupPost()
    builder.font.flavor = "woff2"
    builder.save(str(path))


@pytest.fixture
def serif_dist(app, tmp_path):
    dist = tmp_path / "dist"
    (dist / "assets").mkdir(parents=True)
    (dist / ".vite").mkdir()
    _slice_font(dist / "assets" / "noto-serif-sc-7-wght-normal-AbCd1234.woff2")
    (dist / ".vite" / "serif-slices.json").write_text(json.dumps({
        "version": 1,
        "slices": [{
            "token": "7.AbCd1234",
            "file": "assets/noto-serif-sc-7-wght-normal-AbCd1234.woff2",
            # 0x1D40 在分片的范围里，字体里却没有这个字（fontsource 的 latin-ext 分片就是这样）。
            "codepoints": sorted(CODEPOINTS + [MISSING]),
        }],
    }), encoding="utf-8")
    app.config["WEB_DIST_DIR"] = dist
    app.config["FONT_SUBSET_CACHE_DIR"] = tmp_path / "font-subsets"
    return dist


def _key(chars):
    ordered = sorted(CODEPOINTS + [MISSING])
    return fonts.encode_key([ordered.index(ord(ch)) for ch in chars], len(ordered))


def test_subset_contains_only_requested_characters_and_caches_for_a_year(client, serif_dist):
    response = client.get(f"/api/v1/fonts/serif/v1/7.AbCd1234/{_key('映墨的')}.woff2")

    assert response.status_code == 200
    assert response.mimetype == "font/woff2"
    assert response.headers["Cache-Control"] == "public, max-age=31536000, immutable"
    font = TTFont(BytesIO(response.data))
    assert set(font.getBestCmap()) == {ord("映"), ord("墨"), ord("的")}


def test_subset_is_cut_once_then_read_from_disk(client, serif_dist, monkeypatch):
    calls = []
    original = fonts._subset

    def counting(source, codepoints):
        calls.append(codepoints)
        return original(source, codepoints)

    monkeypatch.setattr(fonts, "_subset", counting)
    path = f"/api/v1/fonts/serif/v1/7.AbCd1234/{_key('中文')}.woff2"

    first = client.get(path)
    second = client.get(path)

    assert first.status_code == second.status_code == 200
    assert first.data == second.data
    assert len(calls) == 1


@pytest.mark.parametrize("key", ["AQ", "AQIA", "AQI=", "AAA", "AQg", "AYA", "AQ%2BI"])
def test_rejects_keys_that_are_not_one_canonical_bitmap(client, serif_dist, key):
    # 11 个码位的位图正好 2 字节：长度不对、带补位、一个字都没选、选了第 11 位以后都不接受。
    response = client.get(f"/api/v1/fonts/serif/v1/7.AbCd1234/{key}.woff2")
    assert response.status_code == 404


def test_first_and_last_position_of_the_slice(client, serif_dist):
    ordered = sorted(CODEPOINTS + [MISSING])
    response = client.get(f"/api/v1/fonts/serif/v1/7.AbCd1234/{fonts.encode_key([0, 10], 11)}.woff2")
    assert response.status_code == 200
    font = TTFont(BytesIO(response.data))
    assert set(font.getBestCmap()) == {ordered[0], ordered[10]}


def test_character_without_a_glyph_still_gives_a_valid_font(client, serif_dist):
    response = client.get(f"/api/v1/fonts/serif/v1/7.AbCd1234/{_key(chr(MISSING))}.woff2")
    assert response.status_code == 200
    font = TTFont(BytesIO(response.data))
    # 借来的是分片里第一个有轮廓的字（跳过空格）；前端给这个子集的 unicode-range 只有 U+1D40，借来的字不会被画出来。
    assert set(font.getBestCmap()) == {min(CODEPOINTS)}
    assert font["glyf"][font.getBestCmap()[min(CODEPOINTS)]].numberOfContours > 0
    assert MISSING not in font.getBestCmap()


def test_unknown_slice_or_missing_build_is_not_found(client, serif_dist, app):
    assert client.get(f"/api/v1/fonts/serif/v1/8.AbCd1234/{_key('中')}.woff2").status_code == 404
    app.config["WEB_DIST_DIR"] = serif_dist / "missing"
    assert client.get(f"/api/v1/fonts/serif/v1/7.AbCd1234/{_key('中')}.woff2").status_code == 404


def test_missing_source_slice_falls_back_with_503(client, serif_dist):
    (serif_dist / "assets" / "noto-serif-sc-7-wght-normal-AbCd1234.woff2").unlink()
    response = client.get(f"/api/v1/fonts/serif/v1/7.AbCd1234/{_key('中')}.woff2")
    assert response.status_code == 503


def test_unwritable_cache_still_serves_the_subset(client, serif_dist, monkeypatch):
    def refuse(_path, _payload):
        raise PermissionError("read-only")

    monkeypatch.setattr(fonts, "_write_atomic", refuse)
    response = client.get(f"/api/v1/fonts/serif/v1/7.AbCd1234/{_key('中文')}.woff2")
    assert response.status_code == 200
    assert response.headers["Cache-Control"] == "public, max-age=31536000, immutable"
    assert set(TTFont(BytesIO(response.data)).getBestCmap()) == {ord("中"), ord("文")}


def test_old_subset_format_is_gone(client, serif_dist):
    # 换了切法以后，旧网址不再给字体，前端换用新网址，读者缓存里的旧子集用不上。
    assert client.get(f"/api/v1/fonts/serif/v0/7.AbCd1234/{_key('中')}.woff2").status_code == 404
    assert client.get(f"/api/v1/fonts/serif/7.AbCd1234/{_key('中')}.woff2").status_code == 404


def test_prune_removes_oldest_subsets_over_the_cap(tmp_path):
    folder = tmp_path / "v1" / "7.AbCd1234"
    folder.mkdir(parents=True)
    for index in range(5):
        path = folder / f"{index}.woff2"
        path.write_bytes(b"x" * 1000)
        os.utime(path, (1000 + index, 1000 + index))

    fonts._prune(tmp_path, 3000)

    assert sorted(p.name for p in folder.iterdir()) == ["3.woff2", "4.woff2"]


def test_concurrent_requests_for_same_subset_cut_once(app, serif_dist, monkeypatch):
    calls = []
    original = fonts._subset
    barrier = threading.Barrier(8)

    def slow_cut(source, codepoints):
        calls.append(codepoints)
        time.sleep(0.04)
        return original(source, codepoints)

    monkeypatch.setattr(fonts, "_subset", slow_cut)
    path = f"/api/v1/fonts/serif/v1/7.AbCd1234/{_key('映墨中文')}.woff2"

    def fetch():
        local_client = app.test_client(use_cookies=False)
        barrier.wait(timeout=5)
        response = local_client.get(path)
        return response.status_code, response.data

    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
        results = list(pool.map(lambda _: fetch(), range(8)))

    assert all(status == 200 for status, _ in results)
    assert len({body for _, body in results}) == 1
    assert len(calls) == 1
    assert not fonts._inflight


def test_different_subsets_respect_max_concurrency_budget(app, serif_dist, monkeypatch):
    app.config["FONT_SUBSET_MAX_CONCURRENCY"] = 2
    app.config["FONT_SUBSET_QUEUE_TIMEOUT_SECONDS"] = 5.0
    original = fonts._subset
    guard = threading.Lock()
    active = 0
    peak = 0
    calls = 0

    def tracked_cut(source, codepoints):
        nonlocal active, peak, calls
        with guard:
            active += 1
            peak = max(peak, active)
            calls += 1
        try:
            time.sleep(0.05)
            return original(source, codepoints)
        finally:
            with guard:
                active -= 1

    monkeypatch.setattr(fonts, "_subset", tracked_cut)
    chars = ["A", "B", "中", "文", "墨", "映"]
    barrier = threading.Barrier(len(chars))

    def fetch(ch):
        local_client = app.test_client(use_cookies=False)
        barrier.wait(timeout=5)
        return local_client.get(f"/api/v1/fonts/serif/v1/7.AbCd1234/{_key(ch)}.woff2").status_code

    with concurrent.futures.ThreadPoolExecutor(max_workers=len(chars)) as pool:
        statuses = list(pool.map(fetch, chars))

    assert statuses == [200] * len(chars)
    assert calls == len(chars)
    assert peak <= 2


def test_queue_timeout_returns_503_for_fallback(app, serif_dist, monkeypatch):
    app.config["FONT_SUBSET_MAX_CONCURRENCY"] = 1
    app.config["FONT_SUBSET_QUEUE_TIMEOUT_SECONDS"] = 0.05
    original = fonts._subset
    entered = threading.Event()
    release = threading.Event()

    def blocking_cut(source, codepoints):
        entered.set()
        release.wait(timeout=5)
        return original(source, codepoints)

    monkeypatch.setattr(fonts, "_subset", blocking_cut)

    def first_request():
        return app.test_client(use_cookies=False).get(f"/api/v1/fonts/serif/v1/7.AbCd1234/{_key('中')}.woff2").status_code

    with concurrent.futures.ThreadPoolExecutor(max_workers=1) as pool:
        first = pool.submit(first_request)
        assert entered.wait(timeout=5)
        second_status = app.test_client(use_cookies=False).get(
            f"/api/v1/fonts/serif/v1/7.AbCd1234/{_key('文')}.woff2"
        ).status_code
        release.set()
        first_status = first.result(timeout=5)

    assert first_status == 200
    assert second_status == 503


def test_rate_limit_counts_uncached_cuts_and_exempts_cached_hits(serif_dist, tmp_path):
    prev_defaults = list(limiter.limit_manager._default_limits)
    prev_enabled = limiter.enabled
    try:
        limited_app = create_app(
            "development",
            config_overrides={
                "TESTING": True,
                "SECRET_KEY": "font-rate-limit-test-secret-key-not-for-deployment",
                "JWT_SECRET_KEY": "font-rate-limit-test-jwt-key-not-for-deployment",
                "SQLALCHEMY_DATABASE_URI": "sqlite://",
                "RATELIMIT_ENABLED": True,
                "RATELIMIT_STORAGE_URI": "memory://",
                "RATELIMIT_DEFAULT": "1 per minute",
                "RATE_LIMIT_FONT_SUBSET": "2 per minute",
                "WEB_DIST_DIR": serif_dist,
                "FONT_SUBSET_CACHE_DIR": tmp_path / "rl-font-subsets",
                "SPARK_WORKER_LOCK": str(tmp_path / "spark-rl.lock"),
            },
        )
        limited_client = limited_app.test_client(use_cookies=False)
        a = f"/api/v1/fonts/serif/v1/7.AbCd1234/{_key('中')}.woff2"
        b = f"/api/v1/fonts/serif/v1/7.AbCd1234/{_key('文')}.woff2"
        c = f"/api/v1/fonts/serif/v1/7.AbCd1234/{_key('墨')}.woff2"

        # A 现切（第 1 次）、A 命中缓存 2 次、B 现切（第 2 次）、B 命中缓存、C 超限、A 仍命中缓存。
        statuses = [limited_client.get(url).status_code for url in (a, a, a, b, b, c, a)]
        assert statuses == [200, 200, 200, 200, 200, 429, 200]
    finally:
        limiter.limit_manager.set_default_limits(prev_defaults)
        limiter.enabled = prev_enabled
        limiter.reset()


def test_unpacked_slice_reused_without_sharing_mutable_glyphs(serif_dist, monkeypatch):
    from fontTools.ttLib import woff2

    source = next((serif_dist / "assets").glob("*.woff2"))
    calls = []
    decompress = woff2.decompress

    def track(path, output):
        calls.append(path)
        decompress(path, output)

    monkeypatch.setattr(woff2, "decompress", track)
    for text in ("中文", "映墨", "A写"):
        data = fonts._subset(source, list(map(ord, text)))
        font = TTFont(BytesIO(data))
        assert font.flavor == "woff2"
        assert set(font.getBestCmap()) == set(map(ord, text))
    assert calls == [source]

    new_time = source.stat().st_mtime_ns + 1_000_000_000
    os.utime(source, ns=(new_time, new_time))
    fonts._subset(source, [ord("中")])
    assert calls == [source, source]


def test_warmup_only_visits_public_current_articles_and_notes(app):
    from datetime import datetime, timezone

    from app.extensions import db
    from app.models import ArticleSlug, Post, User
    from app.serif_warmup import _public_paths

    with app.app_context():
        now = datetime.now(timezone.utc)
        user = User(username="author", username_normalized="author", nickname="作者",
                    email="author@example.test", email_normalized="author@example.test", password_hash="unused")
        db.session.add(user)
        db.session.flush()
        for slug, attrs in [
            ("published", {}),
            ("draft", {"status": "draft"}),
            ("private", {"visibility": "private"}),
            ("archived", {"status": "archived"}),
            ("hidden", {"moderation_status": "hidden"}),
            ("removed", {"deleted_at": now}),
            ("pending", {"published_at": None}),
        ]:
            post = Post(author_id=user.id, post_type="article", title=slug,
                        **{"status": "published", "published_at": now, **attrs})
            db.session.add(post)
            db.session.flush()
            db.session.add(ArticleSlug(post_id=post.id, current_post_id=post.id, slug=slug))
            if slug == "published":
                db.session.add(ArticleSlug(post_id=post.id, is_current=False, slug="retired"))
        note = Post(author_id=user.id, post_type="note", status="published", published_at=now)
        private = Post(author_id=user.id, post_type="note", status="published", visibility="private", published_at=now)
        db.session.add_all([note, private])
        db.session.flush()
        paths = _public_paths()
        assert {"/", "/posts", "/archive", "/notes", "/search"}.issubset(paths)
        assert {p for p in paths if p.startswith(("/posts/", "/notes/"))} == {
            "/posts/published", f"/notes/{note.id}",
        }
        assert not any(p.startswith(("/studio", "/tools/", "/login")) for p in paths)


def test_warmup_cli_reuses_real_font_cache_and_rejects_external_requests(app, serif_dist, monkeypatch):
    from types import SimpleNamespace
    from app import serif_warmup

    runner = app.test_cli_runner()
    assert runner.invoke(args=["warm-serif-subsets"]).exit_code != 0
    (serif_dist / "index.html").write_text("<main></main>")
    key = _key("映墨")
    url = f"{serif_warmup.ORIGIN}/api/v1/fonts/serif/v1/7.AbCd1234/{key}.woff2"
    file = app.config["FONT_SUBSET_CACHE_DIR"] / "v1" / "7.AbCd1234" / f"{key}.woff2"

    def render(paths, serve):
        assert "/" in paths
        req = SimpleNamespace(url=url, method="GET", resource_type="font")
        route = SimpleNamespace(request=req, abort=lambda: "blocked", fulfill=lambda **kwargs: kwargs)
        response = serve(route)
        assert response["status"] == 200
        assert set(TTFont(BytesIO(response["body"])).getBestCmap()) == set(map(ord, "映墨"))
        req.method = "POST"
        assert serve(route) == "blocked"
        req.method = "GET"
        req.url = "https://example.invalid/"
        assert serve(route) == "blocked"
        req.url = serif_warmup.ORIGIN + "/api/v1/uploads/images/test/medium"
        req.resource_type = "fetch"
        assert serve(route)["content_type"] == "image/gif"

    monkeypatch.setattr(serif_warmup, "_render", render)
    first = runner.invoke(args=["warm-serif-subsets"])
    assert first.exit_code == 0 and "新增 1 个" in first.output, first.output
    stamp = file.stat().st_mtime_ns
    again = runner.invoke(args=["warm-serif-subsets"])
    assert again.exit_code == 0 and "复用 1 个" in again.output, again.output
    assert file.stat().st_mtime_ns == stamp

    file.unlink()

    def refuse(*_):
        raise PermissionError("read-only")

    monkeypatch.setattr(fonts, "_write_atomic", refuse)
    failed = runner.invoke(args=["warm-serif-subsets"])
    assert failed.exit_code != 0 and "缓存" in failed.output
