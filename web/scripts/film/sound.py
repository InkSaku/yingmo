"""Synthesize the film's understated foley track from the cue list the renderer exports.

python3 web/scripts/film/sound.py   (reads qa-output/brand-film/cues.json, writes sound.wav)

Every sound is generated: dry pen scratch, paper snaps, a latch, comb teeth, one ink-drop
plink and a soft low tone under the lockup. Nothing is sampled.
"""
import json
import wave
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parents[3]
OUT = ROOT / 'qa-output/brand-film'
SR = 48000
rng = np.random.default_rng(7)


def t_axis(dur):
    return np.arange(int(dur * SR)) / SR


def noise(dur):
    return rng.standard_normal(int(dur * SR))


def onepole_lp(x, fc):
    a = np.exp(-2 * np.pi * fc / SR)
    y = np.empty_like(x)
    acc = 0.0
    for i, v in enumerate(x):
        acc = (1 - a) * v + a * acc
        y[i] = acc
    return y


def bandpass(x, lo, hi):
    return onepole_lp(x, hi) - onepole_lp(x, lo)


def sweep_bp(x, f0, f1, q=1.6):
    """State-variable band-pass whose centre glides from f0 to f1."""
    n = len(x)
    f = np.geomspace(f0, f1, n)
    y = np.empty(n)
    low = band = 0.0
    for i in range(n):
        g = 2 * np.sin(np.pi * f[i] / SR)
        high = x[i] - low - band / q
        band += g * high
        low += g * band
        y[i] = band
    return y


def env(dur, attack, decay):
    t = t_axis(dur)
    a = np.clip(t / max(attack, 1e-4), 0, 1)
    return a * np.exp(-np.maximum(t - attack, 0) / decay)


def ping(freq, dur, decay, glide=1.0):
    t = t_axis(dur)
    f = freq * np.power(glide, t / dur)
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / decay)


def tick(g, *_):
    return g * 0.25 * (bandpass(noise(0.03), 2500, 9000) * env(0.03, 0.0005, 0.004) + 0.4 * ping(3200, 0.03, 0.008))


def snap(g, *_):
    body = 0.5 * ping(180, 0.08, 0.025, 0.7)
    crack = bandpass(noise(0.08), 900, 6500) * env(0.08, 0.0008, 0.009)
    return g * 0.5 * (crack * 1.4 + body)


def plink(g, *_):
    return g * 0.42 * (ping(1450, 0.24, 0.07, 0.48) + 0.3 * ping(2900, 0.24, 0.03, 0.5) + 0.2 * bandpass(noise(0.24), 1500, 6000) * env(0.24, 0.0005, 0.004))


def swell(g, *_):
    d = 0.42
    t = t_axis(d)
    return g * 0.18 * onepole_lp(noise(d), 700) * np.sin(np.pi * t / d) ** 2 * 3


def paper(g, *_):
    return g * 0.22 * bandpass(noise(0.12), 1800, 7000) * env(0.12, 0.008, 0.03)


def rise(g, *_):
    d = 0.32
    t = t_axis(d)
    shape = (t / d) ** 2.2 * (1 - np.exp(-(d - t) / 0.01))
    return g * 0.5 * sweep_bp(noise(d), 260, 3600) * shape


def whoosh(g, *_):
    d = 0.3
    return g * 0.45 * sweep_bp(noise(d), 2600, 380) * env(d, 0.03, 0.09)


def click(g, *_):
    a = bandpass(noise(0.04), 1500, 9000) * env(0.04, 0.0004, 0.003) + 0.5 * ping(2200, 0.04, 0.006)
    out = np.zeros(int(0.06 * SR))
    out[: len(a)] += a
    k = int(0.009 * SR)
    out[k : k + len(a)] += 0.6 * a[: len(out) - k]
    return g * 0.32 * out


def thump(g, *_):
    return g * 0.6 * (ping(72, 0.32, 0.09, 0.62) + 0.15 * bandpass(noise(0.32), 200, 1200) * env(0.32, 0.001, 0.01))


def scratch(g, dur=0.15, *_):
    d = max(0.05, dur)
    n = noise(d)
    grain = onepole_lp(np.abs(rng.standard_normal(len(n))), 38)
    grain = grain / (grain.max() + 1e-9)
    t = t_axis(d)
    shape = np.clip(t / 0.012, 0, 1) * np.clip((d - t) / 0.03, 0, 1)
    return g * 0.2 * bandpass(n, 2600, 8500) * (0.35 + grain) * shape


def hum(g, dur=0.4, *_):
    t = t_axis(dur)
    tone = np.sin(2 * np.pi * 110 * t + 0.3 * np.sin(2 * np.pi * 5 * t)) + 0.4 * np.sin(2 * np.pi * 220 * t)
    return g * 0.07 * tone * np.sin(np.pi * t / dur) ** 2


def latch(g, *_):
    def one():
        metal = sum(a * ping(f, 0.16, dcy) for f, a, dcy in [(2830, 1, 0.05), (4170, 0.6, 0.035), (5960, 0.35, 0.025)])
        return bandpass(noise(0.16), 1500, 9000) * env(0.16, 0.0004, 0.004) + 0.3 * metal
    a = one()
    out = np.zeros(int(0.26 * SR))
    out[: len(a)] += a
    k = int(0.07 * SR)
    out[k : k + len(a)] += 0.8 * a[: len(out) - k]
    return g * 0.36 * out


def blip(g, idx=0, *_):
    f = [660, 880, 1175][int(idx) % 3]
    return g * 0.18 * ping(f, 0.16, 0.05) * np.clip(t_axis(0.16) / 0.004, 0, 1)


def typing(g, dur=0.2, *_):
    out = np.zeros(int((dur + 0.05) * SR))
    t = 0.0
    while t < dur:
        k = int(t * SR)
        a = bandpass(noise(0.02), 2000, 8000) * env(0.02, 0.0003, 0.003)
        out[k : k + len(a)] += a[: len(out) - k] * (0.6 + 0.4 * rng.random())
        t += 0.018 + 0.012 * rng.random()
    return g * 0.16 * out


def zip_(g, *_):
    out = np.zeros(int(0.3 * SR))
    for i in range(34):
        t = 0.22 * (i / 34) ** 0.8
        k = int(t * SR)
        a = bandpass(noise(0.012), 1200, 7000) * env(0.012, 0.0002, 0.002)
        out[k : k + len(a)] += a * (0.5 + 0.5 * np.sin(np.pi * i / 34))
    return g * 0.3 * out


def chime(g, *_):
    d = 1.4
    t = t_axis(d)
    tone = sum(a * np.sin(2 * np.pi * f * t) for f, a in [(220, 1), (330, 0.5), (440, 0.22), (659, 0.08)])
    return g * 0.16 * tone * np.clip(t / 0.02, 0, 1) * np.exp(-t / 0.55)


KINDS = {'tick': tick, 'snap': snap, 'plink': plink, 'swell': swell, 'paper': paper, 'rise': rise, 'whoosh': whoosh,
         'click': click, 'thump': thump, 'scratch': scratch, 'hum': hum, 'latch': latch, 'blip': blip, 'type': typing,
         'zip': zip_, 'chime': chime}


def main():
    meta = json.loads((OUT / 'cues.json').read_text())
    total = meta['frames'] / meta['fps']
    n = int(total * SR)
    mix = np.zeros((n, 2))
    for cue in meta['cues']:
        kind, at, gain, *extra = cue
        sig = KINDS[kind](gain, *extra)
        k = int(at * SR)
        if k >= n:
            continue
        sig = sig[: n - k]
        pan = np.clip(rng.normal(0, 0.18), -0.5, 0.5)
        mix[k : k + len(sig), 0] += sig * np.sqrt(0.5 - pan / 2) * 1.41
        mix[k : k + len(sig), 1] += sig * np.sqrt(0.5 + pan / 2) * 1.41
    room = onepole_lp(noise(total), 500)[:n]
    room = room / (np.abs(room).max() + 1e-9) * 0.006
    mix += room[:, None]
    fade = int(0.02 * SR)
    mix[:fade] *= np.linspace(0, 1, fade)[:, None]
    mix[-fade:] *= np.linspace(1, 0, fade)[:, None]
    mix = np.tanh(mix * 1.1) / np.tanh(1.1)
    mix *= 0.89 / (np.abs(mix).max() + 1e-9)
    pcm = (mix * 32767).astype('<i2')
    with wave.open(str(OUT / 'sound.wav'), 'wb') as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())
    print('wrote', OUT / 'sound.wav', f'{total:.2f}s')


main()
