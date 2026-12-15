"""宋体按需子集（D-182）。

fontsource 把思源宋体可变字体按字频切成一百来片，每片约 190 个字、60–100 KB。页面上哪怕只用到
其中一个字，浏览器也会把整片拉下来：首页一百来个字要拉 11 片约 770 KB，长文 22 片约 1.5 MB。

现在由浏览器把页面上实际出现的字按片分组，每片编成一个位图放进网址；后端从构建产物里的原分片
切出只含这些字的 woff2，存在本机磁盘缓存里，同一网址以后直接读文件。网址由分片的内容哈希和位图
决定，响应可以长期缓存。切不出来（缺依赖、构建产物不全）时返回 503，前端改用原分片。
"""
import base64
from contextlib import contextmanager
import hashlib
import json
import os
import threading
import time
from functools import lru_cache
from io import BytesIO
from pathlib import Path

try:
    import fcntl
except ImportError:  # pragma: no cover - non-POSIX fallback
    fcntl = None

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
LOCK_STRIPES = 64
_inflight_guard = threading.Lock()
_inflight = {}
_cut_guard = threading.Lock()
_cut_limit = 0
_cut_semaphore = None


class SubsetUnavailable(Exception):
    pass


class SubsetBusy(Exception):
    pass


@contextmanager
def _key_lock(cache_key):
    """同一进程内合并对相同子集的并发生成，避免重复切字。"""
    with _inflight_guard:
        entry = _inflight.get(cache_key)
        if entry is None:
            lock = threading.Lock()
            _inflight[cache_key] = [lock, 1]
        else:
            lock = entry[0]
            entry[1] += 1
    lock.acquire()
    try:
        yield
    finally:
        lock.release()
        with _inflight_guard:
            entry = _inflight[cache_key]
            entry[1] -= 1
            if entry[1] == 0:
                del _inflight[cache_key]


@contextmanager
def _file_lock(root, cache_key):
    """跨 Gunicorn worker 合并相同子集的并发生成；目录不可写时静默退回无锁。"""
    if fcntl is None:
        yield
        return
    bucket = hashlib.sha256(cache_key.encode("ascii")).digest()[0] % LOCK_STRIPES
    lock_path = root / ".locks" / f"{bucket:02x}.lock"
    handle = None
    try:
        lock_path.parent.mkdir(parents=True, exist_ok=True)
        handle = open(lock_path, "a+b")
        fcntl.flock(handle.fileno(), fcntl.LOCK_EX)
    except OSError:
        if handle is not None:
            try:
                handle.close()
            except OSError:
                pass
        yield
        return
    try:
        yield
    finally:
        try:
            fcntl.flock(handle.fileno(), fcntl.LOCK_UN)
        except OSError:
            pass
        try:
            handle.close()
        except OSError:
            pass


@contextmanager
def _cut_slot(limit, timeout):
    """限制单个 worker 内的并发切字数，超时返回 503 交由前端回退整片。"""
    global _cut_limit, _cut_semaphore
    limit = max(1, int(limit))
    with _cut_guard:
        if _cut_semaphore is None or _cut_limit != limit:
            _cut_semaphore = threading.BoundedSemaphore(limit)
            _cut_limit = limit
        sem = _cut_semaphore
    if not sem.acquire(timeout=max(0.0, float(timeout))):
        raise SubsetBusy("font subset queue timed out")
    try:
        yield
    finally:
        sem.release()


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


@lru_cache(maxsize=32)
def _unpacked_source(source, _mtime_ns):
    """每个 worker 只留常用分片的 SFNT 字节。不能共享会被 Subsetter 改写的 TTFont。"""
    from fontTools.ttLib.woff2 import decompress

    output = BytesIO()
    decompress(source, output)
    return output.getvalue()


def _subset(source, codepoints):
    try:
        from fontTools import subset
        from fontTools.ttLib import TTFont
    except ImportError as exc:
        raise SubsetUnavailable("fontTools is not installed") from exc
    try:
        # 解开 Brotli 并重建整片 glyf/loca 是小子集的主要开销。文件名含内容哈希，
        # 原地替换也通过 mtime 失效。仍用原版 WOFF2 写入器，v1 缓存可继续用。
        raw = _unpacked_source(source, source.stat().st_mtime_ns)
        font = TTFont(BytesIO(raw))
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
    try:
        temp.write_bytes(payload)
        os.replace(temp, path)
    except Exception:
        try:
            temp.unlink(missing_ok=True)
        except OSError:
            pass
        raise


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
        return _font_response(path)

    cache_key = f"{token}/{key}"
    generated = False
    with _key_lock(cache_key):
        if not path.is_file():
            root = Path(current_app.config["FONT_SUBSET_CACHE_DIR"])
            with _file_lock(root, cache_key):
                if not path.is_file():
                    source = Path(current_app.config["WEB_DIST_DIR"]) / file
                    if not source.is_file():
                        return error_response("SERVICE_UNAVAILABLE", "字体暂时无法生成。", 503)
                    try:
                        with _cut_slot(
                            current_app.config["FONT_SUBSET_MAX_CONCURRENCY"],
                            current_app.config["FONT_SUBSET_QUEUE_TIMEOUT_SECONDS"],
                        ):
                            payload = _subset(source, selected)
                    except (SubsetUnavailable, SubsetBusy) as exc:
                        current_app.logger.warning("Serif subset unavailable: %s", exc)
                        return error_response("SERVICE_UNAVAILABLE", "字体暂时无法生成。", 503)
                    try:
                        _write_atomic(path, payload)
                    except OSError as exc:
                        # 缓存目录写不进（权限、磁盘满）时照样把字体给出去，只是下次还要再切。
                        current_app.logger.warning("Serif subset cache not writable: %s", exc)
                        return _font_response(BytesIO(payload))
                    generated = True
    if generated:
        _after_generate()
    return _font_response(path)


def _font_response(source):
    g.immutable_public_asset = True
    response = send_file(source, mimetype="font/woff2", conditional=True, max_age=31536000)
    response.headers["Cache-Control"] = IMMUTABLE
    return response
