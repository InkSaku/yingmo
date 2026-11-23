#!/usr/bin/env python3
"""校准并导出映墨首页全套透明背景 ink-wit-poster 实体物件（D-041 全纸面版）。

从 `web/src/assets/story/incoming/` 读取高清原稿（精确文件名 H1、D1、D2、F0、T1–T3、C1–C6），
按物件结构抠除外部纸底并做抗锯齿去白边处理，导出透明 RGBA WebP 至 `web/src/assets/story/ink/`；
同时保留一份不透明 #FBF9F7 底的 `hero-study.jpg`（2800×1575）供后端 `share_preview.py` 裁切分享图。

用法（在仓库根目录或 web/ 运行均可）：
    python3 web/scripts/images/calibrate-ink-story.py
    # 或 ../api/.venv/bin/python scripts/images/calibrate-ink-story.py
"""

from __future__ import annotations

import argparse
from collections import deque
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

from PIL import Image

WEB_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_INCOMING = WEB_ROOT / "src/assets/story/incoming"
DEFAULT_OUT = WEB_ROOT / "src/assets/story/ink"

DAY_PAPER = (251, 249, 247)     # #FBF9F7（供分享 preview JPEG 底色）
INNER_PAPER = (250, 248, 240)   # #FAF8F0（保留在透明物件内部的实体暖白）
IMAGE_EXTS = (".png", ".jpg", ".jpeg", ".webp")
WEBP_OPTS = {"quality": 92, "method": 6}
JPEG_OPTS = {"quality": 88, "optimize": True, "progressive": True}

MaskMode = Literal["flood", "holes_top", "holes_seeds", "wire_open"]


@dataclass(frozen=True)
class CutoutConfig:
    mode: MaskMode = "flood"
    top_cutoff: float = 0.0
    seeds: tuple[tuple[float, float], ...] = ()


SLOT_CUTOUTS: dict[str, CutoutConfig] = {
    "H1": CutoutConfig("flood"),
    "D1": CutoutConfig("flood"),
    "D2": CutoutConfig(
        "holes_seeds",
        seeds=(
            (0.417, 0.300),
            (0.417, 0.324),
            (0.414, 0.336),
            (0.412, 0.356),
            (0.411, 0.368),
            (0.417, 0.396),
            (0.414, 0.416),
            (0.421, 0.462),
            (0.416, 0.482),
            (0.411, 0.545),
        ),
    ),
    "F0": CutoutConfig("flood"),
    "T1": CutoutConfig("flood"),
    "T2": CutoutConfig("wire_open"),
    "T3": CutoutConfig("flood"),
    "C1": CutoutConfig("flood"),
    "C2": CutoutConfig("wire_open"),
    "C3": CutoutConfig("holes_top", top_cutoff=0.35),
    "C4": CutoutConfig("holes_seeds", seeds=((0.641, 0.707),)),
    "C5": CutoutConfig("flood"),
    "C6": CutoutConfig("flood"),
}


@dataclass(frozen=True)
class WebpTarget:
    slot: str
    out_name: str
    size: tuple[int, int]
    margin_ratio: float = 0.90
    preserve_frame: bool = False
    y_shift_ratio: float = 0.0


TARGETS: tuple[WebpTarget, ...] = (
    WebpTarget("H1", "hero-study.webp", (1600, 720), margin_ratio=0.97),
    WebpTarget("H1", "hero-study-1360.webp", (1080, 486), margin_ratio=0.97),
    # D1 与 D2 严格沿用整帧同比例对齐，确保剧场二合盖/开盖保持真实物理尺度；D1 微调 -1% 贴合盒底
    WebpTarget("D1", "two-views-a-surface.webp", (1200, 900), margin_ratio=0.94, preserve_frame=True, y_shift_ratio=-0.01),
    WebpTarget("D2", "two-views-b-inside.webp", (1200, 900), margin_ratio=0.94, preserve_frame=True, y_shift_ratio=0.0),
    WebpTarget("F0", "film-cover-blackbox.webp", (1440, 810), margin_ratio=0.92),
    WebpTarget("T1", "trio-1-read.webp", (960, 720), margin_ratio=0.92),
    WebpTarget("T2", "trio-2-code.webp", (800, 800), margin_ratio=0.90),
    WebpTarget("T3", "trio-3-write.webp", (800, 1014), margin_ratio=0.92),
    WebpTarget("C1", "collage-1.webp", (640, 480), margin_ratio=0.90),
    WebpTarget("C2", "collage-2.webp", (560, 560), margin_ratio=0.88),
    WebpTarget("C3", "collage-3.webp", (560, 560), margin_ratio=0.90),
    WebpTarget("C4", "collage-4.webp", (640, 480), margin_ratio=0.90),
    WebpTarget("C5", "collage-5.webp", (640, 512), margin_ratio=0.90),
    WebpTarget("C6", "collage-6.webp", (640, 512), margin_ratio=0.90),
)

FILM_FRAMES: tuple[WebpTarget, ...] = (
    WebpTarget("F0", "film-1.webp", (1440, 810), margin_ratio=0.88),
    WebpTarget("D1", "film-2.webp", (1440, 810), margin_ratio=0.88, preserve_frame=True, y_shift_ratio=-0.01),
    WebpTarget("D2", "film-3.webp", (1440, 810), margin_ratio=0.88, preserve_frame=True, y_shift_ratio=0.0),
    WebpTarget("T3", "film-4.webp", (1440, 810), margin_ratio=0.88),
)


def clamp(value: float, lo: float = 0.0, hi: float = 1.0) -> float:
    return lo if value < lo else (hi if value > hi else value)


def flatten_to_rgb(im: Image.Image, fallback_paper: tuple[int, int, int]) -> Image.Image:
    if im.mode in ("RGBA", "LA") or ("transparency" in im.info):
        rgba = im.convert("RGBA")
        bg = Image.new("RGBA", rgba.size, (*fallback_paper, 255))
        return Image.alpha_composite(bg, rgba).convert("RGB")
    return im.convert("RGB")


def sample_corner_paper(rgb: Image.Image) -> tuple[tuple[float, float, float], float]:
    w, h = rgb.size
    pts = [(4, 4), (max(0, w - 5), 4), (4, max(0, h - 5)), (max(0, w - 5), max(0, h - 5))]
    cols = [rgb.getpixel(p) for p in pts]
    pr = sum(c[0] for c in cols) / 4.0
    pg = sum(c[1] for c in cols) / 4.0
    pb = sum(c[2] for c in cols) / 4.0
    p_lum = 0.299 * pr + 0.587 * pg + 0.114 * pb
    return (pr, pg, pb), p_lum


def find_source_files(incoming_dir: Path) -> dict[str, Path]:
    """仅匹配精确主干名（如 H1.png、T3.jpg），避免误吸旧版 H1-remastered.png 或 F1–F4.png。"""
    if not incoming_dir.is_dir():
        return {}
    by_stem: dict[str, Path] = {}
    for entry in sorted(incoming_dir.iterdir()):
        if not entry.is_file() or entry.suffix.lower() not in IMAGE_EXTS:
            continue
        key = entry.stem.upper()
        prev = by_stem.get(key)
        if prev is None or (prev.suffix.lower() != ".png" and entry.suffix.lower() == ".png"):
            by_stem[key] = entry
    return by_stem


def flood_fill(is_paper: list[list[bool]], w: int, h: int, seeds: list[tuple[int, int]]) -> list[list[bool]]:
    bg = [[False] * w for _ in range(h)]
    q: deque[tuple[int, int]] = deque()
    for sx, sy in seeds:
        if 0 <= sx < w and 0 <= sy < h and is_paper[sy][sx] and not bg[sy][sx]:
            bg[sy][sx] = True
            q.append((sx, sy))
    while q:
        cx, cy = q.popleft()
        for nx, ny in ((cx + 1, cy), (cx - 1, cy), (cx, cy + 1), (cx, cy - 1)):
            if 0 <= nx < w and 0 <= ny < h and is_paper[ny][nx] and not bg[ny][nx]:
                bg[ny][nx] = True
                q.append((nx, ny))
    return bg


def extract_wire_open_bg(
    is_paper: list[list[bool]],
    px,
    w: int,
    h: int,
) -> list[list[bool]]:
    """纯线条物件（回形针/乱线木梳）镂空纸底，同时避开电光蓝区块内部微小白色字母。"""
    bg = [[False] * w for _ in range(h)]
    seen = [[False] * w for _ in range(h)]
    for y in range(h):
        for x in range(w):
            if not is_paper[y][x] or seen[y][x]:
                continue
            q = deque([(x, y)])
            seen[y][x] = True
            comp: list[tuple[int, int]] = []
            touches_blue = False
            touches_border = False
            while q:
                cx, cy = q.popleft()
                comp.append((cx, cy))
                if cx == 0 or cy == 0 or cx == w - 1 or cy == h - 1:
                    touches_border = True
                for nx, ny in ((cx + 1, cy), (cx - 1, cy), (cx, cy + 1), (cx, cy - 1)):
                    if not (0 <= nx < w and 0 <= ny < h):
                        continue
                    if is_paper[ny][nx]:
                        if not seen[ny][nx]:
                            seen[ny][nx] = True
                            q.append((nx, ny))
                    else:
                        r, _, b = px[nx, ny]
                        if (b - r) > 35:
                            touches_blue = True
            # 若是完全被蓝墨包围的小白字（非边界且<500px），保持内部实体白色不打洞
            if touches_border or len(comp) >= 500 or not touches_blue:
                for cx, cy in comp:
                    bg[cy][cx] = True
    return bg


def cutout_rgba(src_im: Image.Image, cfg: CutoutConfig) -> Image.Image:
    """将原稿抠成背景透明 RGBA，边缘 2px 做去纸底反混合抗锯齿，内部封闭留白贴合 #FAF8F0。"""
    rgb = flatten_to_rgb(src_im, DAY_PAPER)
    w, h = rgb.size
    px = rgb.load()
    (pr, pg, pb), p_lum = sample_corner_paper(rgb)
    lum_cutoff = p_lum - 24.0

    is_paper = [[False] * w for _ in range(h)]
    for y in range(h):
        row = is_paper[y]
        for x in range(w):
            r, g, b = px[x, y]
            lum = 0.299 * r + 0.587 * g + 0.114 * b
            if lum >= lum_cutoff and (b - r) <= 14:
                row[x] = True

    if cfg.mode == "wire_open":
        bg = extract_wire_open_bg(is_paper, px, w, h)
    else:
        seeds: list[tuple[int, int]] = []
        for x in range(w):
            seeds.append((x, 0))
            seeds.append((x, h - 1))
        for y in range(h):
            seeds.append((0, y))
            seeds.append((w - 1, y))
        if cfg.mode == "holes_top":
            ylim = int(cfg.top_cutoff * h)
            for y in range(ylim):
                for x in range(w):
                    if is_paper[y][x]:
                        seeds.append((x, y))
        elif cfg.mode == "holes_seeds":
            for fx, fy in cfg.seeds:
                cx, cy = round(fx * w), round(fy * h)
                found = False
                for radius in range(0, 18, 3):
                    for dx in range(-radius, radius + 1, 3):
                        for dy in range(-radius, radius + 1, 3):
                            tx, ty = cx + dx, cy + dy
                            if 0 <= tx < w and 0 <= ty < h and is_paper[ty][tx]:
                                seeds.append((tx, ty))
                                found = True
                                break
                        if found:
                            break
                    if found:
                        break
        bg = flood_fill(is_paper, w, h, seeds)

    # 标记距 bg 2px 邻域内的边缘抗锯齿带
    near_bg = [[False] * w for _ in range(h)]
    for y in range(h):
        y0 = max(0, y - 2)
        y1 = min(h - 1, y + 2)
        for x in range(w):
            if bg[y][x]:
                continue
            x0 = max(0, x - 2)
            x1 = min(w - 1, x + 2)
            found = False
            for yy in range(y0, y1 + 1):
                for xx in range(x0, x1 + 1):
                    if bg[yy][xx]:
                        found = True
                        break
                if found:
                    break
            near_bg[y][x] = found

    ir, ig, ib = INNER_PAPER
    out_px = [(0, 0, 0, 0)] * (w * h)
    denom = max(1.0, p_lum - 28.0)

    for y in range(h):
        row_offset = y * w
        bg_row = bg[y]
        edge_row = near_bg[y]
        for x in range(w):
            if bg_row[x]:
                continue
            r, g, b = px[x, y]
            lum = 0.299 * r + 0.587 * g + 0.114 * b

            if edge_row[x]:
                if (b - r) > 18:
                    alpha = clamp((b - r) / 140.0, 0.0, 1.0)
                else:
                    alpha = clamp((p_lum - lum) / denom, 0.0, 1.0)
                if alpha <= 0.015:
                    continue
                if alpha >= 0.995:
                    out_px[row_offset + x] = (r, g, b, 255)
                else:
                    # 从边界像素反解出未混纸底的原色，彻底去掉亮白毛边
                    nr = int(round(clamp((r - (1.0 - alpha) * pr) / alpha, 0.0, 255.0)))
                    ng = int(round(clamp((g - (1.0 - alpha) * pg) / alpha, 0.0, 255.0)))
                    nb = int(round(clamp((b - (1.0 - alpha) * pb) / alpha, 0.0, 255.0)))
                    out_px[row_offset + x] = (nr, ng, nb, int(round(alpha * 255)))
            else:
                if (b - r) <= 12 and lum >= (p_lum - 20.0):
                    t = clamp((lum - (p_lum - 20.0)) / 18.0, 0.0, 1.0)
                    nr = int(round(r * (1.0 - t) + ir * t))
                    ng = int(round(g * (1.0 - t) + ig * t))
                    nb = int(round(b * (1.0 - t) + ib * t))
                    out_px[row_offset + x] = (nr, ng, nb, 255)
                else:
                    out_px[row_offset + x] = (r, g, b, 255)

    res = Image.new("RGBA", (w, h))
    res.putdata(out_px)
    return res


def alpha_bbox(im: Image.Image, threshold: int = 16) -> tuple[int, int, int, int] | None:
    w, h = im.size
    a = im.getchannel("A")
    px = a.load()
    min_x, min_y, max_x, max_y = w, h, -1, -1
    for y in range(h):
        for x in range(w):
            if px[x, y] > threshold:
                if x < min_x:
                    min_x = x
                if y < min_y:
                    min_y = y
                if x > max_x:
                    max_x = x
                if y > max_y:
                    max_y = y
    if max_x < 0:
        return None
    return (min_x, min_y, max_x + 1, max_y + 1)


def fit_transparent(cutout: Image.Image, target: WebpTarget) -> Image.Image:
    tw, th = target.size
    if target.preserve_frame:
        src = cutout
    else:
        bbox = alpha_bbox(cutout, threshold=16)
        src = cutout.crop(bbox) if bbox is not None else cutout

    max_w = max(1, round(tw * target.margin_ratio))
    max_h = max(1, round(th * target.margin_ratio))
    scale = min(max_w / src.width, max_h / src.height)
    nw = max(1, round(src.width * scale))
    nh = max(1, round(src.height * scale))
    resized = src.resize((nw, nh), Image.Resampling.LANCZOS)

    canvas = Image.new("RGBA", (tw, th), (0, 0, 0, 0))
    ox = (tw - nw) // 2
    oy = (th - nh) // 2 + round(target.y_shift_ratio * th)
    oy = max(0, min(th - nh, oy))
    canvas.paste(resized, (ox, oy))
    return canvas


def calibrate_share_jpeg(src_im: Image.Image, size: tuple[int, int], paper: tuple[int, int, int]) -> Image.Image:
    """导出供后端 share_preview.py 使用的不透明 #FBF9F7 暖白纸底分享大图，含中央 1:1 安全区。"""
    rgb = flatten_to_rgb(src_im, paper)
    pr, pg, pb = paper
    out = []
    for r, g, b in rgb.getdata():
        lum = 0.299 * r + 0.587 * g + 0.114 * b
        if (b - r) <= 12 and lum >= 212.0:
            t = clamp((lum - 212.0) / 18.0, 0.0, 1.0)
            out.append((
                int(round(r * (1.0 - t) + pr * t)),
                int(round(g * (1.0 - t) + pg * t)),
                int(round(b * (1.0 - t) + pb * t)),
            ))
        else:
            out.append((r, g, b))
    cal = Image.new("RGB", rgb.size)
    cal.putdata(out)

    tw, th = size
    max_w = round(tw * 0.96)
    max_h = round(th * 0.96)
    scale = min(max_w / cal.width, max_h / cal.height)
    nw = round(cal.width * scale)
    nh = round(cal.height * scale)
    resized = cal.resize((nw, nh), Image.Resampling.LANCZOS)
    canvas = Image.new("RGB", size, paper)
    canvas.paste(resized, ((tw - nw) // 2, (th - nh) // 2))
    return canvas


def share_center_square_ok(rgb: Image.Image) -> tuple[bool, int, int, int, int]:
    tw, th = rgb.size
    safe_left = (tw - th) // 2
    safe_right = safe_left + th
    px = rgb.load()
    min_x, max_x = tw, -1
    for y in range(th):
        for x in range(tw):
            r, g, b = px[x, y]
            if (0.299 * r + 0.587 * g + 0.114 * b) < 212.0 or (b - r) > 25:
                if x < min_x:
                    min_x = x
                if x > max_x:
                    max_x = x
    return (min_x >= safe_left and max_x <= safe_right, min_x, max_x, safe_left, safe_right)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--incoming", type=Path, default=DEFAULT_INCOMING)
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT)
    args = parser.parse_args()

    sources = find_source_files(args.incoming)
    args.out.mkdir(parents=True, exist_ok=True)

    cutout_cache: dict[str, Image.Image] = {}
    pending: list[str] = []
    exported_count = 0

    print(f"Incoming dir: {args.incoming}")
    print(f"Output dir:   {args.out}\n")
    print(f"{'SLOT':<5} {'OUTPUT':<26} {'SIZE':<11} {'MODE':<12} {'STATUS'}")
    print("-" * 88)

    for target in (*TARGETS, *FILM_FRAMES):
        src_path = sources.get(target.slot)
        size_str = f"{target.size[0]}x{target.size[1]}"
        cfg = SLOT_CUTOUTS[target.slot]
        if src_path is None:
            if target.slot not in pending:
                pending.append(target.slot)
            print(f"{target.slot:<5} {target.out_name:<26} {size_str:<11} {cfg.mode:<12} PENDING")
            continue

        cutout = cutout_cache.get(target.slot)
        if cutout is None:
            with Image.open(src_path) as raw:
                cutout = cutout_rgba(raw, cfg)
            cutout_cache[target.slot] = cutout

        out_im = fit_transparent(cutout, target)
        out_path = args.out / target.out_name
        out_im.save(out_path, "WEBP", **WEBP_OPTS)
        exported_count += 1
        corner_a = out_im.getpixel((2, 2))[3]
        print(f"{target.slot:<5} {target.out_name:<26} {size_str:<11} {cfg.mode:<12} DONE (src={src_path.name} cornerA={corner_a})")

    # 额外为后端 share_preview.py 保留不透明暖白分享大图
    if "H1" in sources:
        with Image.open(sources["H1"]) as raw_h1:
            share_jpg = calibrate_share_jpeg(raw_h1, (2800, 1575), DAY_PAPER)
        share_path = args.out / "hero-study.jpg"
        share_jpg.save(share_path, "JPEG", **JPEG_OPTS)
        ok, x0, x1, sl, sr = share_center_square_ok(share_jpg)
        exported_count += 1
        print(f"{'H1':<5} {'hero-study.jpg':<26} {'2800x1575':<11} {'share_jpg':<12} DONE (1:1_safe={'PASS' if ok else 'WARN'} x=[{x0}..{x1}] in [{sl}..{sr}])")

    # 清理不再被引用的旧款夜间 JPG 导出，避免混淆
    obsolete = (
        "hero-study-1360.jpg", "two-views-a-surface.jpg", "two-views-b-inside.jpg",
        "film-cover-blackbox.jpg", "trio-1-read.jpg", "trio-2-code.jpg", "trio-3-write.jpg",
        "film-1.jpg", "film-2.jpg", "film-3.jpg", "film-4.jpg",
        "collage-1.jpg", "collage-2.jpg", "collage-3.jpg", "collage-4.jpg", "collage-5.jpg", "collage-6.jpg",
    )
    removed = 0
    for name in obsolete:
        p = args.out / name
        if p.exists():
            p.unlink()
            removed += 1

    print("-" * 88)
    print(f"Exported {exported_count} files ({removed} obsolete JPGs cleaned). Pending slots: {', '.join(pending) or 'None'}")


if __name__ == "__main__":
    main()
