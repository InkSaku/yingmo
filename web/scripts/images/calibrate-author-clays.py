#!/usr/bin/env python3
"""校准并导出映墨首页底部另两尊哑光灰泥塑（`author-clay-code.jpg` 与 `author-clay-done.jpg`）。

以 `web/src/assets/story/author-clay.jpg` 为唯一材质、泥色、纯白底与底部基线基准，
对 `web/src/assets/story/incoming/` 中的 `author-clay-code-raw.*` 与 `author-clay-done-raw.*` 做：
1. 外部背景提纯为严格 `#FFFFFF`（消除 multiply 浅灰方框），并自然保留底部向右侧延伸的柔和阴影；
2. 泥体中间调与暖灰比例对齐 `author-clay.jpg`（保护深炭黑瞳孔与高光不被洗淡）；
3. 统一缩放到 1200×1200 并对齐底部基线（y = 981 / 1200）；
4. 生成 `#F5F3EB` 纸面 `multiply` 叠色预览图 `qa-output/author-clays/preview-on-paper.png`。

用法：
    python3 web/scripts/images/calibrate-author-clays.py
"""

from __future__ import annotations

import argparse
from dataclasses import dataclass
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

REPO_ROOT = Path(__file__).resolve().parents[3]
WEB_ROOT = REPO_ROOT / "web"
STORY_DIR = WEB_ROOT / "src/assets/story"
DEFAULT_INCOMING = STORY_DIR / "incoming"
DEFAULT_PREVIEW = REPO_ROOT / "qa-output/author-clays/preview-on-paper.png"

OUT_SIZE = 1200
BASELINE_Y = 981
JPEG_OPTS = {"quality": 88, "optimize": True, "progressive": True}
PAPER_RGB = (245, 243, 235)  # #F5F3EB
RAW_EXTS = (".png", ".jpg", ".jpeg", ".webp")


@dataclass(frozen=True)
class ClaySpec:
    stem: str
    out_name: str
    fit_mode: str  # "width" or "height"
    target_ratio: float
    x_bias: float = 0.0


SPECS: tuple[ClaySpec, ...] = (
    # 半身 + 笔记本：横向偏宽，取 72% 宽（高约 60%），头部尺度与原像匹配
    ClaySpec("author-clay-code-raw", "author-clay-code.jpg", fit_mode="width", target_ratio=0.72, x_bias=-0.01),
    # 全身站立 + 悬浮星：纵向偏高，连星星总高取 72%，避免全身在同栏里显得太小
    ClaySpec("author-clay-done-raw", "author-clay-done.jpg", fit_mode="height", target_ratio=0.72, x_bias=-0.03),
)


def smoothstep(edge0: float, edge1: float, x: np.ndarray) -> np.ndarray:
    t = np.clip((x - edge0) / max(1e-6, edge1 - edge0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def find_raw_file(incoming_dir: Path, stem: str) -> Path:
    for ext in RAW_EXTS:
        candidate = incoming_dir / f"{stem}{ext}"
        if candidate.is_file():
            return candidate
    raise FileNotFoundError(f"Missing raw clay image for {stem} in {incoming_dir}")


def measure_clay_reference(ref_path: Path) -> tuple[np.ndarray, np.ndarray]:
    arr = np.array(Image.open(ref_path).convert("RGB"), dtype=np.float32)
    lum = 0.299 * arr[:, :, 0] + 0.587 * arr[:, :, 1] + 0.114 * arr[:, :, 2]
    clay_px = arr[(lum > 95.0) & (lum < 215.0)]
    mean_rgb = clay_px.mean(axis=0)
    median_rgb = np.median(clay_px, axis=0)
    return mean_rgb, median_rgb


def clean_backdrop_and_match_tone(
    raw_im: Image.Image,
    ref_mean_rgb: np.ndarray,
) -> tuple[np.ndarray, np.ndarray]:
    """提纯纯白外部底色、保护柔和地面阴影，并将泥体色温/亮度对齐基准泥塑。"""
    arr = np.array(raw_im.convert("RGB"), dtype=np.float32)
    h, w, _ = arr.shape
    lum = 0.299 * arr[:, :, 0] + 0.587 * arr[:, :, 1] + 0.114 * arr[:, :, 2]
    chroma = arr.max(axis=2) - arr.min(axis=2)

    # 1. 定位主体（不含浅灰地面投影）
    body_mask = (lum < 212.0) | (chroma > 16.0)
    ys, xs = np.where(body_mask)
    if len(ys) == 0:
        raise ValueError("Failed to locate sculpture body pixels")
    bx0, bx1 = int(xs.min()), int(xs.max())
    by0, by1 = int(ys.min()), int(ys.max())

    # 2. 对泥体中间调做暖灰色彩与亮度对齐（保护深瞳孔 < 65 与白色底 > 235）
    clay_mask = (lum > 95.0) & (lum < 215.0) & (chroma < 28.0)
    w_low = smoothstep(55.0, 98.0, lum)
    w_high = 1.0 - smoothstep(205.0, 238.0, lum)
    clay_weight = (w_low * w_high)[:, :, None]

    # 两轮残差对齐，使泥体均值精确贴合基准泥塑的暖灰 RGB
    toned = arr.copy()
    for _ in range(2):
        t_lum = 0.299 * toned[:, :, 0] + 0.587 * toned[:, :, 1] + 0.114 * toned[:, :, 2]
        t_mask = (t_lum > 95.0) & (t_lum < 215.0) & (chroma < 28.0)
        cur_mean = toned[t_mask].mean(axis=0)
        delta_rgb = ref_mean_rgb - cur_mean
        toned = np.clip(toned + clay_weight * delta_rgb[None, None, :], 0.0, 255.0)
    toned_lum = 0.299 * toned[:, :, 0] + 0.587 * toned[:, :, 1] + 0.114 * toned[:, :, 2]

    # 3. 构建柔和投影区掩码：只在主体轮廓外延及底部右延的地面阴影区允许保留浅灰投影
    body_pil = Image.fromarray(body_mask.astype(np.uint8) * 255)
    # 围绕主体的 14px 柔和抗锯齿光晕
    body_halo = np.array(body_pil.filter(ImageFilter.GaussianBlur(radius=6.0)), dtype=np.float32) / 255.0

    # 地面投影区域：集中在脚底/底座基线附近、向右自然淡出
    yy, xx = np.mgrid[0:h, 0:w]
    shad_y0 = by1 - round(0.08 * (by1 - by0))
    shad_y1 = min(h - 1, by1 + round(0.055 * (by1 - by0)))
    shad_x0 = max(0, bx0 - round(0.04 * (bx1 - bx0)))
    shad_x1 = min(w - 1, bx1 + round(0.18 * (bx1 - bx0)))
    in_ground = (
        smoothstep(shad_y0 - 20, shad_y0 + 12, yy.astype(np.float32))
        * (1.0 - smoothstep(shad_y1 - 14, shad_y1 + 12, yy.astype(np.float32)))
        * smoothstep(shad_x0 - 12, shad_x0 + 16, xx.astype(np.float32))
        * (1.0 - smoothstep(shad_x1 - 45, shad_x1 + 10, xx.astype(np.float32)))
    )
    keep_shadow = np.clip(np.maximum(body_halo, in_ground * 0.92), 0.0, 1.0)

    # 阴影区之外：只要亮度 >= 232 全部平滑推到纯白 255；
    # 阴影区之内：亮于 247 的微弱 JPEG 底噪平滑推到纯白 255，保留真实渐变阴影。
    outside_lift = smoothstep(230.0, 244.0, toned_lum) * (1.0 - keep_shadow)
    global_noise_lift = smoothstep(245.0, 252.0, toned_lum)
    white_mix = np.clip(np.maximum(outside_lift, global_noise_lift), 0.0, 1.0)[:, :, None]

    cleaned = toned * (1.0 - white_mix) + 255.0 * white_mix
    # 将阴影区域中极轻微的高亮残留背景色差中和为中性浅灰投影
    cleaned_lum = 0.299 * cleaned[:, :, 0] + 0.587 * cleaned[:, :, 1] + 0.114 * cleaned[:, :, 2]
    bright_shadow = (cleaned_lum > 236.0) & (cleaned_lum < 254.5)
    if np.any(bright_shadow):
        neutral = cleaned_lum[:, :, None]
        t_neutral = smoothstep(236.0, 248.0, cleaned_lum)[:, :, None] * 0.65
        cleaned = cleaned * (1.0 - t_neutral) + neutral * t_neutral

    return np.clip(np.round(cleaned), 0, 255).astype(np.uint8), body_mask


def compose_aligned(
    cleaned_rgb: np.ndarray,
    body_mask: np.ndarray,
    spec: ClaySpec,
) -> Image.Image:
    """按主体尺寸比例缩放并对齐到底部基线 BASELINE_Y，四周保持纯白。"""
    h, w, _ = cleaned_rgb.shape
    by, bx = np.where(body_mask)
    bx0, bx1 = int(bx.min()), int(bx.max())
    by0, by1 = int(by.min()), int(by.max())
    bw = bx1 - bx0 + 1
    bh = by1 - by0 + 1

    # 裁剪框向底部和右侧适当留足阴影空间
    pad_l = min(bx0, round(0.08 * w))
    pad_t = min(by0, round(0.08 * h))
    pad_r = min(w - 1 - bx1, round(0.18 * w))
    pad_b = min(h - 1 - by1, round(0.08 * h))

    cx0 = bx0 - pad_l
    cy0 = by0 - pad_t
    cx1 = bx1 + pad_r + 1
    cy1 = by1 + pad_b + 1

    crop_im = Image.fromarray(cleaned_rgb[cy0:cy1, cx0:cx1])

    # 按主体目标宽/高占 1200 画幅的比例确定缩放倍率
    if spec.fit_mode == "width":
        scale = (spec.target_ratio * OUT_SIZE) / bw
    else:
        scale = (spec.target_ratio * OUT_SIZE) / bh

    nw = max(1, round(crop_im.width * scale))
    nh = max(1, round(crop_im.height * scale))
    resized = crop_im.resize((nw, nh), Image.Resampling.LANCZOS)

    # 将缩放后的贴图边角微噪清为纯白，再贴到纯白 1200×1200 画布上
    r_arr = np.array(resized, dtype=np.float32)
    r_lum = 0.299 * r_arr[:, :, 0] + 0.587 * r_arr[:, :, 1] + 0.114 * r_arr[:, :, 2]
    # 外圈 16px 过渡至 255，避免贴合线出现痕迹
    yy, xx = np.mgrid[0:nh, 0:nw]
    edge_dist = np.minimum(np.minimum(xx, nw - 1 - xx), np.minimum(yy, nh - 1 - yy)).astype(np.float32)
    edge_fade = 1.0 - smoothstep(0.0, 18.0, edge_dist)
    noise_lift = smoothstep(247.0, 253.0, r_lum)
    mix_w = np.clip(np.maximum(edge_fade, noise_lift), 0.0, 1.0)[:, :, None]
    r_arr = r_arr * (1.0 - mix_w) + 255.0 * mix_w
    resized_clean = Image.fromarray(np.clip(np.round(r_arr), 0, 255).astype(np.uint8))

    # 主体在 resized 内的相对包围盒，用于精准居中与基线对齐
    body_center_x_in_crop = (bx0 + bx1) * 0.5 - cx0
    body_bottom_y_in_crop = by1 - cy0

    ox = round(OUT_SIZE * (0.5 + spec.x_bias) - body_center_x_in_crop * scale)
    oy = round(BASELINE_Y - body_bottom_y_in_crop * scale)

    # 防越界保护（保证四边留足 24px 纯白安全边）
    ox = max(24, min(OUT_SIZE - nw - 24, ox))
    oy = max(24, min(OUT_SIZE - nh - 24, oy))

    canvas = Image.new("RGB", (OUT_SIZE, OUT_SIZE), (255, 255, 255))
    canvas.paste(resized_clean, (ox, oy))

    # 强制最外圈 24px 绝对纯白
    out_arr = np.array(canvas)
    out_arr[:24, :] = 255
    out_arr[-24:, :] = 255
    out_arr[:, :24] = 255
    out_arr[:, -24:] = 255
    return Image.fromarray(out_arr)


def verify_and_report(name: str, path: Path) -> np.ndarray:
    arr = np.array(Image.open(path).convert("RGB"))
    h, w, _ = arr.shape
    border = np.concatenate([
        arr[:24, :].reshape(-1, 3),
        arr[-24:, :].reshape(-1, 3),
        arr[:, :24].reshape(-1, 3),
        arr[:, -24:].reshape(-1, 3),
    ])
    bmin = border.min(axis=0)
    if not np.all(bmin == 255):
        raise RuntimeError(f"{name} border is not pure white: min={bmin.tolist()}")

    lum = 0.299 * arr[:, :, 0] + 0.587 * arr[:, :, 1] + 0.114 * arr[:, :, 2]
    body = lum < 212.0
    by, bx = np.where(body)
    clay = arr[(lum > 95.0) & (lum < 215.0)]
    clay_mean = clay.mean(axis=0).round(1)
    clay_med = np.median(clay, axis=0).round(1)
    print(
        f"{name:<22} {w}x{h} border_min={bmin.tolist()} "
        f"body=({bx.min()},{by.min()})..({bx.max()},{by.max()}) "
        f"w={100*(bx.max()-bx.min())/w:.1f}% h={100*(by.max()-by.min())/h:.1f}% "
        f"bot={by.max()} clay_med={clay_med.tolist()} clay_mean={clay_mean.tolist()}"
    )
    return arr


def build_paper_preview(paths: list[Path], out_path: Path) -> None:
    """将三尊泥塑按 mix-blend-mode: multiply 合成到 #F5F3EB 暖米纸，核对无白框与基线对齐。"""
    card_w, gap, pad_x, pad_y = 360, 48, 64, 56
    total_w = pad_x * 2 + card_w * len(paths) + gap * (len(paths) - 1)
    total_h = pad_y * 2 + card_w
    paper = np.full((total_h, total_w, 3), PAPER_RGB, dtype=np.float32)

    for idx, p in enumerate(paths):
        tile = np.array(
            Image.open(p).convert("RGB").resize((card_w, card_w), Image.Resampling.LANCZOS),
            dtype=np.float32,
        )
        x0 = pad_x + idx * (card_w + gap)
        y0 = pad_y
        paper[y0 : y0 + card_w, x0 : x0 + card_w] = (
            paper[y0 : y0 + card_w, x0 : x0 + card_w] * tile / 255.0
        )

    out_path.parent.mkdir(parents=True, exist_ok=True)
    Image.fromarray(np.clip(np.round(paper), 0, 255).astype(np.uint8)).save(out_path, "PNG")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--incoming", type=Path, default=DEFAULT_INCOMING)
    parser.add_argument("--out", type=Path, default=STORY_DIR)
    parser.add_argument("--preview", type=Path, default=DEFAULT_PREVIEW)
    args = parser.parse_args()

    ref_path = args.out / "author-clay.jpg"
    if not ref_path.is_file():
        raise FileNotFoundError(f"Missing baseline sculpture: {ref_path}")

    ref_mean_rgb, ref_median_rgb = measure_clay_reference(ref_path)
    print(f"Reference clay mean={ref_mean_rgb.round(1).tolist()} median={ref_median_rgb.round(1).tolist()}")
    print("-" * 96)
    verify_and_report("author-clay.jpg", ref_path)

    exported: list[Path] = [ref_path]
    for spec in SPECS:
        raw_path = find_raw_file(args.incoming, spec.stem)
        with Image.open(raw_path) as raw_im:
            cleaned, body_mask = clean_backdrop_and_match_tone(raw_im, ref_mean_rgb)
        aligned = compose_aligned(cleaned, body_mask, spec)
        out_path = args.out / spec.out_name
        aligned.save(out_path, "JPEG", **JPEG_OPTS)
        verify_and_report(spec.out_name, out_path)
        exported.append(out_path)

    build_paper_preview(exported, args.preview)
    print("-" * 96)
    print(f"Paper multiply preview saved to: {args.preview}")


if __name__ == "__main__":
    main()
