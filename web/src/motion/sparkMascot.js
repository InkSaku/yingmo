// 续火花奶蛙（黄色小怪物）的动画引擎（D-134）。另一位值班角色灭建国见 sparkGiant.js（D-140）。
// 界面由 ui/SparkMascot.jsx 渲染；这里只按 data-m / data-eye 找节点，驱动眼睛、眼皮、身体和星星。
// 坐标单位：眼睛用素材像素（各姿势的 viewBox），身体位移用画框单位（画框宽 520，按实际宽度缩放）。

export const MASCOT_FRAME_WIDTH = 520

export const MASCOT_POSES = {
  desk: {
    w: 702,
    h: 505,
    headX: 215,
    eyes: [
      { iris: [295, 108, 30.5, 29.5], pupil: [298.4, 113.8, 16, 16.2], travel: [12, 10.5], fur: ['#f1e585', '#d1bb65'] },
      { iris: [392.9, 105.9, 10, 28.8, -13.2], pupil: [399.9, 113.3, 6, 15.8], travel: [3, 7], fur: ['#e6e089', '#c2b86c'], edge: true },
    ],
  },
  stand: {
    w: 409,
    h: 582,
    headX: 211,
    eyes: [
      { iris: [186.7, 43.5, 17.9, 21.6, 34.6], pupil: [184.6, 46, 9.8, 10.6], travel: [7.5, 7.2], fur: ['#f1eb93', '#ddcb75'] },
      { iris: [275.8, 53.2, 15.2, 21, -16.5], pupil: [278.2, 56.3, 8.8, 11.2], travel: [6, 6.6], fur: ['#efe890', '#d6c573'] },
    ],
  },
}

// 眼眶数据：[中心 x, 中心 y, 横半径, 竖半径, 倾斜角度]，按素材里绿色眼球拟合。
// 眼皮盖住的范围比画上的眼眶略大一圈，好把眼眶那道深绿边一起盖住；边缘再羽化，和脸上的绒毛接上。
export function eyeLidShape(eye) {
  const [cx, cy, rx0, ry0, tilt = 0] = eye.iris
  // 侧面那只眼睛贴着头的轮廓，不能往外扩，否则眼皮会伸到头外面。
  const pad = eye.edge ? 0.2 : Math.max(2, Math.min(rx0, ry0) * 0.085)
  const rx = rx0 + pad
  const ry = ry0 + pad
  const t = (tilt * Math.PI) / 180
  // 过中心的水平弦：眼皮的两个眼角就在这条弦的两端。
  const chord = 1 / Math.sqrt((Math.cos(t) / rx) ** 2 + (Math.sin(t) / ry) ** 2)
  return {
    cx,
    cy,
    tilt,
    rx,
    ry,
    chord,
    feather: eye.edge ? 0.45 : Math.max(1.1, Math.min(rx0, ry0) * 0.05),
    shade: Math.max(1.2, ry0 * 0.09),
    lash: Math.max(1, Math.min(rx0, ry0) * 0.06),
  }
}

const f2 = (v) => (Math.round(v * 100) / 100).toString()

// 把（可能倾斜的）眼眶椭圆沿水平中线竖向压扁到 s 倍，求压扁后椭圆的半径和倾角，给 SVG 弧线用。
function squashed(lid, s) {
  const t = (lid.tilt * Math.PI) / 180
  const c = Math.cos(t)
  const n = Math.sin(t)
  const A = (lid.rx * c) ** 2 + (lid.ry * n) ** 2
  const B = s * c * n * (lid.rx ** 2 - lid.ry ** 2)
  const C = s * s * ((lid.rx * n) ** 2 + (lid.ry * c) ** 2)
  const mid = (A + C) / 2
  const dev = Math.sqrt(((A - C) / 2) ** 2 + B * B)
  return {
    a: Math.sqrt(mid + dev),
    b: Math.sqrt(Math.max(0, mid - dev)),
    deg: (Math.atan2(2 * B, A - C) * 90) / Math.PI,
  }
}

// 眼球是个球，眼皮从上往下合：边缘总是从一个眼角弯到另一个眼角，
// 形状是眼眶上半（或下半）竖向压扁后的那段弧。amount 是盖住的比例（0 睁开，1 盖到底）：
// 上眼皮的边缘从顶上的 ⌒ 经过一条直线变成底下的 ◡，下眼皮反过来。
// flat 把边缘再压平一些，用于不耐烦的平眼皮。返回眼皮这一块（shape）和边缘那条线（edge）。
export function lidPaths(lid, amount, { lower = false, flat = 0 } = {}) {
  const { cx, cy, rx, ry, tilt, chord } = lid
  const k = lower ? 1 - 2 * amount : -1 + 2 * amount
  const left = `${f2(cx - chord)} ${f2(cy)}`
  const right = `${f2(cx + chord)} ${f2(cy)}`
  const s = Math.abs(k) * (1 - flat * 0.8)
  let margin = `L${left}`
  if (s > 0.004) {
    const e = squashed(lid, s)
    margin = `A${f2(e.a)} ${f2(Math.max(0.01, e.b))} ${f2(e.deg)} 0 ${k >= 0 ? 1 : 0} ${left}`
  }
  const outer = `M${left}A${f2(rx)} ${f2(ry)} ${f2(tilt)} 0 ${lower ? 0 : 1} ${right}`
  return { shape: `${outer}${margin}Z`, edge: `M${right}${margin}` }
}

const ramp = (v, w) => Math.max(0, Math.min(1, v / w))

// 一只眼睛在给定的上下眼皮位置时，各部件的路径和透明度。
// 眼皮几乎没盖下来时，边缘线、高光和投影一起淡出，免得睁着眼时眼眶上多一道线；
// 眼睛下半盖住了，眼球和脸之间才有一道接触阴影（光从上面来，阴影只在下沿）。
export function lidLook(lid, top, bottom, flat = 0) {
  const up = lidPaths(lid, top, { flat })
  const low = lidPaths(lid, bottom, { lower: true })
  const on = ramp(top, 0.07)
  const lowOn = ramp(bottom, 0.07) * (1 - ramp(top + bottom - 0.96, 0.04))
  const covered = Math.max(ramp(top - 0.55, 0.35), ramp(bottom, 0.2))
  const o = (v) => v.toFixed(3)
  return {
    d: {
      'lid-top': up.shape,
      'lid-top-shadow': up.shape,
      'lid-top-rim': up.edge,
      'lid-top-edge': up.edge,
      'lid-bottom': low.shape,
      'lid-bottom-rim': low.edge,
      'lid-bottom-edge': low.edge,
    },
    opacity: {
      'lid-top-shadow': o(0.4 * on * (1 - ramp(top - 0.85, 0.15))),
      'lid-top-rim': o(0.26 * on),
      'lid-top-edge': o(0.72 * on),
      'lid-bottom-rim': o(0.3 * lowOn),
      'lid-bottom-edge': o(0.34 * lowOn),
      'lid-crease': o(0.8 * covered),
    },
  }
}

// 每种心情的底色：身体小动作、眼皮、下眼皮（笑眼）、瞳孔大小与默认视线。
const MOOD_BASE = {
  armed: { idle: '', lid: 0, lower: 0, pupil: 1, gaze: 'pointer' },
  paused: { idle: '', lid: 0.16, lower: 0, pupil: 1, gaze: 'pointer' },
  working: { idle: 'typing', lid: 0.14, lower: 0, pupil: 1, gaze: 'laptop' },
  kept: { idle: '', lid: 0, lower: 0.24, pupil: 1.06, gaze: 'pointer' },
  night: { idle: '', lid: 0, lower: 0, pupil: 1, gaze: 'pointer' },
  error: { idle: 'tilted', lid: 0.34, lower: 0, pupil: 1, gaze: 'laptop' },
}

// 用户亲手做成一件事时的那句话：模拟检查通过、好友同步完成、打开每日自动发送。
const CHEER_LINES = {
  bind: '连上啦！',
  check: '检查通过！',
  sync: '名单理好了。',
  auto: '交给我。',
}

const POKE_LINES = {
  welcome: ['我在呢。', '嗯？', '在等你呀。', '痒……'],
  armed: ['', '嗯？', '干嘛。', '痒……'],
  paused: ['', '嗯……', '在歇着呢。', '痒……'],
  kept: ['嘿嘿。', '续上啦。', '别闹，在得意呢。', '……'],
  error: ['', '先把登录修好嘛。', '真的连不上了。', '唉……'],
  night: ['', '嗯……', '困。', '……'],
}

const reduceQuery = typeof window !== 'undefined' && window.matchMedia
  ? window.matchMedia('(prefers-reduced-motion: reduce)')
  : null
const darkQuery = typeof window !== 'undefined' && window.matchMedia
  ? window.matchMedia('(prefers-color-scheme: dark)')
  : null

const LID_PARTS = [
  'lid-top', 'lid-top-shadow', 'lid-top-rim', 'lid-top-edge',
  'lid-bottom', 'lid-bottom-rim', 'lid-bottom-edge', 'lid-crease',
]

const reduced = () => Boolean(reduceQuery?.matches)
const rand = (min, max) => min + Math.random() * (max - min)

function isDarkTheme() {
  const theme = document.documentElement.dataset.theme
  if (theme === 'dark') return true
  if (theme === 'light') return false
  return Boolean(darkQuery?.matches)
}

export function inView(el, whole = false) {
  if (!el?.isConnected) return false
  const r = el.getBoundingClientRect()
  if (r.width <= 0) return false
  if (whole) return r.top >= 0 && r.bottom <= window.innerHeight && r.left >= 0 && r.right <= window.innerWidth
  return r.bottom > 0 && r.top < window.innerHeight && r.right > 0 && r.left < window.innerWidth
}

export function createSparkMascot(root, { onLand, onLeave, onRestless, enter = false } = {}) {
  const pick = (name) => root.querySelector(`[data-m="${name}"]`)
  const n = {
    mascot: pick('mascot'),
    slide: pick('slide'),
    shadow: pick('shadow'),
    turn: pick('turn'),
    lean: pick('lean'),
    swap: pick('swap'),
    squash: pick('squash'),
    idle: pick('idle'),
    lapStar: pick('lap-star'),
    headStar: pick('head-star'),
    sweat: pick('sweat'),
    zzz: pick('zzz'),
    note: pick('note'),
    desk: pick('desk-edge'),
  }

  const rigs = {}
  for (const [name, pose] of Object.entries(MASCOT_POSES)) {
    const svg = root.querySelector(`[data-eyes="${name}"]`)
    const eyes = pose.eyes.map((eye, index) => {
      const group = svg.querySelector(`[data-eye="${index}"]`)
      const part = (key) => group.querySelector(`[data-part="${key}"]`)
      const center = eye.edge ? [eye.pupil[0], eye.pupil[1]] : [eye.iris[0], eye.iris[1]]
      return {
        eye,
        lid: eyeLidShape(eye),
        center,
        rest: [eye.pupil[0] - center[0], eye.pupil[1] - center[1]],
        cur: [eye.pupil[0] - center[0], eye.pupil[1] - center[1]],
        scale: 1,
        pupil: part('pupil'),
        glint: part('glint'),
        glint2: part('glint2'),
        lids: Object.fromEntries(LID_PARTS.map((key) => [key, part(key)])),
        written: '',
        lidWritten: '',
      }
    })
    rigs[name] = { svg, pose, eyes }
  }

  const S = {
    mood: null,
    pose: 'desk',
    cue: null,
    cueEl: null,
    gaze: 'pointer',
    gazeEl: null,
    lid: 0,
    lower: 0,
    pupil: 1,
    lidCur: 0,
    lowerCur: 0,
    flatCur: 0,
    lean: 0,
    leanCss: '',
    sleeping: false,
    deep: false,
    mirrored: false,
    sulk: false,
    away: false,
    hover: false,
    pokes: 0,
    lastPoke: 0,
    lastActive: performance.now(),
    pointer: null,
    blinkAt: 0,
    blinkTwice: false,
    blinkHold: 0,
    saccade: [0, 0],
    saccadeAt: 0,
    read: { x: -0.14, line: 0 },
    lidEase: 0.18,
    wakeGuard: 0,
    cheering: false,
    rub: { x: 0, dir: 0, turns: 0, at: 0, praised: -Infinity },
    glanced: false,
    fidgeted: false,
    fallen: false,
    dark: isDarkTheme(),
    visible: true,
    seen: true,
    missedCheer: null,
    flying: 0,
  }

  let destroyed = false
  let raf = 0
  let chain = Promise.resolve()
  const queue = []
  let draining = null
  let inFlight = null
  const timers = new Set()
  const flights = new Set()

  function later(fn, ms) {
    const id = window.setTimeout(() => {
      timers.delete(id)
      if (!destroyed) fn()
    }, ms)
    timers.add(id)
    return id
  }
  function cancelLater(id) {
    if (!id) return
    window.clearTimeout(id)
    timers.delete(id)
  }
  const sleep = (ms) => new Promise((resolve) => later(resolve, reduced() ? Math.min(ms, 40) : ms))
  const k = () => (n.mascot.offsetWidth || MASCOT_FRAME_WIDTH) / MASCOT_FRAME_WIDTH

  function anim(node, frames, opts) {
    if (!node || destroyed) return Promise.resolve()
    const a = node.animate(frames, { ...opts, duration: reduced() ? 1 : opts.duration })
    return a.finished.catch(() => {})
  }
  // 只取消脚本动画，保留 CSS 动画（例如星星的漂浮）。
  function dropScripted(node) {
    node?.getAnimations().forEach((a) => {
      if (typeof CSSAnimation === 'undefined' || !(a instanceof CSSAnimation)) a.cancel()
    })
  }

  // ───────── 文字气泡 ─────────
  let noteTimer = 0
  function say(text, ms = 1800) {
    if (!text || !n.note) return
    const pose = MASCOT_POSES[S.pose]
    const x = S.mirrored ? MASCOT_FRAME_WIDTH - pose.headX : pose.headX
    root.style.setProperty('--sp-note-x', String(x))
    n.note.textContent = text
    n.note.dataset.on = 'true'
    cancelLater(noteTimer)
    noteTimer = later(() => { delete n.note.dataset.on }, ms)
  }

  // ───────── 视线与眨眼 ─────────
  function setGaze(gaze, el = null) {
    const changed = gaze !== S.gaze || el !== S.gazeEl
    S.gaze = gaze
    S.gazeEl = el
    if (changed && !S.sleeping && Math.random() < 0.45) blink()
  }
  function blink(twice = false) {
    if (reduced() || S.sleeping) return
    S.blinkAt = performance.now()
    S.blinkTwice = twice
  }
  function scheduleBlink() {
    later(() => {
      if (!S.sleeping) blink(Math.random() < 0.22)
      scheduleBlink()
    }, rand(2400, 6200))
  }

  function targetPoint(el) {
    const r = el.getBoundingClientRect()
    return [r.left + r.width / 2, r.top + r.height / 2]
  }

  function gazeVector(rig, rect, pose, now) {
    const sx = rect.width / pose.w
    const sy = rect.height / pose.h
    const ex = rect.left + (S.mirrored ? pose.w - rig.center[0] : rig.center[0]) * sx
    const ey = rect.top + rig.center[1] * sy
    let target = null
    if (S.gaze === 'pointer' && S.pointer) target = S.pointer
    else if (S.gaze === 'el' && S.gazeEl?.isConnected) target = targetPoint(S.gazeEl)
    else if (S.gaze === 'laptop') {
      if (now > S.saccadeAt) {
        if (S.mood === 'working' || n.idle.dataset.idle === 'typing') {
          // 读屏幕：一行里从左往右几小跳，再扫回下一行开头；偶尔停下来想一想。
          const R = S.read
          if (R.x >= 0.1) {
            R.x = -0.14
            R.line = (R.line + 1) % 3
            S.saccadeAt = now + rand(420, 620)
          } else {
            R.x += rand(0.07, 0.1)
            S.saccadeAt = now + (Math.random() < 0.12 ? rand(1100, 1700) : rand(300, 460))
          }
          S.saccade = [R.x, R.line * 0.04 - 0.03]
        } else {
          S.saccade = Math.random() < 0.7 ? [0, 0] : [rand(-0.08, 0.08), rand(-0.04, 0.04)]
          S.saccadeAt = now + rand(1400, 2800)
        }
      }
      return [(S.mirrored ? -0.55 : 0.55) + S.saccade[0], 0.74 + S.saccade[1]]
    } else if (S.gaze === 'down') return [0.08, 0.92]

    if (!target) {
      if (now > S.saccadeAt) {
        S.saccade = Math.random() < 0.6 ? [0, 0] : [rand(-0.3, 0.3), rand(-0.16, 0.22)]
        S.saccadeAt = now + rand(900, 2400)
      }
      return S.saccade[0] || S.saccade[1] ? S.saccade : null
    }
    const dx = target[0] - ex
    const dy = target[1] - ey
    const d = Math.hypot(dx, dy) || 1
    const m = Math.min(1, d / 220)
    return [((S.mirrored ? -dx : dx) / d) * m, (dy / d) * m]
  }

  function frame(now) {
    raf = 0
    if (destroyed || !S.visible || document.hidden) return
    const rig = rigs[S.pose]
    const rect = rig.svg.getBoundingClientRect()
    const snap = reduced()

    let blinkAmount = 0
    if (S.blinkAt) {
      const t = now - S.blinkAt
      blinkAmount = t < 0 ? 0 : t < 70 ? t / 70 : t < 175 ? 1 - (t - 70) / 105 : 0
      if (t >= 175) {
        if (S.blinkTwice) {
          S.blinkTwice = false
          S.blinkAt = now + 70
        } else S.blinkAt = 0
      }
    }
    if (now < S.blinkHold) blinkAmount = Math.max(blinkAmount, 0.82)

    // 打盹时眼皮跟着呼吸微微起落；熟睡时已经合拢，不再动，免得眼缝一开一合。
    const lidTarget = S.lid + (S.sulk ? 0.28 : 0) + (S.sleeping && !S.deep ? Math.sin(now / 950) * 0.035 : 0)
    S.lidCur += (lidTarget - S.lidCur) * (snap ? 1 : S.lidEase)
    S.lowerCur += (S.lower - S.lowerCur) * (snap ? 1 : 0.14)
    S.flatCur += ((S.sulk ? 1 : 0) - S.flatCur) * (snap ? 1 : 0.12)
    const lidTop = Math.min(1, Math.max(S.lidCur, blinkAmount))
    const lidBottom = Math.max(0, Math.min(0.5, S.lowerCur))
    const lidSig = `${lidTop.toFixed(3)}|${lidBottom.toFixed(3)}|${S.flatCur.toFixed(2)}`

    const pupilTarget = S.pupil * (S.hover ? 1.1 : 1) * (S.dark ? 1.08 : 1)
    let leanVector = null

    for (const r of rig.eyes) {
      let v = gazeVector(r, rect, rig.pose, now)
      if (v && S.sulk) v = [-v[0], -0.5]
      if (!leanVector) leanVector = v
      const tx = v ? v[0] * r.eye.travel[0] : r.rest[0]
      const ty = v ? v[1] * r.eye.travel[1] : r.rest[1]
      const ease = snap ? 1 : 0.16
      r.cur[0] += (tx - r.cur[0]) * ease
      r.cur[1] += (ty - r.cur[1]) * ease
      r.scale += (pupilTarget - r.scale) * (snap ? 1 : 0.18)

      const px = r.center[0] + r.cur[0]
      const py = r.center[1] + r.cur[1]
      const [, , prx, pry] = r.eye.pupil
      if (lidSig !== r.lidWritten) {
        r.lidWritten = lidSig
        const look = lidLook(r.lid, lidTop, lidBottom, S.flatCur)
        for (const key in look.d) r.lids[key].setAttribute('d', look.d[key])
        for (const key in look.opacity) r.lids[key].setAttribute('opacity', look.opacity[key])
      }
      const sig = `${px.toFixed(2)}|${py.toFixed(2)}|${r.scale.toFixed(3)}`
      if (sig === r.written) continue
      r.written = sig

      r.pupil.setAttribute('cx', px.toFixed(2))
      r.pupil.setAttribute('cy', py.toFixed(2))
      r.pupil.setAttribute('rx', (prx * r.scale).toFixed(2))
      r.pupil.setAttribute('ry', (pry * r.scale).toFixed(2))
      r.glint.setAttribute('cx', (px - prx * 0.34 * r.scale).toFixed(2))
      r.glint.setAttribute('cy', (py - pry * 0.38 * r.scale).toFixed(2))
      r.glint2.setAttribute('cx', (px + prx * 0.3 * r.scale).toFixed(2))
      r.glint2.setAttribute('cy', (py + pry * 0.32 * r.scale).toFixed(2))
    }

    // 身体跟着视线微微探过去：以脚底为轴的斜切，桌面那条线不动。
    const leanMax = S.pose === 'stand' ? 2.2 : 1.1
    const leanTarget = S.gaze === 'pointer' && leanVector && !S.sleeping ? -leanVector[0] * leanMax * (S.hover ? 1.5 : 1) : 0
    S.lean += (leanTarget - S.lean) * (snap ? 1 : 0.07)
    const leanCss = Math.abs(S.lean) < 0.01 ? '' : `skewX(${S.lean.toFixed(3)}deg)`
    if (n.lean && leanCss !== S.leanCss) {
      n.lean.style.transform = leanCss
      S.leanCss = leanCss
    }

    raf = window.requestAnimationFrame(frame)
  }
  function startLoop() {
    if (!raf && !destroyed && S.visible && !document.hidden) raf = window.requestAnimationFrame(frame)
  }

  // ───────── 身体 ─────────
  function setIdle(kind) {
    if (kind) n.idle.dataset.idle = kind
    else delete n.idle.dataset.idle
  }
  function setPose(pose) {
    S.pose = pose
    root.dataset.pose = pose
  }
  async function swapPose(pose, instant = false) {
    if (S.pose === pose) return
    if (instant || reduced()) {
      setPose(pose)
      return
    }
    await anim(n.swap, [
      { transform: 'scale(1)', opacity: 1 },
      { transform: 'scale(.9, .86)', opacity: 0 },
    ], { duration: 150, easing: 'ease-in', fill: 'forwards' })
    setPose(pose)
    await anim(n.swap, [
      { transform: 'scale(.86, .9)', opacity: 0 },
      { transform: 'scale(1.05, .97)', opacity: 1, offset: 0.6 },
      { transform: 'scale(1)', opacity: 1 },
    ], { duration: 340, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'forwards' })
    dropScripted(n.swap)
  }
  function hop(height = 26) {
    const h = -height * k()
    anim(n.squash, [
      { transform: 'translateY(0) scale(1)' },
      { transform: 'translateY(0) scale(1.06, .9)', offset: 0.18 },
      { transform: `translateY(${h}px) scale(.96, 1.05)`, offset: 0.48 },
      { transform: 'translateY(0) scale(1.05, .93)', offset: 0.78 },
      { transform: 'translateY(0) scale(1)' },
    ], { duration: 760, easing: 'ease-in-out' })
    anim(n.shadow, [
      { transform: 'scale(1)', opacity: 1 },
      { transform: 'scale(1.06)', opacity: 1, offset: 0.18 },
      { transform: 'scale(.74)', opacity: 0.55, offset: 0.48 },
      { transform: 'scale(1.04)', opacity: 1, offset: 0.78 },
      { transform: 'scale(1)', opacity: 1 },
    ], { duration: 760, easing: 'ease-in-out' })
  }
  function squish() {
    S.blinkHold = performance.now() + 220
    anim(n.squash, [
      { transform: 'scale(1)' },
      { transform: 'scale(1.08, .88)', offset: 0.22 },
      { transform: 'scale(.95, 1.06)', offset: 0.5 },
      { transform: 'scale(1.02, .98)', offset: 0.75 },
      { transform: 'scale(1)' },
    ], { duration: 560, easing: 'ease-out' })
  }
  function sigh() {
    anim(n.squash, [
      { transform: 'scale(1)' },
      { transform: 'scale(1.025, .965)', offset: 0.45 },
      { transform: 'scale(1)' },
    ], { duration: 760, easing: 'ease-out' })
  }
  function nudge() {
    anim(n.squash, [
      { transform: 'scale(1)' },
      { transform: 'scale(.985, 1.02)', offset: 0.3 },
      { transform: 'scale(1)' },
    ], { duration: 320, easing: 'ease-out' })
  }

  function showLapStar(state) {
    if (!state) {
      n.lapStar.dataset.state = 'gone'
      return
    }
    n.lapStar.dataset.state = state
  }
  function lapStarHiddenWhileTurned(turned) {
    if (n.lapStar.dataset.state === 'gone') return
    n.lapStar.style.opacity = turned ? '0' : ''
  }

  async function turnTo(mirror) {
    if (S.mirrored === mirror) return
    lapStarHiddenWhileTurned(mirror)
    const from = mirror ? 1 : -1
    await anim(n.turn, [
      { transform: `scaleX(${from})` },
      { transform: 'scaleX(0)', offset: 0.5 },
      { transform: `scaleX(${-from})` },
    ], { duration: 320, easing: 'ease-in-out', fill: 'forwards' })
    S.mirrored = mirror
    root.dataset.mirrored = mirror ? 'true' : 'false'
    if (!mirror) dropScripted(n.turn)
  }

  let sulkTimer = 0
  async function sulk() {
    S.sulk = true
    say('哼。', 1600)
    await turnTo(true)
    cancelLater(sulkTimer)
    sulkTimer = later(async () => {
      if (S.away) return
      S.sulk = false
      await turnTo(false)
    }, 3400)
  }
  async function leave() {
    cancelLater(sulkTimer)
    S.away = true
    S.pokes = 0
    say('不跟你玩了。', 1400)
    await sleep(500)
    lapStarHiddenWhileTurned(true)
    await anim(n.slide, [
      { transform: 'translateX(0)' },
      { transform: 'translateX(-6%)', offset: 0.2 },
      { transform: 'translateX(130%)', opacity: 0 },
    ], { duration: 760, easing: 'ease-in', fill: 'forwards' })
    // 轮班时换另一位顶上；没人顶班就过一会儿自己回来。
    if (onLeave) {
      if (reduced()) await new Promise((resolve) => later(resolve, 1300))
      if (!destroyed) onLeave()
      return
    }
    await sleep(2400)
    await turnTo(false)
    S.sulk = false
    await anim(n.slide, [
      { transform: 'translateX(130%)', opacity: 1 },
      { transform: 'translateX(68%)', opacity: 1 },
    ], { duration: 520, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'forwards' })
    setGaze('pointer')
    blink(true)
    await sleep(1300)
    await anim(n.slide, [
      { transform: 'translateX(68%)' },
      { transform: 'translateX(0)' },
    ], { duration: 620, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'forwards' })
    dropScripted(n.slide)
    S.away = false
    lapStarHiddenWhileTurned(false)
  }

  // ───────── 打盹 ─────────
  let redozeTimer = 0
  let nodTimer = 0
  let wakeTimer = 0
  function doze(deep = false, { guard = 0 } = {}) {
    S.sleeping = true
    S.deep = deep
    // 熟睡时上下眼皮在下三分之一处合拢成一道 ◡；打盹只是上眼皮沉下来，还露一条缝。
    S.lid = deep ? 0.78 : 0.7
    S.lidEase = deep ? 0.18 : 0.035
    S.lower = deep ? 0.22 : 0
    S.wakeGuard = guard ? performance.now() + guard : 0
    setGaze('down')
    setIdle('dozing')
    n.zzz.dataset.on = 'true'
    cancelLater(nodTimer)
    if (!deep) nodTimer = later(nodOff, rand(3200, 4400))
  }
  // 打瞌睡时头一沉、猛地惊一下，眼睛睁开一瞬又慢慢合上，越睡越沉。
  function nodOff() {
    if (!S.sleeping || S.deep || reduced()) return
    anim(n.squash, [
      { transform: 'translate(0, 0) rotate(0)' },
      { transform: `translate(0, ${5 * k()}px) rotate(1deg)`, offset: 0.62, easing: 'ease-in' },
      { transform: `translate(0, ${-4 * k()}px) rotate(-.35deg)`, offset: 0.74, easing: 'ease-out' },
      { transform: 'translate(0, 0) rotate(0)' },
    ], { duration: 1700 })
    later(() => {
      if (!S.sleeping || S.deep) return
      S.lidEase = 0.4
      S.lid = 0.08
      setGaze('rest')
    }, 1060)
    later(() => {
      if (!S.sleeping || S.deep) return
      S.lidEase = 0.03
      S.lid = 0.84
      S.lower = 0.08
      setGaze('down')
    }, 1700)
    nodTimer = later(nodOff, rand(6500, 9000))
  }
  function wake(startle) {
    if (!S.sleeping) return
    S.sleeping = false
    S.lidEase = 0.18
    S.wakeGuard = 0
    cancelLater(nodTimer)
    cancelLater(wakeTimer)
    wakeTimer = 0
    dropScripted(n.squash)
    delete n.zzz.dataset.on
    restoreBase()
    S.lastActive = performance.now()
    S.glanced = false
    S.fidgeted = false
    if (!startle) return
    anim(n.squash, [
      { transform: 'translateY(0)' },
      { transform: `translateY(${-14 * k()}px) scale(.97, 1.04)`, offset: 0.35 },
      { transform: 'translateY(0)' },
    ], { duration: 420, easing: 'ease-out' })
    blink(true)
    if (S.mood === 'night') {
      say('……都续上了，再睡会儿。', 1800)
      cancelLater(redozeTimer)
      redozeTimer = later(() => {
        if (S.mood === 'night' && !S.sleeping) doze(true)
      }, 4200)
    } else say('我没睡！', 1500)
  }

  // ───────── 心情 ─────────
  function restoreBase() {
    const base = MOOD_BASE[S.mood] || MOOD_BASE.armed
    setIdle(base.idle)
    S.lid = base.lid
    S.lower = base.lower
    S.pupil = base.pupil
    setGaze(base.gaze)
  }

  function clearTransient() {
    cancelLater(sulkTimer)
    cancelLater(redozeTimer)
    cancelLater(nodTimer)
    cancelLater(wakeTimer)
    cancelLater(workTimer)
    wakeTimer = 0
    S.lidEase = 0.18
    S.wakeGuard = 0
    for (const node of [n.slide, n.turn]) dropScripted(node)
    S.mirrored = false
    S.sulk = false
    S.away = false
    root.dataset.mirrored = 'false'
    n.lapStar.style.opacity = ''
    S.sleeping = false
    S.deep = false
    delete n.zzz.dataset.on
    S.cue = null
    S.cueEl = null
    delete n.sweat.dataset.on
  }

  function fallDistance() {
    const star = n.lapStar.getBoundingClientRect()
    const desk = n.desk.getBoundingClientRect()
    return Math.max(0, desk.top - star.bottom + star.width * 0.12)
  }
  async function dropStar(instant) {
    if (S.fallen) return
    S.fallen = true
    showLapStar('dead')
    const fall = fallDistance()
    const end = `translate(${31 * k()}px, ${fall}px) rotate(74deg)`
    if (instant || reduced()) {
      n.lapStar.animate([{ transform: end }, { transform: end }], { duration: 1, fill: 'forwards' })
      return
    }
    await anim(n.lapStar, [
      { transform: 'translate(0, 0) rotate(0)' },
      { transform: `translate(${18 * k()}px, ${fall}px) rotate(40deg)`, offset: 0.55, easing: 'ease-in' },
      { transform: `translate(${24 * k()}px, ${fall - 30 * k()}px) rotate(58deg)`, offset: 0.72, easing: 'ease-out' },
      { transform: `translate(${28 * k()}px, ${fall}px) rotate(70deg)`, offset: 0.86, easing: 'ease-in' },
      { transform: `translate(${30 * k()}px, ${fall - 6 * k()}px) rotate(72deg)`, offset: 0.93 },
      { transform: end },
    ], { duration: 1100, fill: 'forwards' })
  }
  async function pickUp() {
    if (!S.fallen) return
    S.fallen = false
    const fall = fallDistance()
    say('捡回来了。', 1400)
    dropScripted(n.lapStar)
    await anim(n.lapStar, [
      { transform: `translate(${31 * k()}px, ${fall}px) rotate(74deg)` },
      { transform: `translate(0, ${-24 * k()}px) rotate(-10deg)`, offset: 0.7 },
      { transform: 'translate(0, 0) rotate(0)' },
    ], { duration: 700, easing: 'cubic-bezier(.22,1,.36,1)' })
  }

  function flightsIdle() {
    return draining || Promise.resolve()
  }

  // 干活：一阵一阵地敲，停下来读一会儿屏幕，再接着敲。
  let workTimer = 0
  function workLoop(typing) {
    cancelLater(workTimer)
    if (destroyed || S.mood !== 'working' || S.cue || S.sleeping) return
    setIdle(typing ? 'typing' : '')
    workTimer = later(() => workLoop(!typing), typing ? rand(2200, 4600) : rand(800, 1900))
  }

  async function applyMood(mood, first) {
    if (destroyed || S.mood === mood) return
    const prev = S.mood
    S.mood = mood
    root.dataset.mood = mood
    clearTransient()
    if (prev === 'error' && S.fallen) await pickUp()
    if (S.fallen && mood !== 'error') {
      dropScripted(n.lapStar)
      S.fallen = false
    }
    if (mood === 'kept' || mood === 'night') await flightsIdle()
    if (destroyed || S.mood !== mood) return

    n.headStar.dataset.on = mood === 'kept' ? 'true' : 'false'
    restoreBase()

    if (mood === 'welcome' || mood === 'armed' || mood === 'paused') {
      showLapStar(mood === 'paused' ? 'still' : 'bob')
      await swapPose('desk', first)
      if (mood === 'paused' && prev && !first) say('那我先歇会儿。', 1800)
    } else if (mood === 'working') {
      showLapStar('fast')
      await swapPose('desk', first)
      workLoop(true)
    } else if (mood === 'kept') {
      showLapStar(null)
      await swapPose('stand', first)
      hop()
      if (!first) say('都续上啦！', 2000)
    } else if (mood === 'night') {
      showLapStar(null)
      await swapPose('desk', first)
      doze(true)
    } else if (mood === 'error') {
      showLapStar('still')
      await swapPose('desk', first)
      await sleep(first ? 520 : 160)
      if (S.mood === 'error') await dropStar(false)
    }
    S.lastActive = performance.now()
    S.glanced = false
    S.fidgeted = false
  }

  // ───────── 送达：星星从电脑飞进名单 ─────────
  async function flyStar(target) {
    const from = n.lapStar
    const a = from.getBoundingClientRect()
    const b = target.getBoundingClientRect()
    const star = document.createElement('img')
    star.src = from.currentSrc || from.src
    star.alt = ''
    star.className = 'sp-m-flying'
    star.setAttribute('aria-hidden', 'true')
    star.style.left = `${a.left + window.scrollX}px`
    star.style.top = `${a.top + window.scrollY}px`
    star.style.inlineSize = `${a.width}px`
    document.body.append(star)
    flights.add(star)
    nudge()
    const prevGaze = [S.gaze, S.gazeEl]
    setGaze('el', star)
    const dx = b.left + b.width / 2 - (a.left + a.width / 2)
    const dy = b.top + b.height / 2 - (a.top + a.height / 2)
    const s = Math.max(0.2, b.width / Math.max(1, a.width))
    const lift = Math.min(-90, dy * 0.25 - 120)
    await anim(star, [
      { transform: 'translate(0, 0) scale(1) rotate(0)' },
      { transform: `translate(${dx * 0.18}px, ${lift}px) scale(1.25) rotate(120deg)`, offset: 0.32, easing: 'ease-in' },
      { transform: `translate(${dx}px, ${dy}px) scale(${s}) rotate(340deg)` },
    ], { duration: 1000, easing: 'cubic-bezier(.3,.1,.3,1)' })
    star.remove()
    flights.delete(star)
    if (S.gaze === 'el' && S.gazeEl === star) setGaze(prevGaze[0] === 'el' ? 'laptop' : prevGaze[0], null)
  }

  async function drain() {
    while (queue.length && !destroyed) {
      const id = queue.shift()
      inFlight = id
      // 名单里的星槽看得见就飞进去；名单在屏幕外（多半是手机）就飞向扉页上的送达计数。
      const slot = document.querySelector(`[data-spark-slot="${CSS.escape(String(id))}"]`)
      const tally = root.ownerDocument.querySelector('[data-spark-tally]')
      const target = inView(slot, true) ? slot : inView(tally, true) ? tally : null
      const canFly = target && !reduced() && S.visible && inView(n.lapStar)
        && n.lapStar.dataset.state !== 'gone'
      if (canFly) {
        S.flying += 1
        await flyStar(target)
        S.flying -= 1
      }
      if (destroyed) return
      inFlight = null
      onLand?.(id)
      if (canFly) await sleep(220)
    }
  }
  function deliver(ids) {
    for (const id of ids) if (!queue.includes(id) && id !== inFlight) queue.push(id)
    if (!draining) {
      draining = drain().finally(() => { draining = null })
    }
    return draining
  }

  // ───────── 站起来竖大拇指：用户亲手做成一件事的时候 ─────────
  async function doCheer(text) {
    if (destroyed || S.away || S.flying) return
    const mood = S.mood
    if (!mood || mood === 'working' || mood === 'error') return
    // 不在屏幕上时（页面滚去看执行记录了）先记着，回到屏幕上再补演。
    if (!S.seen || document.hidden) {
      S.missedCheer = { text, mood, at: performance.now() }
      return
    }
    S.missedCheer = null
    if (reduced()) {
      say(text, 2200)
      return
    }
    clearTransient()
    if (S.sleeping) wake(false)
    S.cheering = true
    const standing = S.pose === 'stand'
    if (!standing) {
      lapStarHiddenWhileTurned(true)
      await swapPose('stand')
    }
    hop(standing ? 18 : 30)
    setGaze('pointer')
    S.lid = 0
    S.lower = 0.38
    S.pupil = 1.08
    say(text, 2200)
    await sleep(2700)
    S.cheering = false
    if (destroyed) return
    if (!standing) await swapPose('desk')
    lapStarHiddenWhileTurned(false)
    restoreBase()
    if (mood === 'night') doze(true)
    S.lastActive = performance.now()
  }

  // 摸一摸：鼠标在他身上来回蹭几下，他先眯眼，蹭久了站起来比个大拇指。
  function onRub(x, now) {
    const R = S.rub
    if (now - R.at > 450) {
      R.turns = 0
      R.dir = 0
    }
    const dx = x - R.x
    R.x = x
    R.at = now
    if (Math.abs(dx) < 3) return
    const dir = Math.sign(dx)
    if (R.dir && dir !== R.dir) R.turns += 1
    R.dir = dir
    if (S.sleeping || S.away || S.cheering || S.flying || S.cue || S.mood === 'working') return
    if (R.turns === 3) {
      S.lower = Math.max(S.lower, 0.42)
      say('嘿嘿。', 1100)
      later(() => {
        if (!S.cheering && !S.sleeping) S.lower = (MOOD_BASE[S.mood] || MOOD_BASE.armed).lower
      }, 1600)
    }
    if (R.turns >= 7 && now - R.praised > 15000) {
      R.praised = now
      R.turns = 0
      chain = chain.then(() => doCheer('舒服！')).catch(() => {})
    }
  }

  // ───────── 按钮暗示：紧张 / 期待 ─────────
  function cue(kind, el = null, { quiet = false } = {}) {
    if (destroyed || kind === S.cue) return
    const prev = S.cue
    S.cue = kind
    S.cueEl = el
    if (kind) {
      if (S.away) return
      if (S.sleeping) wake(false)
      S.lastActive = performance.now()
      setGaze(el ? 'el' : 'pointer', el)
      if (kind === 'nervous') {
        setIdle('nervous')
        n.sweat.dataset.on = 'true'
        S.pupil = 0.68
      } else if (kind === 'hopeful') {
        S.pupil = 1.18
        S.lid = Math.min(S.lid, 0.08)
      }
      return
    }
    delete n.sweat.dataset.on
    if (S.sleeping) return
    restoreBase()
    if (S.mood === 'working') workLoop(true)
    if (prev === 'nervous' && !quiet) {
      sigh()
      say('呼……', 1100)
    }
  }

  // ───────── 戳他 ─────────
  function onPoke() {
    const now = performance.now()
    S.lastActive = now
    if (S.away) return
    if (S.sleeping) {
      wake(true)
      return
    }
    if (S.cheering) {
      squish()
      return
    }
    if (S.mood === 'working') {
      squish()
      say(Math.random() < 0.5 ? '别闹，在忙呢。' : '嘘——', 1400)
      return
    }
    S.pokes = now - S.lastPoke > 3500 ? 1 : S.pokes + 1
    S.lastPoke = now
    squish()
    if (S.mood === 'kept' && S.pokes < 5) {
      S.lower = Math.max(S.lower, 0.36)
      later(() => { if (S.mood === 'kept' && !S.sleeping) S.lower = MOOD_BASE.kept.lower }, 900)
      if (S.pokes === 1) hop(14)
    }
    if (S.pokes === 5) {
      sulk()
      onRestless?.()
      return
    }
    if (S.pokes >= 8) {
      leave()
      return
    }
    const lines = POKE_LINES[S.mood] || POKE_LINES.armed
    const line = lines[Math.min(S.pokes, lines.length) - 1]
    if (line && (S.mood === 'welcome' || S.pokes > 1 || Math.random() < 0.6)) say(line, 1300)
  }

  function onPointerEnter() {
    S.hover = true
  }
  function onPointerLeave() {
    S.hover = false
  }

  // ───────── 闲着的时候 ─────────
  function tick() {
    if (destroyed || !S.visible || document.hidden) return
    if (S.sleeping || S.away || S.cue || S.flying || S.cheering) return
    const idleMs = performance.now() - S.lastActive
    const mood = S.mood
    if (!mood || mood === 'working' || mood === 'night') return
    const dozeAfter = mood === 'paused' ? 6000 : mood === 'error' ? 30000 : 16000
    if (idleMs > dozeAfter) {
      doze(false)
      return
    }
    if (mood === 'armed' && idleMs > 3600 && !S.glanced) {
      S.glanced = true
      const clock = document.querySelector('[data-spark-clock]')
      if (clock) {
        setGaze('el', clock)
        later(() => { if (S.gaze === 'el' && S.gazeEl === clock) setGaze('laptop') }, 1500)
        later(() => { if (S.gaze === 'laptop' && S.mood === 'armed' && !S.cue) setGaze('rest') }, 2900)
      }
    }
    if (mood === 'armed' && idleMs > 10500 && !S.fidgeted) {
      S.fidgeted = true
      setGaze('laptop')
      setIdle('typing')
      later(() => {
        if (S.mood === 'armed' && !S.cue && !S.sleeping) {
          setIdle('')
          setGaze('rest')
        }
      }, 1700)
    }
    if (mood === 'error' && idleMs > 2600) {
      const lookingAtStar = S.gaze === 'el' && S.gazeEl === n.lapStar
      if (Math.random() < 0.12) setGaze(lookingAtStar ? 'laptop' : 'el', lookingAtStar ? null : n.lapStar)
    }
  }

  function onActivity(event) {
    const now = performance.now()
    S.lastActive = now
    if (event && 'clientX' in event && event.pointerType !== undefined) {
      S.pointer = [event.clientX, event.clientY]
      // 不只靠 pointerenter：页面载入时鼠标正停在他身上，浏览器不会补发进入事件。
      if (event.type === 'pointermove') {
        S.hover = event.pointerType === 'mouse' && n.mascot.contains(event.target)
        if (S.hover) onRub(event.clientX, now)
      }
    }
    if (S.sleeping && !S.deep) {
      // 刚切回页面时让人先看清他在睡，再被吵醒。
      if (now < S.wakeGuard) {
        if (!wakeTimer) {
          wakeTimer = later(() => {
            wakeTimer = 0
            if (S.sleeping && !S.deep) wake(true)
          }, S.wakeGuard - now)
        }
      } else wake(true)
    }
    if (!S.cue && !S.sleeping && (S.gaze === 'rest' || (S.gaze === 'el' && S.gazeEl?.dataset?.sparkClock !== undefined))) {
      const base = MOOD_BASE[S.mood] || MOOD_BASE.armed
      if (base.gaze === 'pointer') setGaze('pointer')
    }
    if (S.mood === 'armed' && n.idle.dataset.idle === 'typing' && !S.cue) setIdle('')
  }
  const onScroll = () => onActivity(null)

  function onThemeChange() {
    const dark = isDarkTheme()
    if (dark === S.dark) return
    S.dark = dark
    blink(true)
  }

  // ───────── 生命周期 ─────────
  const io = 'IntersectionObserver' in window
    ? new IntersectionObserver(([entry]) => {
      S.visible = entry.isIntersecting
      S.seen = entry.isIntersecting && entry.intersectionRatio >= 0.3
      if (S.visible) startLoop()
      if (S.seen) replayCheer()
    }, { threshold: [0, 0.3] })
    : null
  function replayCheer() {
    const missed = S.missedCheer
    if (!missed) return
    S.missedCheer = null
    if (missed.mood !== S.mood || performance.now() - missed.at > 30000) return
    later(() => {
      if (S.mood !== missed.mood || !S.seen || document.hidden) return
      chain = chain.then(() => doCheer(missed.text)).catch(() => {})
    }, 450)
  }
  io?.observe(root)
  const themeObserver = new MutationObserver(onThemeChange)
  themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
  darkQuery?.addEventListener?.('change', onThemeChange)
  // 切到别的标签页再回来，他已经睡着了。
  let hiddenAt = 0
  const onVisibility = () => {
    if (document.hidden) {
      hiddenAt = performance.now()
      return
    }
    const away = hiddenAt ? performance.now() - hiddenAt : 0
    hiddenAt = 0
    if (S.seen) replayCheer()
    const sleepy = S.mood === 'welcome' || S.mood === 'armed' || S.mood === 'paused' || S.mood === 'kept'
    if (away > 5000 && sleepy && S.visible && !S.sleeping && !S.away && !S.cue && !S.flying && !S.cheering && !reduced()) {
      doze(false, { guard: 1600 })
    }
    startLoop()
  }

  window.addEventListener('pointermove', onActivity, { passive: true })
  window.addEventListener('pointerdown', onActivity, { passive: true })
  window.addEventListener('keydown', onScroll)
  window.addEventListener('scroll', onScroll, { passive: true })
  document.addEventListener('visibilitychange', onVisibility)
  n.mascot.addEventListener('click', onPoke)
  n.mascot.addEventListener('pointerenter', onPointerEnter)
  n.mascot.addEventListener('pointerleave', onPointerLeave)
  const tickTimer = window.setInterval(tick, 400)

  setPose('desk')
  root.dataset.mirrored = 'false'
  scheduleBlink()
  startLoop()
  // 换班上来：从右边滑进画框坐好。
  if (enter) {
    root.dataset.entering = 'true'
    anim(n.slide, [
      { transform: 'translateX(60%)', opacity: 0 },
      { transform: 'translateX(18%)', opacity: 1, offset: 0.45 },
      { transform: 'translateX(0)', opacity: 1 },
    ], { duration: 760, easing: 'cubic-bezier(.22,1,.36,1)' }).then(() => { delete root.dataset.entering })
  }

  return {
    setMood(mood, { first = false } = {}) {
      chain = chain.then(() => applyMood(mood, first)).catch(() => {})
      return chain
    },
    cue,
    deliver,
    cheer(scene) {
      const text = CHEER_LINES[scene]
      if (!text) return chain
      chain = chain.then(() => doCheer(text)).catch(() => {})
      return chain
    },
    destroy() {
      destroyed = true
      if (raf) window.cancelAnimationFrame(raf)
      window.clearInterval(tickTimer)
      for (const id of timers) window.clearTimeout(id)
      timers.clear()
      for (const star of flights) star.remove()
      flights.clear()
      // 换班时还没飞完的星星直接落地，名单和计数不会卡住。
      const pending = inFlight === null ? [...queue] : [inFlight, ...queue]
      queue.length = 0
      inFlight = null
      io?.disconnect()
      themeObserver.disconnect()
      darkQuery?.removeEventListener?.('change', onThemeChange)
      window.removeEventListener('pointermove', onActivity)
      window.removeEventListener('pointerdown', onActivity)
      window.removeEventListener('keydown', onScroll)
      window.removeEventListener('scroll', onScroll)
      document.removeEventListener('visibilitychange', onVisibility)
      n.mascot.removeEventListener('click', onPoke)
      n.mascot.removeEventListener('pointerenter', onPointerEnter)
      n.mascot.removeEventListener('pointerleave', onPointerLeave)
      for (const node of [n.slide, n.turn, n.swap, n.squash, n.shadow, n.lapStar]) node?.getAnimations().forEach((a) => a.cancel())
      if (n.lean) n.lean.style.transform = ''
      n.lapStar.style.opacity = ''
      delete n.zzz.dataset.on
      delete n.sweat.dataset.on
      delete n.note.dataset.on
      pending.forEach((id) => onLand?.(id))
    },
  }
}
