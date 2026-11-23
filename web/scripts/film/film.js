/* global document, window, Image, Path2D, DOMMatrix, performance, URLSearchParams */
// 映墨 · brand film. A deterministic canvas renderer: every frame is a pure
// function of time, so render.mjs can capture it frame by frame at 60fps.
//
// Acts: hook (0–1.40) · 读 (1.40–4.22) · 拆 (4.22–8.05) · 算 (8.05–10.85) · 写 + lockup (10.85–15.5)

export const W = 1920
export const H = 1080
export const FPS = 60
export const DURATION = 15.5
export const FRAMES = Math.round(DURATION * FPS)

const C = {
  paper: '#F5F3EB',
  sheet: '#FAF8F0',
  ink: '#141414',
  deep: '#080808',
  muted: '#6E6A61',
  blue: '#0085FC',
  hair: 'rgba(20,20,20,0.12)',
  rule: 'rgba(20,20,20,0.2)',
}
const MONO = '"SF Mono", ui-monospace, Menlo, monospace'
const SONG = '"Songti SC", "Noto Serif SC", serif'
const SANS = '"Plus Jakarta Sans", "PingFang SC", "Noto Sans SC", sans-serif'
const SERIF = '"Instrument Serif", "Songti SC", serif'

const INK = '../../src/assets/story/ink/'
const DER = '../../../qa-output/brand-film/derived/'
const SRC = {
  hero: DER + 'hero-base.png',
  figure: DER + 'hero-figure.png',
  door: DER + 'hero-door.png',
  blank: DER + 'write-blank.png',
  spy: INK + 'film-cover-blackbox.webp',
  boxA: INK + 'two-views-a-surface.webp',
  boxB: INK + 'two-views-b-inside.webp',
  read: INK + 'trio-1-read.webp',
  comb: INK + 'trio-2-code.webp',
  write: INK + 'trio-3-write.webp',
  c1: INK + 'collage-1.webp',
  c2: INK + 'collage-2.webp',
  c3: INK + 'collage-3.webp',
  c4: INK + 'collage-4.webp',
  c5: INK + 'collage-5.webp',
  c6: INK + 'collage-6.webp',
}

/* ------------------------------------------------------------------ math */

const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v)
const lerp = (a, b, t) => a + (b - a) * t
const prog = (t, a, b) => clamp((t - a) / (b - a))
const logLerp = (a, b, t) => a * Math.pow(b / a, t)
const TAU = Math.PI * 2
const E = {
  inQuad: (t) => t * t,
  outQuad: (t) => 1 - (1 - t) * (1 - t),
  inOutQuad: (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
  inCubic: (t) => t * t * t,
  outCubic: (t) => 1 - Math.pow(1 - t, 3),
  inOutCubic: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  inQuart: (t) => t * t * t * t,
  outQuart: (t) => 1 - Math.pow(1 - t, 4),
  inOutQuart: (t) => (t < 0.5 ? 8 * t ** 4 : 1 - Math.pow(-2 * t + 2, 4) / 2),
  outExpo: (t) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t)),
  inExpo: (t) => (t <= 0 ? 0 : Math.pow(2, 10 * t - 10)),
  inOutExpo: (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t < 0.5 ? Math.pow(2, 20 * t - 10) / 2 : (2 - Math.pow(2, -20 * t + 10)) / 2),
  outBack: (t, s = 1.70158) => 1 + (s + 1) * Math.pow(t - 1, 3) + s * Math.pow(t - 1, 2),
  // damped spring that lands at 1; f = wobbles per unit, d = damping
  spring: (t, f = 2.2, d = 7) => (t <= 0 ? 0 : t >= 1 ? 1 : 1 - Math.exp(-d * t) * Math.cos(TAU * f * t * 0.5)),
}

function hash(i, seed = 0) {
  let h = Math.imul(i | 0, 374761393) + Math.imul(seed | 0, 668265263)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  h ^= h >>> 16
  return (h >>> 0) / 4294967295
}
const hash2 = (i, j, seed) => hash(Math.imul(i, 73856093) ^ Math.imul(j, 19349663), seed)
function noise1(x, seed = 0) {
  const i = Math.floor(x)
  const f = x - i
  const u = f * f * (3 - 2 * f)
  return lerp(hash(i, seed), hash(i + 1, seed), u)
}

/* --------------------------------------------------------------- canvas */

let SCR = new DOMMatrix() // per-frame screen transform (shake, spin)
const camOf = (cx, cy, s, r = 0) => ({ cx, cy, s, r })
function setCam(ctx, cam) {
  ctx.setTransform(SCR)
  ctx.translate(W / 2, H / 2)
  if (cam.r) ctx.rotate(cam.r)
  ctx.scale(cam.s, cam.s)
  ctx.translate(-cam.cx, -cam.cy)
}
const toScreen = (cam, x, y) => {
  const dx = (x - cam.cx) * cam.s
  const dy = (y - cam.cy) * cam.s
  const c = Math.cos(cam.r || 0)
  const s = Math.sin(cam.r || 0)
  return [W / 2 + dx * c - dy * s, H / 2 + dx * s + dy * c]
}
const screen = (ctx) => ctx.setTransform(SCR)
function lerpCam(a, b, k) {
  return { cx: lerp(a.cx, b.cx, k), cy: lerp(a.cy, b.cy, k), s: logLerp(a.s, b.s, k), r: lerp(a.r || 0, b.r || 0, k) }
}

function makeCanvas(w = W, h = H) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}

let layer
let lctx
// Paint marks on a private layer so dry-brush streaks can cut real gaps.
function paint(ctx, fn) {
  const m = ctx.getTransform()
  lctx.setTransform(1, 0, 0, 1, 0, 0)
  lctx.globalCompositeOperation = 'source-over'
  lctx.globalAlpha = 1
  lctx.clearRect(0, 0, W, H)
  lctx.setTransform(m)
  fn(lctx)
  ctx.save()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.drawImage(layer, 0, 0)
  ctx.restore()
}

/* ---------------------------------------------------------------- paths */

function resample(pts, step) {
  const out = [[pts[0][0], pts[0][1], 0]]
  let total = 0
  let carry = 0
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]
    const b = pts[i]
    const dx = b[0] - a[0]
    const dy = b[1] - a[1]
    const len = Math.hypot(dx, dy)
    if (!len) continue
    let d = step - carry
    while (d <= len) {
      out.push([a[0] + (dx * d) / len, a[1] + (dy * d) / len, total + d])
      d += step
    }
    carry = len - (d - step)
    total += len
  }
  const last = pts[pts.length - 1]
  if (total - out[out.length - 1][2] > 1e-3) out.push([last[0], last[1], total])
  return { p: out, L: total }
}

function pointAt(rs, d) {
  const P = rs.p
  if (d <= 0) return P[0]
  if (d >= rs.L) return P[P.length - 1]
  let lo = 0
  let hi = P.length - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (P[mid][2] <= d) lo = mid
    else hi = mid
  }
  const a = P[lo]
  const b = P[hi]
  const k = (d - a[2]) / Math.max(1e-6, b[2] - a[2])
  return [lerp(a[0], b[0], k), lerp(a[1], b[1], k), d]
}

const quad = (p0, c, p1, n = 40) =>
  Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n
    const u = 1 - t
    return [u * u * p0[0] + 2 * u * t * c[0] + t * t * p1[0], u * u * p0[1] + 2 * u * t * c[1] + t * t * p1[1]]
  })

const cubic = (p0, c0, c1, p1, n = 48) =>
  Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n
    const u = 1 - t
    return [
      u * u * u * p0[0] + 3 * u * u * t * c0[0] + 3 * u * t * t * c1[0] + t * t * t * p1[0],
      u * u * u * p0[1] + 3 * u * u * t * c0[1] + 3 * u * t * t * c1[1] + t * t * t * p1[1],
    ]
  })

function catmull(pts, n = 10) {
  const out = []
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)]
    const p1 = pts[i]
    const p2 = pts[i + 1]
    const p3 = pts[Math.min(pts.length - 1, i + 2)]
    for (let j = 0; j < n; j++) {
      const t = j / n
      const t2 = t * t
      const t3 = t2 * t
      out.push([
        0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
        0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
      ])
    }
  }
  out.push(pts[pts.length - 1])
  return out
}

// A hand-painted loop: overshoots its start, drifts outward a little, wobbles.
function ringPath(cx, cy, rx, ry, o = {}) {
  const n = o.n ?? 120
  const a0 = o.a0 ?? -Math.PI * 0.62
  const sweep = o.sweep ?? TAU * 1.07
  const rot = o.rot ?? 0
  const wob = o.wob ?? 0.035
  const grow = o.grow ?? 0.06
  const seed = o.seed ?? 3
  const cr = Math.cos(rot)
  const sr = Math.sin(rot)
  const pts = []
  for (let i = 0; i <= n; i++) {
    const u = i / n
    const a = a0 + sweep * u
    const k = 1 + wob * (noise1(u * 6, seed) * 2 - 1) + grow * (u - 0.5)
    const x = Math.cos(a) * rx * k
    const y = Math.sin(a) * ry * k
    pts.push([cx + x * cr - y * sr, cy + x * sr + y * cr])
  }
  return pts
}

/* ---------------------------------------------------------------- brush */

// Heavy felt-tip / brush ink: pressure taper, ragged edges, pooled head,
// dry-brush gaps near the tail and a few flecks.
function brush(ctx, pts, o = {}) {
  const w = o.w ?? 10
  const seed = o.seed ?? 1
  const step = o.step ?? Math.max(0.5, w * 0.2)
  const rs = o.rs ?? resample(pts, step)
  const L = rs.L
  if (L <= 0) return
  const a = clamp(o.from ?? 0) * L
  const b = clamp(o.to ?? 1) * L
  if (b - a < 0.25) return
  const ta = o.ta ?? 0.1
  const tb = o.tb ?? 0.24
  const startW = o.startW ?? 0.6
  const endW = o.endW ?? 0.16
  const rough = o.rough ?? 0.14
  const edge = o.edge ?? 0.1

  const samples = [pointAt(rs, a)]
  for (const p of rs.p) if (p[2] > a && p[2] < b) samples.push(p)
  samples.push(pointAt(rs, b))

  const left = []
  const right = []
  const mids = []
  for (let i = 0; i < samples.length; i++) {
    const p = samples[i]
    const q0 = samples[Math.max(0, i - 1)]
    const q1 = samples[Math.min(samples.length - 1, i + 1)]
    let dx = q1[0] - q0[0]
    let dy = q1[1] - q0[1]
    if (!dx && !dy) {
      const r0 = pointAt(rs, p[2] - 0.5)
      const r1 = pointAt(rs, p[2] + 0.5)
      dx = r1[0] - r0[0]
      dy = r1[1] - r0[1]
    }
    const len = Math.hypot(dx, dy) || 1
    const nx = -dy / len
    const ny = dx / len
    const d = p[2]
    const s = d / L
    let m = lerp(startW, 1, E.outQuad(clamp(s / ta)))
    m *= lerp(1, endW, E.inQuad(clamp((s - (1 - tb)) / tb)))
    m *= 1 + rough * (noise1(d / (w * 2.4), seed) * 2 - 1)
    if (o.mul) m *= o.mul(p, s)
    const hw = 0.5 * w * Math.max(0.02, m)
    const el = hw * (1 + edge * (noise1(d / (w * 0.55), seed + 7) * 2 - 1))
    const er = hw * (1 + edge * (noise1(d / (w * 0.55), seed + 19) * 2 - 1))
    left.push([p[0] + nx * el, p[1] + ny * el])
    right.push([p[0] - nx * er, p[1] - ny * er])
    mids.push([p[0], p[1], nx, ny, hw, d, s])
  }

  ctx.fillStyle = o.color ?? C.ink
  ctx.beginPath()
  ctx.moveTo(left[0][0], left[0][1])
  for (let i = 1; i < left.length; i++) ctx.lineTo(left[i][0], left[i][1])
  const h = mids[mids.length - 1]
  const ah = Math.atan2(h[3], h[2])
  ctx.arc(h[0], h[1], h[4], ah, ah - Math.PI, true)
  for (let i = right.length - 1; i >= 0; i--) ctx.lineTo(right[i][0], right[i][1])
  const t0 = mids[0]
  const at = Math.atan2(t0[3], t0[2])
  ctx.arc(t0[0], t0[1], t0[4], at + Math.PI, at, true)
  ctx.closePath()
  ctx.fill()
  if (o.to !== undefined && o.to < 1 && o.pool !== false) {
    ctx.beginPath()
    ctx.arc(h[0], h[1], h[4] * 1.1, 0, TAU)
    ctx.fill()
  }

  const dry = o.dry ?? 0
  if (dry > 0) {
    ctx.save()
    ctx.globalCompositeOperation = 'destination-out'
    ctx.lineCap = 'round'
    const n = o.hairs ?? 4
    for (let k = 0; k < n; k++) {
      const u = (hash(k, seed + 3) * 2 - 1) * 0.72
      const s0 = lerp(o.dryFrom ?? 0.42, 0.85, hash(k, seed + 5))
      ctx.lineWidth = w * (0.035 + 0.05 * hash(k, seed + 9))
      ctx.strokeStyle = `rgba(0,0,0,${dry})`
      ctx.beginPath()
      let pen = false
      for (const m of mids) {
        const on = m[6] > s0 && noise1(m[5] / (w * 1.3), seed + k * 17) > 0.46
        const x = m[0] + m[2] * u * m[4]
        const y = m[1] + m[3] * u * m[4]
        if (on && !pen) ctx.moveTo(x, y)
        else if (on) ctx.lineTo(x, y)
        pen = on
      }
      ctx.stroke()
    }
    ctx.restore()
  }

  const flecks = o.flecks ?? 0
  for (let k = 0; k < flecks; k++) {
    const nearEnd = hash(k, seed + 41) > 0.45
    const s = nearEnd ? lerp(0.86, 1, hash(k, seed + 43)) : lerp(0, 0.1, hash(k, seed + 43))
    if (s * L > b || s * L < a) continue
    const p = pointAt(rs, s * L)
    const q = pointAt(rs, Math.min(L, s * L + 1))
    const dx = q[0] - p[0]
    const dy = q[1] - p[1]
    const len = Math.hypot(dx, dy) || 1
    const side = hash(k, seed + 47) > 0.5 ? 1 : -1
    const off = w * lerp(0.9, 2.6, hash(k, seed + 53)) * side
    const along = w * lerp(-1.2, 1.6, hash(k, seed + 59))
    const r = w * lerp(0.05, 0.17, hash(k, seed + 61))
    ctx.beginPath()
    ctx.arc(p[0] - (dy / len) * off + (dx / len) * along, p[1] + (dx / len) * off + (dy / len) * along, r, 0, TAU)
    ctx.fill()
  }
}

// Draw several strokes in sequence across one progress value, sharing time by length.
function strokeSeq(ctx, strokes, p, o) {
  const lens = strokes.map((s) => resample(s, 1).L)
  const total = lens.reduce((x, y) => x + y, 0)
  let acc = 0
  strokes.forEach((s, i) => {
    const a = acc / total
    const b = (acc + lens[i]) / total
    acc += lens[i]
    const k = clamp((p - a) / (b - a))
    if (k > 0) brush(ctx, s, { ...o, seed: (o.seed ?? 1) + i * 11, to: k })
  })
}

function arrowHead(tip, dir, size) {
  const a = Math.atan2(dir[1], dir[0])
  const s1 = [tip[0] - Math.cos(a - 0.5) * size, tip[1] - Math.sin(a - 0.5) * size]
  const s2 = [tip[0] - Math.cos(a + 0.55) * size * 0.92, tip[1] - Math.sin(a + 0.55) * size * 0.92]
  return [quad(s1, lerp2(s1, tip, 0.5, 2), tip, 8), quad(s2, lerp2(s2, tip, 0.5, -2), tip, 8)]
}
const lerp2 = (a, b, k, bend = 0) => [lerp(a[0], b[0], k) + bend, lerp(a[1], b[1], k) - bend]

/* ----------------------------------------------------------- glyph field */

const GLYPHS = 'ABCDEFGHJKLMNPQRSTUVWXYZ0123456789'
// Blue printed surface: dense, even black letters and digits with a few white ones.
function glyphField(ctx, x0, y0, x1, y1, o) {
  ctx.fillStyle = C.blue
  ctx.fillRect(x0, y0, x1 - x0, y1 - y0)
  const cw = o.cw
  const ch = o.ch
  const ox = o.ox ?? x0
  const oy = o.oy ?? y0
  const vis = visibleWorld(ctx)
  const ax = Math.max(x0, vis[0])
  const bx = Math.min(x1, vis[2])
  const ay = Math.max(y0, vis[1])
  const by = Math.min(y1, vis[3])
  if (bx <= ax || by <= ay) return
  ctx.font = `600 ${ch * 0.74}px ${MONO}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const i0 = Math.floor((ax - ox) / cw)
  const i1 = Math.ceil((bx - ox) / cw)
  const j0 = Math.floor((ay - oy) / ch)
  const j1 = Math.ceil((by - oy) / ch)
  const tick = Math.floor((o.t ?? 0) * 14)
  const seed = o.seed ?? 5
  for (let j = j0; j < j1; j++) {
    for (let i = i0; i < i1; i++) {
      const cx = ox + (i + 0.5) * cw
      const cy = oy + (j + 0.5) * ch
      if (cx < x0 || cx > x1 || cy < y0 || cy > y1) continue
      let g = hash2(i, j, seed)
      if (hash2(i, j, seed + 1) < (o.flicker ?? 0.06)) g = hash2(i + tick, j, seed + 2)
      const white = hash2(i, j, seed + 3) < 0.045
      ctx.fillStyle = white ? '#F4F7FB' : 'rgba(6,8,12,0.86)'
      ctx.fillText(GLYPHS[Math.floor(g * GLYPHS.length) % GLYPHS.length], cx, cy + ch * 0.04)
    }
  }
}

function visibleWorld(ctx) {
  const m = ctx.getTransform().inverse()
  const pts = [[0, 0], [W, 0], [0, H], [W, H]].map(([x, y]) => [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f])
  const xs = pts.map((p) => p[0])
  const ys = pts.map((p) => p[1])
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
}

/* ------------------------------------------------------------ SDF morph */

const INF = 1e20
function dt1(f, n, d, v, z) {
  let k = 0
  v[0] = 0
  z[0] = -INF
  z[1] = INF
  for (let q = 1; q < n; q++) {
    let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k])
    while (s <= z[k]) {
      k--
      s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k])
    }
    k++
    v[k] = q
    z[k] = s
    z[k + 1] = INF
  }
  k = 0
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++
    d[q] = (q - v[k]) * (q - v[k]) + f[v[k]]
  }
}
function edt(g, w, h) {
  const n = Math.max(w, h)
  const f = new Float64Array(n)
  const d = new Float64Array(n)
  const v = new Int32Array(n)
  const z = new Float64Array(n + 1)
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) f[y] = g[y * w + x]
    dt1(f, h, d, v, z)
    for (let y = 0; y < h; y++) g[y * w + x] = d[y]
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) f[x] = g[y * w + x]
    dt1(f, w, d, v, z)
    for (let x = 0; x < w; x++) g[y * w + x] = d[x]
  }
}
// signed distance in pixels, negative inside
function sdfOf(canvas) {
  const { width: w, height: h } = canvas
  const a = canvas.getContext('2d').getImageData(0, 0, w, h).data
  const gin = new Float64Array(w * h)
  const gout = new Float64Array(w * h)
  for (let i = 0; i < w * h; i++) {
    const inside = a[i * 4 + 3] >= 128
    gout[i] = inside ? 0 : INF
    gin[i] = inside ? INF : 0
  }
  edt(gout, w, h)
  edt(gin, w, h)
  const sd = new Float32Array(w * h)
  for (let i = 0; i < w * h; i++) sd[i] = gout[i] > 0 ? Math.sqrt(gout[i]) - 0.5 : -(Math.sqrt(gin[i]) - 0.5)
  return sd
}
function rasterShape(w, h, draw) {
  const c = makeCanvas(w, h)
  const x = c.getContext('2d')
  draw(x)
  return c
}
// A morph target pair rendered into an alpha mask canvas.
function makeMorph(w, h, drawA, drawB) {
  const ca = rasterShape(w, h, drawA)
  const cb = rasterShape(w, h, drawB)
  const sa = sdfOf(ca)
  const sb = sdfOf(cb)
  const out = makeCanvas(w, h)
  const octx = out.getContext('2d')
  const img = octx.createImageData(w, h)
  return { w, h, sa, sb, out, octx, img }
}
function morphMask(m, k, rgb = [20, 20, 20], soft = 0.7) {
  const { sa, sb, img } = m
  const d = img.data
  const n = m.w * m.h
  for (let i = 0; i < n; i++) {
    const v = lerp(sa[i], sb[i], k)
    const al = clamp(0.5 - v / (soft * 2))
    const j = i * 4
    d[j] = rgb[0]
    d[j + 1] = rgb[1]
    d[j + 2] = rgb[2]
    d[j + 3] = al * 255
  }
  m.octx.putImageData(img, 0, 0)
  return m.out
}

/* -------------------------------------------------------------- stickers */

const DROP_OUTER = 'M50 4C56 13 71 32 82 50C92 66 96 77 95 88C93 108 74 120 50 120C26 120 7 108 5 88C4 77 8 66 18 50C29 32 44 13 50 4Z'
const DROP_BODY = 'M50 17C55 25 67 41 75 55C83 68 86 77 85 86C84 101 69 110 50 110C31 110 16 101 15 86C14 77 17 68 25 55C33 41 45 25 50 17Z'
const NIB_OUTER = 'M59 4C48 17 26 40 15 57L25 86V108Q25 120 37 120H81Q93 120 93 108V86L103 57C92 40 70 17 59 4Z'
const NIB_BODY = 'M59 15C51 25 34 43 24 58L34 84V106Q34 111 40 111H78Q84 111 84 106V84L94 58C84 43 67 25 59 15Z'
let stipple
function stickerDrop(ctx) {
  ctx.fillStyle = C.sheet
  ctx.strokeStyle = C.ink
  ctx.lineWidth = 2.6
  ctx.lineJoin = 'round'
  const outer = new Path2D(DROP_OUTER)
  ctx.fill(outer)
  ctx.stroke(outer)
  const body = new Path2D(DROP_BODY)
  ctx.fillStyle = '#181817'
  ctx.fill(body)
  ctx.fillStyle = stipple
  ctx.fill(body)
  ctx.strokeStyle = C.sheet
  ctx.lineWidth = 4
  ctx.lineCap = 'round'
  ctx.stroke(new Path2D('M30 84C30 74 35 64 41 56'))
  ctx.fillStyle = C.blue
  ctx.beginPath()
  ctx.arc(62, 92, 5, 0, TAU)
  ctx.fill()
}
function stickerNib(ctx) {
  ctx.fillStyle = C.sheet
  ctx.strokeStyle = C.ink
  ctx.lineWidth = 2.4
  ctx.lineJoin = 'round'
  const outer = new Path2D(NIB_OUTER)
  ctx.fill(outer)
  ctx.stroke(outer)
  const body = new Path2D(NIB_BODY)
  ctx.fillStyle = '#181817'
  ctx.fill(body)
  ctx.fillStyle = stipple
  ctx.fill(body)
  ctx.strokeStyle = C.sheet
  ctx.lineWidth = 2.5
  ctx.lineCap = 'round'
  ctx.stroke(new Path2D('M59 16V57M36 58C40 51 46 44 50 40M43 91H75M43 97H75M47 103H71'))
  ctx.fillStyle = C.sheet
  ctx.beginPath()
  ctx.arc(59, 59, 7.5, 0, TAU)
  ctx.fill()
  ctx.fillStyle = C.blue
  ctx.beginPath()
  ctx.arc(77, 78, 3.5, 0, TAU)
  ctx.fill()
}

/* ------------------------------------------------------------ typography */

function glyphBox(text, font, size) {
  const c = makeCanvas(size * 2, size * 2)
  const x = c.getContext('2d')
  x.font = font
  x.textBaseline = 'alphabetic'
  x.fillStyle = '#000'
  x.fillText(text, size * 0.5, size * 1.4)
  const d = x.getImageData(0, 0, c.width, c.height).data
  let x0 = c.width
  let y0 = c.height
  let x1 = 0
  let y1 = 0
  const cols = new Float32Array(c.width)
  for (let y = 0; y < c.height; y++) {
    for (let xx = 0; xx < c.width; xx++) {
      const a = d[(y * c.width + xx) * 4 + 3]
      if (a > 60) {
        if (xx < x0) x0 = xx
        if (xx > x1) x1 = xx
        if (y < y0) y0 = y
        if (y > y1) y1 = y
      }
      cols[xx] += a
    }
  }
  return { x0: x0 - size * 0.5, y0: y0 - size * 1.4, x1: x1 - size * 0.5, y1: y1 - size * 1.4, cols, off: size * 0.5 }
}

// Render one character and separate its connected strokes into a left and right group.
function splitGlyph(ch, font, size) {
  const w = size * 1.6
  const c = makeCanvas(w, w)
  const x = c.getContext('2d')
  x.font = font
  x.fillStyle = C.ink
  x.textBaseline = 'alphabetic'
  x.fillText(ch, size * 0.3, size * 1.2)
  const img = x.getImageData(0, 0, w, w)
  const a = img.data
  const lab = new Int32Array(w * w)
  const comps = []
  for (let i = 0; i < w * w; i++) {
    if (!a[i * 4 + 3] || lab[i]) continue
    const id = comps.length + 1
    let sx = 0
    let n = 0
    const stack = [i]
    lab[i] = id
    while (stack.length) {
      const p = stack.pop()
      const px = p % w
      const py = (p - px) / w
      sx += px
      n++
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const qx = px + dx
          const qy = py + dy
          if (qx < 0 || qy < 0 || qx >= w || qy >= w) continue
          const q = qy * w + qx
          if (a[q * 4 + 3] && !lab[q]) {
            lab[q] = id
            stack.push(q)
          }
        }
      }
    }
    comps.push({ id, mx: sx / n, n })
  }
  const big = comps.filter((cp) => cp.n > 40)
  const mid = (Math.min(...big.map((cp) => cp.mx)) + Math.max(...big.map((cp) => cp.mx))) / 2
  const leftIds = new Set(comps.filter((cp) => cp.mx < mid).map((cp) => cp.id))
  const parts = [makeCanvas(w, w), makeCanvas(w, w)]
  const datas = parts.map((pc) => pc.getContext('2d').createImageData(w, w))
  let x0 = w
  let x1 = 0
  let y0 = w
  let y1 = 0
  let lmax = 0
  let rmin = w
  for (let i = 0; i < w * w; i++) {
    if (!lab[i]) continue
    const px = i % w
    const py = (i - px) / w
    const left = leftIds.has(lab[i])
    const d = datas[left ? 0 : 1].data
    for (let k = 0; k < 4; k++) d[i * 4 + k] = a[i * 4 + k]
    if (a[i * 4 + 3] > 90) {
      x0 = Math.min(x0, px)
      x1 = Math.max(x1, px)
      y0 = Math.min(y0, py)
      y1 = Math.max(y1, py)
      if (left) lmax = Math.max(lmax, px)
      else rmin = Math.min(rmin, px)
    }
  }
  parts.forEach((pc, i) => pc.getContext('2d').putImageData(datas[i], 0, 0))
  return { left: parts[0], right: parts[1], cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, seam: (lmax + rmin) / 2 }
}

// Characters rise into place from behind their own line mask (and leave the same way).
function maskedLine(ctx, text, x, y, font, color, t, o = {}) {
  ctx.font = font
  if (o.spacing) ctx.letterSpacing = o.spacing
  const size = o.size
  const chars = [...text]
  const total = ctx.measureText(text).width
  let x0 = o.align === 'center' ? x - total / 2 : x
  const stagger = o.stagger ?? 0.035
  const dur = o.dur ?? 0.2
  ctx.fillStyle = color
  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = 'left'
  let prefix = ''
  for (let i = 0; i < chars.length; i++) {
    const cx = x0 + ctx.measureText(prefix).width
    prefix += chars[i]
    const k = E.outExpo(prog(t, (o.in ?? 0) + i * stagger, (o.in ?? 0) + i * stagger + dur))
    const kOut = o.out !== undefined ? E.inCubic(prog(t, o.out + i * (o.outStagger ?? 0.018), o.out + i * (o.outStagger ?? 0.018) + 0.16)) : 0
    if (k <= 0 || kOut >= 1) continue
    const dy = (1 - k) * size * 1.05 - kOut * size * 1.05
    ctx.save()
    ctx.beginPath()
    ctx.rect(cx - size * 0.1, y - size * 1.02, size * 1.4, size * 1.3)
    ctx.clip()
    ctx.fillText(chars[i], cx, y + dy)
    ctx.restore()
  }
  ctx.letterSpacing = '0px'
  return { x0, total }
}

function cropMarks(ctx, k, inset = 74, arm = 34, gap = 14) {
  if (k <= 0) return
  screen(ctx)
  const off = (1 - k) * 36
  ctx.strokeStyle = C.ink
  ctx.lineWidth = 2
  ctx.lineCap = 'butt'
  for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const x = sx < 0 ? inset - off : W - inset + off
    const y = sy < 0 ? inset - off : H - inset + off
    ctx.beginPath()
    ctx.moveTo(x + sx * gap, y)
    ctx.lineTo(x + sx * (gap + arm), y)
    ctx.moveTo(x, y + sy * gap)
    ctx.lineTo(x, y + sy * (gap + arm))
    ctx.stroke()
  }
}

function crosshair(ctx, x, y, r, color, lw = 2.2) {
  ctx.strokeStyle = color
  ctx.lineWidth = lw
  ctx.beginPath()
  ctx.arc(x, y, r, 0, TAU)
  ctx.moveTo(x - r * 2.1, y)
  ctx.lineTo(x + r * 2.1, y)
  ctx.moveTo(x, y - r * 2.1)
  ctx.lineTo(x, y + r * 2.1)
  ctx.stroke()
}

/* ================================================================= SHOTS */

const A = {} // images
const K = {} // caches

/* ---------- hook: registration → drop → books → doorway → through ------ */

const HERO = { seam: 805, close: 146, door: [659, 151, 951, 549], cell: [13, 19] }
function camA(t) {
  let s = lerp(1.12, 1.2, E.inOutCubic(prog(t, 0.5, 1.0)))
  let cx = 800
  let cy = 360
  const k = E.inCubic(prog(t, 0.98, 1.4))
  if (k > 0) {
    s = logLerp(1.2, 3.6, k)
    const k2 = E.outCubic(Math.min(1, k * 1.6))
    cx = lerp(800, 805, k2)
    cy = lerp(360, 350, k2)
  }
  return camOf(cx, cy, s)
}
function heroOffset(t) {
  if (t < 0.62) return HERO.close
  const open = lerp(HERO.close, 0, E.outBack(prog(t, 0.62, 0.9), 0.9))
  const part = 330 * E.inCubic(prog(t, 1.0, 1.4))
  return open - part
}
function heroHalves(ctx, off) {
  ctx.save()
  ctx.translate(off, 0)
  ctx.beginPath()
  ctx.rect(-60, -60, HERO.seam + 60, 840)
  ctx.clip()
  ctx.drawImage(A.hero, 0, 0)
  ctx.restore()
  ctx.save()
  ctx.translate(-off, 0)
  ctx.beginPath()
  ctx.rect(HERO.seam, -60, 900, 840)
  ctx.clip()
  ctx.drawImage(A.hero, 0, 0)
  ctx.restore()
}
function doorField(ctx, t, off) {
  const [x0, y0, x1, y1] = HERO.door
  const gap = Math.max(0, -off)
  glyphField(ctx, x0 - gap - 2, y0, x1 + gap + 2, y1, { cw: HERO.cell[0], ch: HERO.cell[1], ox: x0, oy: y0, t, seed: 11, flicker: 0.07 })
}
function dropPose(t) {
  // bottom of drop in screen px, and squash
  const fall = E.inQuad(prog(t, 0.06, 0.24))
  const yb = lerp(-30, 578, fall)
  const sq = E.outQuad(prog(t, 0.24, 0.27))
  return { yb, sx: lerp(0.9, 1.22, sq), sy: lerp(1.16, 0.8, sq) }
}
function drawDropShape(ctx, pose, scale = 0.8, highlight = true) {
  ctx.save()
  ctx.translate(W / 2, pose.yb)
  ctx.scale(scale * pose.sx, scale * pose.sy)
  ctx.translate(-50, -110)
  ctx.fillStyle = C.deep
  ctx.fill(new Path2D(DROP_BODY))
  if (highlight) {
    ctx.strokeStyle = C.sheet
    ctx.lineWidth = 4
    ctx.lineCap = 'round'
    ctx.stroke(new Path2D('M30 84C30 74 35 64 41 56'))
  }
  ctx.restore()
}

// The landed drop sinks into the paper while its ink floods outward and fills the
// book silhouettes like a stencil.
function floodMask(k) {
  const m = K.hookMorph
  const { sa, sb, img } = m
  const d = img.data
  const [x0, y0, x1, y1] = K.hookBox
  const R = 1180 * E.inOutCubic(k)
  const cx = W / 2
  const cy = 560
  const sink = 46 * E.inQuad(k)
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const i = y * W + x
      const dx = x - cx
      const dy = (y - cy) / 0.42
      const front = R * (1 + 0.07 * (noise1(Math.atan2(dy, dx) * 2.6 + 3, 17) * 2 - 1))
      let v = Math.max(sb[i], Math.hypot(dx, dy) - front)
      v = Math.min(v, sa[i] + sink)
      const j = i * 4
      d[j] = 20
      d[j + 1] = 20
      d[j + 2] = 20
      d[j + 3] = clamp(0.5 - v / 1.4) * 255
    }
  }
  m.octx.putImageData(img, 0, 0)
  return m.out
}

function shotHook(ctx, t) {
  const cam = camA(t)
  const off = heroOffset(t)

  if (t < 0.5) {
    // registration crosshair snaps into register, the drop falls into it
    screen(ctx)
    const k = E.outBack(prog(t, 0.0, 0.16), 2.4)
    const vanish = 1 - E.inCubic(prog(t, 0.22, 0.3))
    if (vanish > 0) {
      ctx.save()
      ctx.translate(W / 2, H / 2)
      ctx.scale(vanish, vanish)
      if (t < 0.17) crosshair(ctx, 26 * (1 - k), -18 * (1 - k), 34, C.blue)
      crosshair(ctx, -12 * (1 - k), 9 * (1 - k), 34, C.ink)
      ctx.restore()
    }
    if (t < 0.27) {
      if (t >= 0.06) drawDropShape(ctx, dropPose(t))
    } else {
      ctx.drawImage(floodMask(prog(t, 0.27, 0.5)), 0, 0)
    }
  } else {
    setCam(ctx, cam)
    if (t >= 0.62) doorField(ctx, t, off)
    // walker: two steps deeper, then dissolves into the printed grid
    const wk = E.inOutQuad(prog(t, 0.62, 1.4))
    const dk = prog(t, 1.06, 1.32)
    if (t >= 0.62) paint(ctx, (lc) => {
      lc.save()
      lc.translate(790, 648)
      lc.scale(lerp(1, 0.82, wk), lerp(1, 0.82, wk))
      lc.translate(-790, -648 - 30 * wk)
      lc.drawImage(A.figure, 0, 0)
      lc.restore()
      if (dk > 0) {
        lc.globalCompositeOperation = 'destination-out'
        lc.fillStyle = '#000'
        const [cw, ch] = HERO.cell
        for (let j = 0; j < 30; j++) {
          for (let i = 0; i < 20; i++) {
            const x = HERO.door[0] + i * cw
            const y = HERO.door[1] + 6 * ch + j * ch
            const yN = j / 30
            if (hash2(i, j, 77) * 0.75 + (1 - yN) * 0.25 < dk * 1.05) lc.fillRect(x - 0.5, y - 0.5, cw + 1, ch + 1)
          }
        }
      }
    })
    // registration: black silhouette plate, then the detail plate snaps on
    if (t < 0.57) {
      screen(ctx)
      ctx.drawImage(morphMask(K.hookMorph, 1), 0, 0)
      setCam(ctx, cam)
      const r = 1 - E.outCubic(prog(t, 0.5, 0.6))
      ctx.translate(-12 * r, 8 * r)
    }
    heroHalves(ctx, off)
  }

  // crop marks register with the opening, then leave
  const cm = t < 0.6 ? E.outBack(prog(t, 0.02, 0.16), 2) : 1 - E.inCubic(prog(t, 0.6, 0.68))
  if (t < 0.68) cropMarks(ctx, cm)
}

/* ---------- 读: squeeze → spyglass snaps apart → match cut to book ------ */

const SPY = { L: 598, R: 1062, closed: 26, top: 296, bot: 540 }
const SPY_MID = (SPY.L + SPY.R) / 2
function camB(t) {
  const s = lerp(1.15, 1.21, E.inOutQuad(prog(t, 1.64, 2.48)))
  const cx = lerp(SPY_MID, 770, E.inOutCubic(prog(t, 1.84, 2.48)))
  return camOf(cx, 412, s)
}
function spyStrip(t) {
  if (t < 1.64) return SPY.closed
  return lerp(SPY.closed, SPY.R - SPY.L, E.outBack(prog(t, 1.64, 1.84), 1.5))
}
function drawSpy(ctx, w, tremble = 0) {
  const shift = (SPY.R - SPY.L - w) / 2
  const x0 = SPY_MID - w / 2
  ctx.drawImage(A.spy, SPY.L, 0, SPY.R - SPY.L, 810, x0, 0, w, 810)
  ctx.drawImage(A.spy, 0, 0, SPY.L, 810, shift + tremble, 0, SPY.L, 810)
  ctx.drawImage(A.spy, SPY.R, 0, 1440 - SPY.R, 810, SPY.R - shift - tremble, 0, 1440 - SPY.R, 810)
}

function shotSpy(ctx, t) {
  const cam = camB(t)
  if (t < 1.58) {
    // the blue doorway is squeezed by the two halves of a spyglass
    const q = E.outCubic(prog(t, 1.4, 1.58))
    const cEnd = camB(1.58)
    const [ax, ay] = toScreen(cEnd, SPY_MID - SPY.closed / 2, SPY.top)
    const [bx, by] = toScreen(cEnd, SPY_MID + SPY.closed / 2, SPY.bot)
    const r = { x0: lerp(-2, ax, q), y0: lerp(-2, ay, q), x1: lerp(W + 2, bx, q), y1: lerp(H + 2, by, q) }
    screen(ctx)
    ctx.save()
    ctx.beginPath()
    ctx.rect(r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0)
    ctx.clip()
    ctx.translate(r.x0, r.y0)
    ctx.scale((r.x1 - r.x0) / W, (r.y1 - r.y0) / H)
    const ca = camA(1.4)
    ctx.translate(W / 2, H / 2)
    ctx.scale(ca.s, ca.s)
    ctx.translate(-ca.cx, -ca.cy)
    doorField(ctx, t, heroOffset(1.4))
    ctx.restore()
    setCam(ctx, cam)
    const inv = (sx) => (sx - W / 2) / cam.s + cam.cx
    const lx = inv(r.x0)
    const rx = inv(r.x1)
    ctx.drawImage(A.spy, 0, 0, SPY.L, 810, lx - SPY.L, 0, SPY.L, 810)
    ctx.drawImage(A.spy, SPY.R, 0, 1440 - SPY.R, 810, rx, 0, 1440 - SPY.R, 810)
    return
  }
  setCam(ctx, cam)
  const tremble = t < 1.64 ? Math.sin(t * 260) * 1.6 * (1 - prog(t, 1.58, 1.64)) : 0
  drawSpy(ctx, spyStrip(t), tremble)

  // live annotation: a ring on the objective, an arrow over the unfolded strip
  paint(ctx, (lc) => {
    const ring = ringPath(1318, 412, 104, 166, { rot: -0.08, seed: 21, a0: -2.1 })
    brush(lc, ring, { w: 12, color: C.blue, to: E.outCubic(prog(t, 1.88, 2.06)), seed: 4, dry: 0.7, flecks: 3 })
    const arc = quad([262, 262], [520, 92], [742, 250], 50)
    const pa = E.outCubic(prog(t, 2.02, 2.18))
    brush(lc, arc, { w: 10, color: C.blue, to: pa, seed: 9, dry: 0.6, endW: 0.5 })
    if (pa >= 1) {
      const hk = E.outCubic(prog(t, 2.17, 2.24))
      for (const [i, s] of arrowHead([742, 250], [0.55, 0.85], 46).entries()) brush(lc, s, { w: 9, color: C.blue, to: hk, seed: 30 + i, endW: 0.5 })
    }
  })
}

const READ = { band: [481, 287], bandW: 472, compose: camOf(236, 330, 1.12) }
function camC(t) {
  const cB = camB(2.48)
  const [sx, sy] = toScreen(cB, 817.5, 418)
  const s0 = ((920 - 715) * cB.s) / READ.bandW
  const start = camOf(READ.band[0] - (sx - W / 2) / s0, READ.band[1] - (sy - H / 2) / s0, s0)
  const k = E.inOutQuart(prog(t, 2.5, 2.94))
  const c = lerpCam(start, READ.compose, k)
  c.s *= 1 + 0.035 * E.inOutQuad(prog(t, 2.96, 4.1))
  return c
}
const STEPS = [[132, 440], [163, 372], [206, 312], [250, 256], [290, 216], [322, 181], [355, 149], [390, 119]]
function shotRead(ctx, t) {
  const cam = camC(t)
  const under = cubic([262, 744], [360, 738], [470, 732], [590, 722], 40)
  if (t < 4.06) {
    setCam(ctx, cam)
    ctx.drawImage(A.read, 0, 0)
    paint(ctx, (lc) => {
      // hop by hop up the page tiers — the book's own staircase
      for (let i = 0; i < STEPS.length - 1; i++) {
        const t0 = 2.9 + i * 0.066
        const [x0, y0] = STEPS[i]
        const [x1, y1] = STEPS[i + 1]
        const p = quad([x0 + 10, y0 - 8], [(x0 + x1) / 2 - 4, Math.min(y0, y1) - 46], [x1 + 8, y1 - 10], 24)
        brush(lc, p, { w: 7, color: C.blue, to: E.outCubic(prog(t, t0, t0 + 0.1)), seed: 50 + i, startW: 0.3, endW: 0.4, ta: 0.25 })
      }
      const tk = E.outCubic(prog(t, 3.36, 3.46))
      if (tk > 0) {
        const [hx, hy] = STEPS[STEPS.length - 1]
        for (let i = 0; i < 3; i++) {
          const a = -Math.PI / 2 - 0.35 + (i - 1) * 0.6
          const p = [[hx + 10 + Math.cos(a) * 26, hy - 16 + Math.sin(a) * 26], [hx + 10 + Math.cos(a) * 50, hy - 16 + Math.sin(a) * 50]]
          brush(lc, p, { w: 6, color: C.blue, to: tk, seed: 70 + i, ta: 0.3, endW: 0.4 })
        }
      }
      // margin note: ∇L(θ), then a crossed-out draft line
      lc.save()
      lc.translate(158, -52)
      lc.transform(1.6, 0, -0.28, 1.6, 0, 0)
      strokeSeq(lc, NABLA, E.inOutQuad(prog(t, 3.42, 3.78)), { w: 3.6, color: C.ink, seed: 80, rough: 0.2, endW: 0.4 })
      lc.restore()
      lc.save()
      lc.translate(345, -40)
      brush(lc, DRAFT, { w: 3.2, color: C.ink, to: E.inOutQuad(prog(t, 3.66, 3.86)), seed: 91, endW: 0.4 })
      brush(lc, catmull([[-10, 2], [130, -6], [262, -2]], 12), { w: 5, color: C.ink, to: E.outCubic(prog(t, 3.86, 3.94)), seed: 93 })
      lc.restore()
    })
    // 读 — serif beat with one bold brush stroke under it
    screen(ctx)
    const k = E.outCubic(prog(t, 3.02, 3.14))
    if (t >= 3.02) {
      ctx.save()
      ctx.translate(424, 520)
      ctx.scale(lerp(1.32, 1, k), lerp(1.32, 1, k))
      ctx.font = `700 330px ${SONG}`
      ctx.fillStyle = C.ink
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText('读', 0, 6)
      ctx.restore()
      maskedLine(ctx, 'read.', 270, 834, `italic 400 58px ${SERIF}`, C.muted, t, { size: 58, in: 3.3, stagger: 0.03 })
    }
  }
  screen(ctx)
  paint(ctx, (lc) => {
    const p = E.outCubic(prog(t, 3.16, 3.32))
    const from = E.inCubic(prog(t, 3.98, 4.1))
    if (t < 4.06 || from < 1) brush(lc, under, { w: 30, color: C.ink, to: p, from: Math.min(from, 0.985), seed: 101, dry: 0.75, hairs: 6, flecks: 4, rough: 0.18 })
  })
  if (t >= 4.06) {
    // the stroke has become a dot; it slides to the center of the frame
    const end = under[under.length - 1]
    const m = E.inOutCubic(prog(t, 4.1, 4.22))
    screen(ctx)
    ctx.fillStyle = C.ink
    ctx.beginPath()
    ctx.arc(lerp(end[0], W / 2, m), lerp(end[1], H / 2, m), lerp(11, 15, m), 0, TAU)
    ctx.fill()
  }
}
const NABLA = [
  [[0, 2], [27, 1], [13.5, 33], [0, 2]],
  [[36, 0], [35, 33], [54, 32]],
  quad([69, -5], [57, 15], [69, 38], 16),
  ringPath(79, 16.5, 7.5, 17, { a0: -Math.PI / 2, sweep: TAU * 1.02, wob: 0.02, grow: 0, n: 40 }),
  [[71, 17], [87, 16]],
  quad([92, -5], [104, 15], [92, 38], 16),
]
const DRAFT = Array.from({ length: 120 }, (_, i) => {
  const x = i * 2.1
  return [x, 8 * Math.sin(x / 7) * (0.55 + 0.45 * noise1(x / 18, 4)) + 3 * Math.sin(x / 2.3)]
})

/* ---------- 拆: dot → sealed box → X-ray → open → signal → collage ---- */

const BOX = {
  closed: camOf(597, 575, 1.45),
  open: camOf(584, 474, 1.25),
  L1: [[469, 283], [468, 357], [470, 433]],
  L2: [[598, 248], [598, 328], [598, 407], [598, 487]],
  L3: [[733, 341], [733, 426]],
}
function camD(t) {
  const pop = E.outBack(prog(t, 4.22, 4.42), 1.4)
  let c = { ...BOX.closed, s: logLerp(0.062, BOX.closed.s, pop) }
  const k = E.inOutCubic(prog(t, 5.04, 5.36))
  if (k > 0) c = lerpCam(BOX.closed, BOX.open, k)
  c.s *= 1 + 0.05 * E.inOutQuad(prog(t, 5.4, 6.36))
  const z = E.inQuart(prog(t, 6.36, 6.62))
  if (z > 0) c = lerpCam(c, camOf(598, 328, 4.2), z)
  return c
}
function xrayAt(t) {
  const pts = [[430, 560], [600, 468], [770, 520], [600, 522]]
  const k = prog(t, 4.62, 5.02)
  const seg = Math.min(2, Math.floor(k * 3))
  const u = E.inOutCubic(k * 3 - seg)
  return [lerp(pts[seg][0], pts[seg + 1][0], u), lerp(pts[seg][1], pts[seg + 1][1], u)]
}
function shotBox(ctx, t) {
  const cam = camD(t)
  const shake = t > 5.26 ? Math.exp(-(t - 5.26) * 26) * 9 : 0
  SCR = new DOMMatrix().translate(Math.sin(t * 190) * shake, Math.cos(t * 150) * shake * 0.6)

  setCam(ctx, cam)
  const iris = t < 5.04 ? 0 : E.inCubic(prog(t, 5.04, 5.28))
  if (t < 5.28) ctx.drawImage(A.boxA, 0, 0)
  if (t >= 4.5) {
    const [x, y] = t < 5.04 ? xrayAt(t) : [600, 522]
    const ringP = E.outCubic(prog(t, 4.5, 4.62))
    const r = lerp(92, 980, iris)
    ctx.save()
    ctx.beginPath()
    ctx.arc(x, y, Math.max(0, r - 5) * Math.min(1, ringP * 1.4), 0, TAU)
    ctx.clip()
    ctx.fillStyle = C.paper
    if (iris < 1) ctx.fillRect(x - r, y - r, r * 2, r * 2)
    ctx.drawImage(A.boxB, 0, 0)
    if (iris < 0.3) {
      ctx.strokeStyle = 'rgba(0,133,252,0.75)'
      ctx.lineWidth = 1.6
      ctx.beginPath()
      ctx.arc(x, y, r * 0.55, 0, TAU)
      ctx.moveTo(x - r, y)
      ctx.lineTo(x + r, y)
      ctx.moveTo(x, y - r)
      ctx.lineTo(x, y + r)
      ctx.stroke()
    }
    ctx.restore()
    if (iris < 1) {
      paint(ctx, (lc) => {
        brush(lc, ringPath(x, y, r, r, { seed: 151, a0: -1.9, grow: 0.03 }), { w: 11, color: C.blue, to: ringP, seed: 152, dry: 0.55, flecks: 2 })
      })
    }
  }

  // signal fires through the three layers
  if (t >= 5.3) {
    paint(ctx, (lc) => {
      const light = (p, k) => {
        if (k <= 0) return
        const s = E.outBack(k, 2.2)
        lc.fillStyle = C.blue
        lc.beginPath()
        lc.arc(p[0], p[1], 22.5 * s, 0, TAU)
        lc.fill()
      }
      BOX.L1.forEach((p, i) => light(p, prog(t, 5.36 + i * 0.02, 5.46 + i * 0.02)))
      const pulse = (from, to, t0, seed) => {
        const k = prog(t, t0, t0 + 0.17)
        if (k <= 0 || k >= 1.3) return
        const u = E.inOutQuad(k)
        const a = Math.max(0, u - 0.32)
        const seg = [from, to]
        brush(lc, seg, { w: 6.5, color: C.blue, from: a, to: u, seed, ta: 0.4, tb: 0.1, startW: 0.15, endW: 1, rough: 0.05 })
      }
      BOX.L1.forEach((a, i) => BOX.L2.forEach((b, j) => pulse(a, b, 5.42 + hash2(i, j, 3) * 0.05, 160 + i * 4 + j)))
      BOX.L2.forEach((p, j) => light(p, prog(t, 5.6 + j * 0.018, 5.7 + j * 0.018)))
      BOX.L2.forEach((a, i) => BOX.L3.forEach((b, j) => pulse(a, b, 5.64 + hash2(i, j, 5) * 0.04, 190 + i * 3 + j)))
      BOX.L3.forEach((p, j) => light(p, prog(t, 5.82 + j * 0.02, 5.92 + j * 0.02)))
      // lock onto the paper draft and the code flap
      brush(lc, ringPath(478, 552, 104, 92, { rot: -0.18, seed: 171, a0: -2.4 }), { w: 9, color: C.blue, to: E.outCubic(prog(t, 5.86, 6.02)), seed: 172, dry: 0.6, flecks: 2 })
      brush(lc, cubic([432, 786], [500, 796], [580, 790], [652, 774], 30), { w: 9, color: C.blue, to: E.outCubic(prog(t, 5.98, 6.1)), seed: 175, dry: 0.5, endW: 0.4 })
    })
    // a little scratch math beside the lid
    const typed = Math.floor(prog(t, 6.04, 6.22) * 9)
    if (typed > 0) {
      ctx.font = `500 34px ${MONO}`
      ctx.fillStyle = C.muted
      ctx.textAlign = 'left'
      ctx.textBaseline = 'alphabetic'
      ctx.fillText('σ(Wx + b)'.slice(0, typed), 930, 250)
    }
  }
  // 拆 — the character comes apart along its own seam as the box opens
  screen(ctx)
  const zf = E.inQuart(prog(t, 6.36, 6.62))
  if (zf > 0) {
    const base = camD(6.36)
    const [fx, fy] = toScreen(base, 598, 328)
    const zr = cam.s / base.s
    ctx.translate(fx, fy)
    ctx.scale(zr, zr)
    ctx.translate(-fx, -fy)
  }
  if (t >= 4.4) {
    const k = E.outCubic(prog(t, 4.4, 4.52))
    const sp = E.outBack(prog(t, 5.1, 5.3), 2.2)
    const gb = K.chai
    ctx.save()
    ctx.translate(326, 546)
    ctx.scale(lerp(1.3, 1, k), lerp(1.3, 1, k))
    ctx.drawImage(gb.left, -gb.cx - 44 * sp, -gb.cy)
    ctx.drawImage(gb.right, -gb.cx + 44 * sp, -gb.cy)
    ctx.restore()
    paint(ctx, (lc) => {
      const x = 326 - gb.cx + gb.seam
      brush(lc, [[x + 4, 372], [x - 2, 540], [x + 3, 716]], { w: 14, color: C.blue, to: E.outCubic(prog(t, 5.2, 5.34)), seed: 141, dry: 0.5 })
    })
    maskedLine(ctx, 'take apart.', 192, 810, `italic 400 54px ${SERIF}`, C.muted, t, { size: 54, in: 4.58, stagger: 0.022 })
  }

  SCR = new DOMMatrix()
}

/* collage burst: small → huge → two-at-once → grid → into the stopwatch knot */
const COL = { c1: [640, 480], c2: [560, 560], c3: [560, 560], c4: [640, 480], c5: [640, 512], c6: [640, 512] }
function placeImg(ctx, im, size, cx, cy, s, ax = 0.5, ay = 0.5) {
  ctx.drawImage(im, cx - size[0] * s * ax, cy - size[1] * s * ay, size[0] * s, size[1] * s)
}
const GRID = { x0: 150, y0: 110, cw: 540, ch: 430, order: ['c1', 'c3', 'c5', 'c2', 'c6', 'c4'] }
function gridCell(i) {
  const col = i % 3
  const row = Math.floor(i / 3)
  return [GRID.x0 + col * GRID.cw + GRID.cw / 2, GRID.y0 + row * GRID.ch + GRID.ch / 2]
}
function shotCollage(ctx, t) {
  screen(ctx)
  const settle = (t0, dur = 0.16) => lerp(1.05, 1, E.outCubic(prog(t, t0, t0 + dur)))
  if (t < 6.78) {
    placeImg(ctx, A.c1, COL.c1, W / 2, H / 2 + 10, 0.66 * settle(6.62))
  } else if (t < 6.94) {
    const s = 2.55 * settle(6.78)
    const cx = 1060
    const cy = 600
    placeImg(ctx, A.c2, COL.c2, cx, cy, s)
    paint(ctx, (lc) => {
      lc.setTransform(SCR)
      const px = cx + (430 - 280) * s
      const py = cy + (150 - 280) * s
      brush(lc, ringPath(px, py, 150 * s * 0.42, 120 * s * 0.42, { seed: 181, rot: -0.3 }), { w: 22, color: C.blue, to: E.outCubic(prog(t, 6.8, 6.92)), seed: 182, dry: 0.6, flecks: 3 })
    })
  } else if (t < 7.16) {
    const hk = E.outCubic(prog(t, 6.94, 7.06))
    ctx.strokeStyle = C.rule
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(W / 2, 90)
    ctx.lineTo(W / 2, 90 + (H - 180) * hk)
    ctx.stroke()
    placeImg(ctx, A.c3, COL.c3, W / 4 + 20, H / 2 + 6, 1.18 * settle(6.94))
    if (t >= 6.975) placeImg(ctx, A.c4, COL.c4, (W * 3) / 4 - 10, H / 2 + 20, 1.12 * settle(6.975))
  } else if (t < 7.32) {
    placeImg(ctx, A.c6, COL.c6, 1380, 640, 1.85 * settle(7.16))
    placeImg(ctx, A.c5, COL.c5, 470, 330, 0.5 * settle(7.19))
  } else {
    // editorial grid; then push into the stopwatch's knotted cord
    const z = E.inQuart(prog(t, 7.66, 8.05))
    const knot = gridCell(1)
    const ks = 0.66
    const kx = knot[0] + (280 - 280) * ks
    const ky = knot[1] + (108 - 280) * ks
    const zs = logLerp(1, 1000 / (310 * ks), z)
    ctx.save()
    ctx.translate(lerp(kx, W / 2, z), lerp(ky, H / 2, z))
    ctx.scale(zs, zs)
    ctx.translate(-kx, -ky)
    ctx.strokeStyle = C.rule
    ctx.lineWidth = 2 / zs
    const gk = E.outCubic(prog(t, 7.32, 7.44))
    ctx.beginPath()
    for (let i = 1; i < 3; i++) {
      ctx.moveTo(GRID.x0 + i * GRID.cw, GRID.y0)
      ctx.lineTo(GRID.x0 + i * GRID.cw, GRID.y0 + 2 * GRID.ch * gk)
    }
    ctx.moveTo(GRID.x0, GRID.y0 + GRID.ch)
    ctx.lineTo(GRID.x0 + 3 * GRID.cw * gk, GRID.y0 + GRID.ch)
    ctx.stroke()
    GRID.order.forEach((key, i) => {
      const t0 = 7.33 + [0, 2, 4, 1, 3, 5][i] * (2 / 60)
      if (t < t0) return
      const [x, y] = gridCell(i)
      const fit = key === 'c3' ? ks : Math.min(0.66, 360 / COL[key][1])
      placeImg(ctx, A[key], COL[key], x, y, fit * lerp(1.08, 1, E.outCubic(prog(t, t0, t0 + 0.12))))
    })
    paint(ctx, (lc) => {
      brush(lc, ringPath(kx, ky, 128, 82, { seed: 191, rot: 0.05 }), { w: 8, color: C.blue, to: E.outCubic(prog(t, 7.48, 7.6)), seed: 192, dry: 0.6 })
    })
    ctx.restore()
  }
}

/* ---------- 算: knot → comb → four clean tracks → ruled notebook → 算 -- */

const TRACKS = [358, 396, 436, 479]
const COMB = { frame: camOf(480, 410, 1.2), page: camOf(1400, 404, 1.26) }
function camF(t) {
  const start = camOf(200, 412, 3.2, -0.36)
  let c = lerpCam(start, COMB.frame, E.outCubic(prog(t, 8.05, 8.4)))
  const k = E.inOutCubic(prog(t, 8.46, 8.92))
  if (k > 0) c = lerpCam(COMB.frame, COMB.page, k)
  c.cx += 34 * E.inOutQuad(prog(t, 8.92, 10.62))
  c.s *= 1 + 0.03 * E.inOutQuad(prog(t, 8.92, 10.62))
  return c
}
const trackPaths = TRACKS.map((y, i) => {
  const cx = 200 + (i - 1.5) * 26
  const cy = 412 + (i - 1.5) * 34
  const loops = []
  const turns = 1.05 + hash(i, 2) * 0.5
  for (let k = 0; k <= 70; k++) {
    const u = k / 70
    const a = hash(i, 7) * TAU + u * TAU * turns
    const r = 58 + 34 * Math.sin(u * 5 + i) + 14 * noise1(u * 8, i)
    loops.push([cx + Math.cos(a) * r * 1.15, cy + Math.sin(a) * r * 0.9])
  }
  const last = loops[loops.length - 1]
  const into = cubic(last, [last[0] + 90, last[1]], [300, y], [370, y], 24)
  const out = [[370, y], [990, y]]
  return { pts: [...loops, ...into.slice(1), ...out.slice(1)], y }
})
trackPaths.forEach((tp) => {
  tp.rs = resample(tp.pts, 2.8)
  let d = 0
  for (const p of tp.rs.p) if (p[0] >= 370 && Math.abs(p[1] - tp.y) < 0.5) { d = p[2]; break }
  tp.loopLen = d
})
function shotComb(ctx, t) {
  const cam = camF(t)
  const spin = E.inCubic(prog(t, 10.62, 10.85))
  if (spin > 0) SCR = new DOMMatrix().translate(W / 2, H / 2).rotate((spin * 72)).scale(1 + 0.3 * spin).translate(-W / 2, -H / 2)
  setCam(ctx, cam)

  // ruled notebook page
  ctx.lineCap = 'round'
  const rules = []
  for (let k = 1; k <= 7; k++) rules.push(TRACKS[0] - 40 * k, TRACKS[3] + 40 * k)
  rules.forEach((y, i) => {
    const k = E.outCubic(prog(t, 8.7 + (i % 7) * 0.03, 9.02 + (i % 7) * 0.03))
    if (k <= 0) return
    ctx.strokeStyle = C.rule
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(620, y)
    ctx.lineTo(lerp(620, 2700, k), y)
    ctx.stroke()
  })
  const mk = E.outCubic(prog(t, 8.96, 9.24))
  if (mk > 0) {
    ctx.strokeStyle = C.blue
    ctx.lineWidth = 2.2
    ctx.beginPath()
    ctx.moveTo(1322, 60)
    ctx.lineTo(1322, lerp(60, 780, mk))
    ctx.stroke()
  }

  // four tracks: loose loops, through the teeth, out straight, thinning to rules
  const heads = trackPaths.map((tp, i) => {
    const t0 = 8.1 + i * 0.03
    const loopK = prog(t, t0, t0 + 0.22)
    const shoot = E.inQuad(prog(t, t0 + 0.2, t0 + 0.5))
    return loopK < 1 ? tp.loopLen * E.outQuad(loopK) : tp.loopLen + (tp.rs.L - tp.loopLen) * shoot
  })
  paint(ctx, (lc) => {
    trackPaths.forEach((tp, i) => {
      brush(lc, null, {
        rs: tp.rs, w: 14, to: heads[i] / tp.rs.L, seed: 210 + i, rough: 0.12, endW: 1, tb: 0.01, dry: 0.45, flecks: 2,
        mul: (p) => (p[0] < 780 ? 1 : lerp(1, 0.16, clamp((p[0] - 780) / 200))),
      })
    })
  })
  // the comb (its printed tracks hidden — the live ones replace them)
  if (t < 8.34) {
    paint(ctx, (lc) => {
      const from = E.inCubic(prog(t, 8.16, 8.32))
      brush(lc, ringPath(200, 405, 196, 125, { seed: 191, rot: 0.41 }), { w: 8 * (4.89 / 3.2), color: C.blue, from, seed: 192, dry: 0.6 })
    })
  }
  ctx.save()
  ctx.beginPath()
  ctx.rect(-100, 0, 633, 800)
  ctx.clip()
  ctx.drawImage(A.comb, 0, 0)
  ctx.restore()
  trackPaths.forEach((tp, i) => {
    const t0 = 8.1 + i * 0.03 + 0.38
    const k = E.outQuad(prog(t, t0 + 0.12, t0 + 0.57))
    if (k <= 0) return
    ctx.strokeStyle = 'rgba(20,20,20,0.5)'
    ctx.lineWidth = 2.2
    ctx.beginPath()
    ctx.moveTo(982, tp.y)
    ctx.lineTo(lerp(982, 2800, k), tp.y)
    ctx.stroke()
  })

  // indented code on the rules
  const bar = (x0, x1, y, t0, color = C.ink) => {
    const k = E.outCubic(prog(t, t0, t0 + 0.08))
    if (k <= 0) return
    ctx.fillStyle = color
    const w = (x1 - x0) * k
    ctx.beginPath()
    ctx.roundRect(x0, y - 21, w, 12, 6)
    ctx.fill()
  }
  const glyph = (ch, x, y, t0) => {
    if (t < t0) return
    const k = E.outBack(prog(t, t0, t0 + 0.08), 2)
    ctx.save()
    ctx.translate(x, y - 6)
    ctx.scale(k, k)
    ctx.font = `600 40px ${MONO}`
    ctx.fillStyle = C.ink
    ctx.textAlign = 'center'
    ctx.textBaseline = 'alphabetic'
    ctx.fillText(ch, 0, 0)
    ctx.restore()
  }
  glyph('{', 1378, TRACKS[0], 9.02)
  bar(1410, 1640, TRACKS[0], 9.06)
  bar(1450, 1736, TRACKS[1], 9.13)
  bar(1450, 1588, TRACKS[2], 9.2, C.blue)
  bar(1606, 1690, TRACKS[2], 9.25)
  glyph('}', 1378, TRACKS[3], 9.31)
  const mt = Math.floor(prog(t, 9.3, 9.54) * 17)
  if (mt > 0) {
    ctx.font = `500 27px ${MONO}`
    ctx.fillStyle = C.muted
    ctx.textAlign = 'left'
    ctx.fillText('[ 0.21  1.70 ]'.slice(0, mt), 1800, TRACKS[0] - 40 * 2 - 9)
    ctx.fillText('[ 3.14  0.42 ]'.slice(0, Math.max(0, mt - 3)), 1800, TRACKS[0] - 40 - 9)
  }

  // 算 — on the ruled lines, with a blue swash along one rule
  if (t >= 9.58) {
    screen(ctx)
    const [sx0, sy0] = toScreen(cam, 900, 559)
    const [sx1] = toScreen(cam, 1240, 559)
    paint(ctx, (lc) => {
      lc.setTransform(ctx.getTransform())
      brush(lc, cubic([sx0, sy0 + 4], [sx0 + 120, sy0 - 4], [sx1 - 120, sy0 + 6], [sx1, sy0 - 2], 30), { w: 30, color: C.blue, to: E.outCubic(prog(t, 9.72, 9.88)), seed: 231, dry: 0.7, hairs: 6, flecks: 3 })
    })
    const k = E.outCubic(prog(t, 9.58, 9.7))
    ctx.save()
    ctx.translate(lerp(sx0, sx1, 0.5), sy0 - 178)
    ctx.scale(lerp(1.3, 1, k), lerp(1.3, 1, k))
    ctx.font = `700 330px ${SONG}`
    ctx.fillStyle = C.ink
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('算', 0, 0)
    ctx.restore()
    maskedLine(ctx, 'compute.', sx0 + 6, sy0 + 92, `italic 400 54px ${SERIF}`, C.muted, t, { size: 54, in: 9.86, stagger: 0.022 })
  }
  SCR = new DOMMatrix()
}

/* ---------- 写: pen releases one drop; the page prints itself blue ------ */

const PEN = { tip: [398, 521], hit: [398, 770] }
function camG(t) {
  const c = camOf(400, 512, lerp(1.0, 1.035, E.inOutQuad(prog(t, 11.1, 12.2))))
  return c
}
function bookClip(ctx) {
  ctx.beginPath()
  ctx.moveTo(-50, 690)
  ctx.lineTo(348, 690)
  ctx.lineTo(348, 708)
  ctx.lineTo(452, 708)
  ctx.lineTo(452, 690)
  ctx.lineTo(850, 690)
  ctx.lineTo(850, 1060)
  ctx.lineTo(-50, 1060)
  ctx.closePath()
}
function shotWrite(ctx, t) {
  const spin = 1 - E.outCubic(prog(t, 10.85, 11.1))
  if (spin > 0) SCR = new DOMMatrix().translate(W / 2, H / 2).rotate(-spin * 64).scale(1 + 0.3 * spin).translate(-W / 2, -H / 2)
  const cam = camG(t)
  setCam(ctx, cam)
  ctx.save()
  ctx.beginPath()
  ctx.rect(-50, -50, 900, 50 + 524)
  ctx.clip()
  ctx.drawImage(A.write, 0, 0)
  ctx.restore()
  ctx.save()
  bookClip(ctx)
  ctx.clip()
  ctx.drawImage(A.blank, 0, 0)
  ctx.restore()

  // ink spreads from where the drop lands
  const sk = prog(t, 11.56, 11.94)
  if (sk > 0) {
    const R = 640 * E.outCubic(sk)
    ctx.save()
    bookClip(ctx)
    ctx.clip()
    ctx.beginPath()
    for (let i = 0; i <= 96; i++) {
      const a = (i / 96) * TAU
      const rr = R * (1 + 0.16 * (noise1(i * 0.35, 9) * 2 - 1) * (1 - sk * 0.6))
      const x = PEN.hit[0] + Math.cos(a) * rr * 1.25
      const y = PEN.hit[1] + Math.sin(a) * rr * 0.62
      if (i) ctx.lineTo(x, y)
      else ctx.moveTo(x, y)
    }
    ctx.clip()
    ctx.drawImage(A.write, 0, 0)
    ctx.restore()
  }

  // the drop: swells at the nib, lets go, falls
  ctx.fillStyle = C.deep
  if (t >= 11.1 && t < 11.56) {
    const grow = E.outCubic(prog(t, 11.1, 11.4))
    const fall = E.inQuad(prog(t, 11.4, 11.56))
    const r = lerp(4, 38, grow)
    const neck = t < 11.4 ? 1 : 1 - prog(t, 11.4, 11.44)
    const cy = lerp(PEN.tip[1] + r * 1.15, PEN.hit[1] - r, fall)
    const stretch = 1 + 0.3 * fall
    ctx.save()
    ctx.translate(PEN.tip[0], cy)
    ctx.scale(1 / Math.sqrt(stretch), stretch)
    ctx.beginPath()
    ctx.arc(0, 0, r, 0, TAU)
    ctx.fill()
    ctx.beginPath()
    ctx.moveTo(-r * 0.62, -r * 0.78)
    ctx.quadraticCurveTo(0, -r * (1.1 + 1.6 * neck), 0, -r * (1.15 + 2.2 * neck))
    ctx.quadraticCurveTo(0, -r * (1.1 + 1.6 * neck), r * 0.62, -r * 0.78)
    ctx.fill()
    ctx.fillStyle = C.sheet
    ctx.beginPath()
    ctx.ellipse(-r * 0.42, -r * 0.1, r * 0.11, r * 0.36, 0.25, 0, TAU)
    ctx.fill()
    ctx.restore()
  }
  if (t >= 11.56) {
    const k = prog(t, 11.56, 11.66)
    if (k < 1) {
      ctx.fillStyle = C.deep
      ctx.beginPath()
      ctx.ellipse(PEN.hit[0], PEN.hit[1] - 4, lerp(30, 70, k), lerp(14, 6, k), 0, 0, TAU)
      ctx.fill()
    }
    ctx.fillStyle = C.deep
    for (let i = 0; i < 7; i++) {
      const fk = E.outQuad(prog(t, 11.56, 11.7 + hash(i, 1) * 0.08))
      const x = PEN.hit[0] + (hash(i, 2) * 2 - 1) * lerp(70, 250, hash(i, 3)) * fk
      const y = PEN.hit[1] + (fk * fk - fk) * 4 * lerp(40, 110, hash(i, 5)) + fk * lerp(-6, 70, hash(i, 6))
      ctx.beginPath()
      ctx.arc(x, y, lerp(2.2, 5, hash(i, 4)), 0, TAU)
      ctx.fill()
    }
  }
  SCR = new DOMMatrix()
}

/* ---------- calm breath: the line, then the lockup ---------------------- */

const LINE1 = '拆开看，'
const LINE2 = '再写清楚'
const TXT = { size: 128, font: `700 128px ${SONG}`, y1: 492, y2: 664 }
function shotLine(ctx, t) {
  screen(ctx)
  const g = 1 + 0.025 * E.inOutQuad(prog(t, 12.3, 13.55))
  ctx.translate(W / 2, 570)
  ctx.scale(g, g)
  ctx.translate(-W / 2, -570)
  ctx.font = TXT.font
  const full2 = ctx.measureText(LINE2 + '。').width
  const x2 = W / 2 - full2 / 2
  maskedLine(ctx, LINE1, W / 2, TXT.y1, TXT.font, C.ink, t, { size: TXT.size, in: 12.3, stagger: 0.04, dur: 0.22, align: 'center', out: 13.55 })
  maskedLine(ctx, LINE2, x2, TXT.y2, TXT.font, C.ink, t, { size: TXT.size, in: 12.56, stagger: 0.04, dur: 0.22, out: 13.58 })
  const dot = K.period
  const px = x2 + ctx.measureText(LINE2).width + dot.cx
  const py = TXT.y2 + dot.cy
  periodMark(ctx, t, px, py, dot.r, g)
}
// 。 painted as a blue brush ring; at 13.58 it flies off to become the drop's blue dot
function periodMark(ctx, t, px, py, r, g) {
  const fly = E.inOutCubic(prog(t, 13.58, 13.84))
  const target = LOCK.dropDot
  ctx.save()
  screen(ctx)
  const sx = W / 2 + (px - W / 2) * g
  const sy = 570 + (py - 570) * g
  const x = lerp(sx, target[0], fly) + Math.sin(fly * Math.PI) * -40
  const y = lerp(sy, target[1], fly) - Math.sin(fly * Math.PI) * 120
  const rr = lerp(r * g, LOCK.dotR, fly)
  paint(ctx, (lc) => {
    lc.setTransform(SCR)
    const p = E.outCubic(prog(t, 12.84, 12.98))
    const ring = ringPath(x, y, rr, rr, { seed: 251, a0: -2.3, grow: 0.04, wob: 0.05 })
    brush(lc, ring, { w: lerp(r * 0.42, rr * 2.1, fly), color: C.blue, to: p, seed: 252, dry: lerp(0.5, 0, fly), startW: 0.8, endW: 0.5, rough: 0.1 })
  })
  ctx.restore()
}

const LOCK = {
  nib: [700, 512],
  nibScale: 1.52,
  drop: [826, 574],
  dropScale: 1.12,
  word: [930, 612],
  dotR: 5 * 1.12,
  dropDot: [0, 0],
}
{
  const a = 8 * (Math.PI / 180)
  const dx = (62 - 50) * LOCK.dropScale
  const dy = (92 - 62) * LOCK.dropScale
  LOCK.dropDot = [LOCK.drop[0] + dx * Math.cos(a) - dy * Math.sin(a), LOCK.drop[1] + dx * Math.sin(a) + dy * Math.cos(a)]
}
function shotLock(ctx, t) {
  if (t < 13.85) shotLine(ctx, t)
  screen(ctx)
  // the drop grows out of the blue period
  const dk = E.inOutCubic(prog(t, 13.84, 14.04))
  if (dk > 0) ctx.drawImage(stickerMorph(dk), 0, 0)
  // the nib comes down and settles
  if (t >= 13.8) {
    const k = E.spring(prog(t, 13.8, 14.3), 1.6, 6.5)
    ctx.save()
    ctx.translate(LOCK.nib[0], lerp(-260, LOCK.nib[1], k))
    ctx.rotate(lerp(-30, -8, k) * (Math.PI / 180))
    ctx.scale(LOCK.nibScale, LOCK.nibScale)
    ctx.translate(-59, -62)
    stickerNib(ctx)
    ctx.restore()
  }
  if (t >= 13.84) {
    maskedLine(ctx, '映墨', LOCK.word[0], LOCK.word[1], `700 176px ${SONG}`, C.ink, t, { size: 176, in: 13.86, stagger: 0.06, dur: 0.26 })
    maskedLine(ctx, 'yingmo', LOCK.word[0] + 6, LOCK.word[1] + 76, `400 50px ${SERIF}`, C.muted, t, { size: 50, in: 14.02, stagger: 0.016, dur: 0.22, spacing: '3px' })
  }
  cropMarks(ctx, E.outBack(prog(t, 14.04, 14.18), 2))
}
function stickerMorph(k) {
  const m = K.lockMorph
  const mask = morphMask(m, k, [0, 0, 0], 0.8)
  const c = K.lockLayer
  const x = c.getContext('2d')
  x.setTransform(1, 0, 0, 1, 0, 0)
  x.clearRect(0, 0, W, H)
  x.globalCompositeOperation = 'source-over'
  x.drawImage(K.dropSticker, 0, 0)
  x.globalCompositeOperation = 'destination-in'
  x.drawImage(mask, 0, 0)
  x.globalCompositeOperation = 'source-over'
  return c
}
function drawDropSticker(ctx) {
  ctx.save()
  ctx.translate(LOCK.drop[0], LOCK.drop[1])
  ctx.rotate(8 * (Math.PI / 180))
  ctx.scale(LOCK.dropScale, LOCK.dropScale)
  ctx.translate(-50, -62)
  stickerDrop(ctx)
  ctx.restore()
}

/* ================================================================ timeline */

const SHOTS = [
  { start: 0, end: 1.4, draw: shotHook },
  { start: 1.4, end: 2.48, draw: shotSpy },
  { start: 2.48, end: 4.22, draw: shotRead },
  { start: 4.22, end: 6.62, draw: shotBox },
  { start: 6.62, end: 8.05, draw: shotCollage },
  { start: 8.05, end: 10.85, draw: shotComb },
  { start: 10.85, end: 12.2, draw: shotWrite },
  { start: 12.2, end: 13.55, draw: shotLine },
  { start: 13.55, end: DURATION + 1, draw: shotLock },
]
// hard cuts inside shots (motion blur never straddles a cut)
const CUTS = [0.5, 4.06, 6.78, 6.94, 7.16, 7.32, ...SHOTS.map((s) => s.start)].sort((a, b) => a - b)

// shutter samples by moment: fast moves get more
const BLUR = [
  [0.06, 0.26, 4], [0.6, 0.94, 4], [0.98, 1.16, 4], [1.16, 1.4, 8], [1.4, 1.58, 6], [1.64, 1.86, 8],
  [2.48, 2.98, 4], [2.98, 3.16, 3], [4.06, 4.42, 6], [4.4, 4.52, 3], [4.62, 5.04, 4], [5.04, 5.4, 6],
  [6.36, 6.62, 8], [6.62, 7.62, 2], [7.66, 8.05, 8], [8.05, 8.4, 8], [8.4, 8.62, 4], [8.46, 8.96, 8],
  [9.58, 9.7, 3], [10.62, 11.12, 8], [11.4, 11.6, 4], [13.58, 13.86, 4], [13.8, 14.1, 4],
]
function samplesAt(t) {
  let n = 1
  for (const [a, b, k] of BLUR) if (t >= a && t < b) n = Math.max(n, k)
  return n
}

export const CUES = [
  ['tick', 0.02, 0.7], ['snap', 0.14, 0.8], ['plink', 0.24, 0.9], ['swell', 0.27, 0.35], ['snap', 0.5, 0.7],
  ['paper', 0.62, 0.6], ['rise', 0.98, 0.8], ['whoosh', 1.4, 0.6], ['click', 1.58, 0.8], ['snap', 1.64, 1],
  ['thump', 1.64, 0.6], ['scratch', 1.88, 0.5, 0.18], ['scratch', 2.02, 0.4, 0.16], ['paper', 2.48, 0.7],
  ['tick', 2.9, 0.4], ['tick', 2.985, 0.45], ['tick', 3.07, 0.5], ['tick', 3.155, 0.55], ['tick', 3.24, 0.6],
  ['thump', 3.02, 0.8], ['scratch', 3.16, 0.7, 0.16], ['scratch', 3.42, 0.45, 0.36], ['scratch', 3.86, 0.6, 0.08],
  ['whoosh', 3.98, 0.35], ['thump', 4.24, 0.9], ['thump', 4.4, 0.5], ['scratch', 4.5, 0.4, 0.12], ['hum', 4.62, 0.35, 0.4],
  ['rise', 5.04, 0.45], ['latch', 5.26, 1], ['snap', 5.2, 0.7], ['blip', 5.36, 0.5, 0], ['blip', 5.6, 0.55, 1],
  ['blip', 5.82, 0.6, 2], ['scratch', 5.86, 0.4, 0.14], ['scratch', 5.98, 0.35, 0.1], ['type', 6.04, 0.4, 0.18],
  ['rise', 6.36, 0.7], ['snap', 6.62, 0.9], ['snap', 6.78, 0.9], ['scratch', 6.8, 0.35, 0.1], ['snap', 6.94, 0.8],
  ['snap', 6.975, 0.6], ['snap', 7.16, 0.9], ['tick', 7.19, 0.6], ['snap', 7.32, 0.8], ['tick', 7.36, 0.4],
  ['tick', 7.4, 0.4], ['tick', 7.43, 0.4], ['scratch', 7.48, 0.3, 0.12], ['rise', 7.66, 0.8], ['whoosh', 8.05, 0.8],
  ['scratch', 8.1, 0.6, 0.24], ['zip', 8.32, 0.8], ['whoosh', 8.5, 0.6], ['paper', 8.7, 0.35], ['type', 9.02, 0.45, 0.3],
  ['thump', 9.58, 0.9], ['scratch', 9.72, 0.6, 0.16], ['rise', 10.62, 0.8], ['whoosh', 10.86, 0.6], ['swell', 11.1, 0.25],
  ['tick', 11.4, 0.4], ['plink', 11.56, 1], ['swell', 11.58, 0.4], ['paper', 12.3, 0.4], ['paper', 12.56, 0.4],
  ['scratch', 12.84, 0.4, 0.12], ['paper', 13.56, 0.35], ['plink', 13.85, 0.5], ['click', 14.02, 0.7], ['chime', 14.04, 0.7],
]

/* ================================================================== frame */

let main
let mctx
let sub
let sctx

function drawScene(ctx, t) {
  SCR = new DOMMatrix()
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.globalAlpha = 1
  ctx.globalCompositeOperation = 'source-over'
  ctx.fillStyle = C.paper
  ctx.fillRect(0, 0, W, H)
  ctx.imageSmoothingQuality = 'high'
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (const shot of SHOTS) {
    if (t >= shot.start && t < shot.end) {
      ctx.save()
      shot.draw(ctx, t)
      ctx.restore()
      break
    }
  }
}

export function draw(t) {
  const n = samplesAt(t)
  if (n <= 1) {
    drawScene(mctx, t)
    return
  }
  let lo = 0
  let hi = DURATION + 1
  for (const c of CUTS) {
    if (c <= t) lo = c
    else if (c < hi) hi = c
  }
  const shutter = 0.5 / FPS
  for (let k = 0; k < n; k++) {
    const tk = clamp(t + ((k + 0.5) / n - 0.5) * shutter, lo, hi - 1e-4)
    drawScene(sctx, tk)
    mctx.setTransform(1, 0, 0, 1, 0, 0)
    mctx.globalAlpha = 1 / (k + 1)
    mctx.drawImage(sub, 0, 0)
  }
  mctx.globalAlpha = 1
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const im = new Image()
    im.onload = () => resolve(im)
    im.onerror = () => reject(new Error('cannot load ' + src))
    im.src = src
  })
}

export async function boot(canvas) {
  main = canvas
  mctx = main.getContext('2d')
  sub = makeCanvas()
  sctx = sub.getContext('2d')
  layer = makeCanvas()
  lctx = layer.getContext('2d')
  const entries = await Promise.all(Object.entries(SRC).map(async ([k, v]) => [k, await loadImage(v)]))
  for (const [k, v] of entries) A[k] = v
  await Promise.all([
    document.fonts.load(`700 330px ${SONG}`, '读算映墨拆开看再写清楚。'),
    document.fonts.load(`600 300px ${SANS}`, '拆'),
    document.fonts.load(`italic 400 54px ${SERIF}`, 'read'),
    document.fonts.load(`400 54px ${SERIF}`, 'yingmo'),
    document.fonts.load(`600 20px ${MONO}`, 'AB12'),
  ])

  const sp = makeCanvas(4, 4)
  const spx = sp.getContext('2d')
  spx.fillStyle = 'rgba(245,243,235,.26)'
  spx.beginPath()
  spx.arc(1.2, 1.2, 0.65, 0, TAU)
  spx.fill()
  spx.fillStyle = 'rgba(245,243,235,.18)'
  spx.beginPath()
  spx.arc(3.2, 3.0, 0.45, 0, TAU)
  spx.fill()
  stipple = mctx.createPattern(sp, 'repeat')

  // 拆: split the glyph into its two connected parts, 扌 and 斥
  K.chai = splitGlyph('拆', `600 300px ${SANS}`, 300)
  // 。 ink box, to paint the blue ring on top of it
  const pb = glyphBox('。', TXT.font, TXT.size)
  K.period = { cx: (pb.x0 + pb.x1) / 2, cy: (pb.y0 + pb.y1) / 2, r: Math.max(pb.x1 - pb.x0, pb.y1 - pb.y0) / 2 }

  // hook morph: the landed drop → the closed row of books
  K.hookMorph = makeMorph(
    W,
    H,
    (x) => drawDropShape(x, dropPose(0.27), 0.8, false),
    (x) => {
      setCam(x, camA(0.4))
      heroHalves(x, HERO.close)
    },
  )
  {
    const { sa, sb } = K.hookMorph
    let x0 = W
    let y0 = H
    let x1 = 0
    let y1 = 0
    for (let i = 0; i < W * H; i++) {
      if (sa[i] < 3 || sb[i] < 3) {
        const x = i % W
        const y = (i - x) / W
        if (x < x0) x0 = x
        if (x > x1) x1 = x
        if (y < y0) y0 = y
        if (y > y1) y1 = y
      }
    }
    K.hookBox = [Math.max(0, x0 - 4), Math.max(0, y0 - 4), Math.min(W, x1 + 5), Math.min(H, y1 + 5)]
  }
  // lockup morph: the blue dot → the drop sticker
  K.dropSticker = rasterShape(W, H, drawDropSticker)
  K.lockLayer = makeCanvas()
  K.lockMorph = makeMorph(
    W,
    H,
    (x) => {
      x.beginPath()
      x.arc(LOCK.dropDot[0], LOCK.dropDot[1], LOCK.dotR, 0, TAU)
      x.fill()
    },
    (x) => drawDropSticker(x),
  )
  return {
    ready: true,
    W,
    H,
    FPS,
    DURATION,
    FRAMES,
    CUES,
    draw,
    frame: (i) => {
      draw(i / FPS)
      return main.toDataURL('image/png')
    },
  }
}

export function playLoop(film, canvas) {
  const t0 = performance.now()
  const params = new URLSearchParams(window.location.search)
  const from = Number(params.get('from') || 0)
  const tick = () => {
    const t = (from + (performance.now() - t0) / 1000) % DURATION
    film.draw(t)
    canvas.dataset.t = t.toFixed(2)
    window.requestAnimationFrame(tick)
  }
  tick()
}
