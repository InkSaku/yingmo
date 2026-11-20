#!/usr/bin/env python3
"""把映墨首屏的截图透视贴到剧场二照片的笔记本电脑屏幕上（docs/HOME.md）。

剧场二「看到的」要让读者在照片里看到的就是映墨本身。原图屏幕上是生成时画的
JOURNAL，这里换成真实首屏；首屏改版后重跑一次即可。

在 web/ 运行（Pillow 来自后端的虚拟环境）：
    node scripts/qa/shoot.mjs scripts/images/hero-shot.json
    ../api/.venv/bin/python scripts/images/compose-screen.py ../qa-output/screen/hero-screen.png
"""

import argparse
from pathlib import Path

from PIL import Image, ImageDraw, ImageEnhance, ImageFilter

WEB = Path(__file__).resolve().parents[2]
BASE = WEB / "src/assets/story/source/two-views-desk-raw.jpg"
OUT = WEB / "src/assets/story/two-views-desk.jpg"

# 原图 1200×896 上屏幕可见区域的四个角：左上、右上、右下、左下（逐列逐行量过，屏幕略有透视）
SCREEN = [(544, 257), (1052, 260), (1040, 599), (525, 573)]
# 原图屏幕的白偏暖：把纸色 #F5F3EB 推到照片里屏幕的 (246, 239, 220)
WARM = (246 / 245, 239 / 243, 220 / 235)


def solve(rows, values):
    n = len(values)
    m = [row[:] + [value] for row, value in zip(rows, values)]
    for i in range(n):
        pivot = max(range(i, n), key=lambda r: abs(m[r][i]))
        m[i], m[pivot] = m[pivot], m[i]
        for r in range(n):
            if r != i:
                f = m[r][i] / m[i][i]
                m[r] = [a - f * b for a, b in zip(m[r], m[i])]
    return [m[i][n] / m[i][i] for i in range(n)]


def perspective(dst, src):
    rows, values = [], []
    for (x, y), (u, v) in zip(dst, src):
        rows += [[x, y, 1, 0, 0, 0, -u * x, -u * y], [0, 0, 0, x, y, 1, -v * x, -v * y]]
        values += [u, v]
    return solve(rows, values)


def compose(screenshot, base=BASE, out=OUT):
    photo = Image.open(base).convert("RGB")
    screen = Image.open(screenshot).convert("RGB")
    screen = ImageEnhance.Contrast(screen).enhance(0.92)
    screen = Image.merge("RGB", [band.point(lambda v, k=k: min(255, round(v * k))) for band, k in zip(screen.split(), WARM)])
    w, h = screen.size
    warped = screen.transform(photo.size, Image.PERSPECTIVE, perspective(SCREEN, [(0, 0), (w, 0), (w, h), (0, h)]), Image.BICUBIC)
    warped = warped.filter(ImageFilter.GaussianBlur(0.45))
    mask = Image.new("L", photo.size, 0)
    ImageDraw.Draw(mask).polygon(SCREEN, fill=255)
    mask = mask.filter(ImageFilter.GaussianBlur(0.6))
    photo.paste(warped, (0, 0), mask)
    photo.save(out, "JPEG", quality=80, optimize=True, progressive=True)
    return out


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("screenshot", type=Path, help="首屏截图，16:10（1440×900）")
    parser.add_argument("--out", type=Path, default=OUT)
    args = parser.parse_args()
    print(compose(args.screenshot, out=args.out))


if __name__ == "__main__":
    main()
