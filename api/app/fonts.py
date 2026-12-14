"""宋体按需子集（D-182）。

fontsource 把思源宋体可变字体按字频切成一百来片，每片约 190 个字、60–100 KB。页面上哪怕只用到
其中一个字，浏览器也会把整片拉下来：首页一百来个字要拉 11 片约 770 KB，长文 22 片约 1.5 MB。

现在由浏览器把页面上实际出现的字按片分组，每片编成一个位图放进网址；后端从构建产物里的原分片
切出只含这些字的 woff2，存在本机磁盘缓存里，同一网址以后直接读文件。网址由分片的内容哈希和位图
决定，响应可以长期缓存。切不出来（缺依赖、构建产物不全）时返回 503，前端改用原分片。
"""
import base64
import json
import os
import threading
import time
from functools import lru_cache
from io import BytesIO
from pathlib import Path

from flask import Blueprint, current_app, g, request, send_file

from app.common.responses import error_response
from app.extensions import limiter


bp = Blueprint("fonts", __name__)

SLICE_MAP = Path(".vite") / "serif-slices.json"
# 切子集的做法一变（选项、修正），就换这个版本：网址跟着变，读者缓存里一年期的旧子集不会再被用到。
# 前端 web/src/app/serifFonts.js 的 SUBSET_PATH 要同步。
SUBSET_FORMAT = "v1"
IMMUTABLE = "public, max-age=31536000, immutable"
_prune_lock = threading.Lock()
_generated_since_prune = 0
PRUNE_EVERY = 64
TOUCH_AFTER_SECONDS = 86400


class SubsetUnavailable(Exception):
    pass


@lru_cache(maxsize=2)
def _load_slices(path, _mtime_ns):
    data = json.loads(Path(path).read_text(encoding="utf-8"))
    slices = {}
    for item in data.get("slices", ()):
        token, file, codepoints = item.get("token"), item.get("file"), item.get("codepoints")
        if isinstance(token, str) and isinstance(file, str) and isinstance(codepoints, list) and codepoints:
            slices[token] = (file, tuple(codepoints))
    return slices


def serif_slices():
    path = Path(current_app.config["WEB_DIST_DIR"]) / SLICE_MAP
    try:
        mtime_ns = path.stat().st_mtime_ns
    except OSError:
        return {}
    try:
        return _load_slices(str(path), mtime_ns)
    except (OSError, ValueError):
        return {}


def encode_key(positions, size):
    """位图第 i 位对应分片里第 i 个码位（升序），低位在前；base64url 不带补位。"""
    bits = bytearray((size + 7) // 8)
    for index in positions:
        bits[index >> 3] |= 1 << (index & 7)
    return base64.urlsafe_b64encode(bytes(bits)).rstrip(b"=").decode("ascii")


def decode_key(key, codepoints):
    """只接受规范写法，同一组字只对应一个网址，缓存不会被不同写法撑大。"""
    size = len(codepoints)
    if not key or len(key) > 400:
        return None
    try:
        raw = base64.urlsafe_b64decode(key + "=" * (-len(key) % 4))
    except (ValueError, TypeError):
        return None
    if len(raw) != (size + 7) // 8:
        return None
    positions = [i for i in range(size) if raw[i >> 3] >> (i & 7) & 1]
    if not positions or encode_key(positions, size) != key:
        return None
    return [codepoints[i] for i in positions]


def _cache_path(token, key):
    # 位图只含 base64url 字符，直接当文件名：Nginx 可以按同一路径从磁盘发命中的子集（见 docs/DEPLOY.md）。
    return Path(current_app.config["FONT_SUBSET_CACHE_DIR"]) / SUBSET_FORMAT / token / f"{key}.woff2"


def _stand_in(font, cmap):
    # 要有轮廓：空格这类空字形撑不起字体。
    glyf = font["glyf"] if "glyf" in font else None
    for cp in sorted(cmap):
        if glyf is None or glyf[cmap[cp]].numberOfContours:
            return [cp]
    return []


def _subset(source, codepoints):
    try:
        from fontTools import subset
        from fontTools.ttLib import TTFont
    except ImportError as exc:
        raise SubsetUnavailable("fontTools is not installed") from exc
    try:
        font = TTFont(source)
        options = subset.Options()
        options.flavor = "woff2"
        # 保留全部排版特性与微调，切出来的字形和原分片一模一样。
        options.layout_features = ["*"]
        # 分片的 unicode-range 里有少数字其实没有字形（如 latin-ext 里的 U+1D40）。只要了这种字时子集一个字形
        # 都没有，浏览器会拒收。这时借分片里一个真字撑起字体：前端的 unicode-range 不含它，永远不会画出来，
        # 没有字形的字照常落到下一个字体。
        cmap = font.getBestCmap() or {}
        present = [cp for cp in codepoints if cp in cmap] or _stand_in(font, cmap)
        subsetter = subset.Subsetter(options)
        subsetter.populate(unicodes=present)
        subsetter.subset(font)
        output = BytesIO()
        font.flavor = "woff2"
        font.save(output)
    except ImportError as exc:  # woff2 需要 brotli
        raise SubsetUnavailable("brotli is not installed") from exc
    return output.getvalue()


def _write_atomic(path, payload):
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_name(f".{path.name}.{os.getpid()}.{threading.get_ident()}.tmp")
    temp.write_bytes(payload)
    os.replace(temp, path)


def _prune(root, max_bytes):
    files = []
    total = 0
    for folder, _dirs, names in os.walk(root):
        for name in names:
            if not name.endswith(".woff2"):
                continue
            path = os.path.join(folder, name)
            try:
                stat = os.stat(path)
            except OSError:
                continue
            files.append((stat.st_mtime, stat.st_size, path))
            total += stat.st_size
    if total <= max_bytes:
        return
    files.sort()
    target = max_bytes * 0.8
    for _mtime, size, path in files:
        if total <= target:
            break
        try:
            os.remove(path)
            total -= size
        except OSError:
            pass


def _after_generate():
    global _generated_since_prune
    with _prune_lock:
        _generated_since_prune += 1
        if _generated_since_prune < PRUNE_EVERY:
            return
        _generated_since_prune = 0
    root = Path(current_app.config["FONT_SUBSET_CACHE_DIR"])
    _prune(root, current_app.config["FONT_SUBSET_CACHE_MAX_MB"] * 1024 * 1024)


def _cached_request():
    """命中缓存不计入频率限制；只有要现切的请求才计数。"""
    args = request.view_args or {}
    token, key = args.get("token"), args.get("key")
    if not isinstance(token, str) or not isinstance(key, str) or token not in serif_slices():
        return False
    return _cache_path(token, key).is_file()


@bp.get(f"/serif/{SUBSET_FORMAT}/<token>/<key>.woff2")
@limiter.limit(lambda: current_app.config["RATE_LIMIT_FONT_SUBSET"], exempt_when=_cached_request)
def serif_subset(token, key):
    entry = serif_slices().get(token)
    if entry is None:
        return error_response("RESOURCE_NOT_FOUND", "字体分片不存在。", 404)
    file, codepoints = entry
    selected = decode_key(key, codepoints)
    if selected is None:
        return error_response("RESOURCE_NOT_FOUND", "字体分片不存在。", 404)
    path = _cache_path(token, key)
    if path.is_file():
        # 常用的子集隔天刷新一次修改时间，清理缓存时按它挑最久没用的删。
        try:
            if path.stat().st_mtime < time.time() - TOUCH_AFTER_SECONDS:
                os.utime(path)
        except OSError:
            pass
    else:
        source = Path(current_app.config["WEB_DIST_DIR"]) / file
        if not source.is_file():
            return error_response("SERVICE_UNAVAILABLE", "字体暂时无法生成。", 503)
        try:
            payload = _subset(source, selected)
        except SubsetUnavailable as exc:
            current_app.logger.warning("Serif subset unavailable: %s", exc)
            return error_response("SERVICE_UNAVAILABLE", "字体暂时无法生成。", 503)
        try:
            _write_atomic(path, payload)
        except OSError as exc:
            # 缓存目录写不进（权限、磁盘满）时照样把字体给出去，只是下次还要再切。
            current_app.logger.warning("Serif subset cache not writable: %s", exc)
            return _font_response(BytesIO(payload))
        _after_generate()
    return _font_response(path)


def _font_response(source):
    g.immutable_public_asset = True
    response = send_file(source, mimetype="font/woff2", conditional=True, max_age=31536000)
    response.headers["Cache-Control"] = IMMUTABLE
    return response
