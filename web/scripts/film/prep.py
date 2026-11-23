"""Derive the masks the brand film needs from the homepage ink illustrations.

python3 web/scripts/film/prep.py   ->  qa-output/brand-film/derived/

hero-base.png    hero-study.webp without the blue doorway and without the walker
hero-figure.png  the walker alone
hero-door.png    the doorway interior as a white alpha mask
write-blank.png  trio-3-write.webp with the blue spread printed back to paper white
"""
import json
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage as nd

ROOT = Path(__file__).resolve().parents[3]
INK = ROOT / 'web/src/assets/story/ink'
OUT = ROOT / 'qa-output/brand-film/derived'
OUT.mkdir(parents=True, exist_ok=True)


def disk(r):
    y, x = np.ogrid[-r:r + 1, -r:r + 1]
    return x * x + y * y <= r * r


def load(name):
    return np.array(Image.open(INK / name).convert('RGBA')).astype(np.float32)


def is_blue(a):
    r, g, b, al = a[..., 0], a[..., 1], a[..., 2], a[..., 3]
    return (b > 150) & (r < 120) & (g > 60) & (g < 205) & (al > 128)


def soften(mask, grow=1, sigma=0.7):
    m = nd.binary_dilation(mask, structure=disk(grow)) if grow else mask
    return np.clip(nd.gaussian_filter(m.astype(np.float32), sigma), 0, 1)


def save_rgba(arr, name):
    Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8)).save(OUT / name)


def largest(mask):
    lab, n = nd.label(mask)
    if n == 0:
        return mask
    sizes = nd.sum(mask, lab, range(1, n + 1))
    return lab == (int(np.argmax(sizes)) + 1)


meta = {}

# --- hero: doorway, walker, books -------------------------------------------
hero = load('hero-study.webp')
H, W = hero.shape[:2]
zone = np.zeros((H, W), bool)
zone[140:560, 650:965] = True
blue = is_blue(hero) & zone
door = nd.binary_closing(blue, structure=disk(4))
door = nd.binary_fill_holes(door)
door = largest(nd.binary_opening(door, structure=disk(1)))

opaque = hero[..., 3] > 40
fig_zone = np.zeros((H, W), bool)
fig_zone[255:668, 700:880] = True
around = nd.binary_dilation(door, structure=disk(2))
cand = opaque & fig_zone & ~around
# The doorway's floor line runs behind the walker; open it away, then grow back.
core = largest(nd.binary_opening(cand, structure=disk(4)))
figure = nd.binary_dilation(core, structure=disk(4)) & cand
figure = largest(nd.binary_fill_holes(figure))

door_soft = soften(door, 1)
fig_soft = soften(figure, 1, 0.6)

base = hero.copy()
removed = nd.binary_dilation(door, structure=disk(2)) | nd.binary_dilation(figure, structure=disk(3))
base[..., 3] *= 1 - removed
save_rgba(base, 'hero-base.png')

fig = hero.copy()
fig[..., 3] *= fig_soft
save_rgba(fig, 'hero-figure.png')

dm = np.zeros((H, W, 4), np.float32)
dm[..., :3] = 255
dm[..., 3] = soften(door, 2, 0.8) * 255
save_rgba(dm, 'hero-door.png')

ys, xs = np.where(door)
fys, fxs = np.where(figure)
meta['hero'] = {
    'size': [W, H],
    'door': [int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())],
    'figure': [int(fxs.min()), int(fys.min()), int(fxs.max()), int(fys.max())],
}

# --- write: the book before the drop lands ---------------------------------
write = load('trio-3-write.webp')
H, W = write.shape[:2]
zone = np.zeros((H, W), bool)
zone[660:H, :] = True
blue = is_blue(write) & zone
spread = nd.binary_closing(blue, structure=disk(3))
spread = nd.binary_fill_holes(spread)
spread = nd.binary_opening(spread, structure=disk(1))
s_soft = soften(spread, 1, 0.6)
blank = write.copy()
paper = np.array([250, 248, 240], np.float32)
for c in range(3):
    blank[..., c] = blank[..., c] * (1 - s_soft) + paper[c] * s_soft
save_rgba(blank, 'write-blank.png')
ys, xs = np.where(spread)
meta['write'] = {'size': [W, H], 'spread': [int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())]}

(OUT / 'meta.json').write_text(json.dumps(meta, indent=2))
print(json.dumps(meta, indent=2))
