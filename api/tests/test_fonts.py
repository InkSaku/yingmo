import json
import os
from io import BytesIO

import pytest
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont

from app import fonts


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
