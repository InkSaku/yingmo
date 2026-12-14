// 续火花奶蛙（黄色小怪物）的动画引擎（D-134）。另一位值班角色灭建国见 sparkGiant.js（D-140）。
// 界面由 ui/SparkMascot.jsx 渲染；这里只按 data-m / data-eye 找节点，驱动眼睛、眼皮、毛绒弹簧与星星。
// 坐标单位：眼睛用素材像素（各姿势的 viewBox），身体位移用画框单位（画框宽 520，按实际宽度缩放）。

import {
  anim as runAnim,
  createCastLifecycle,
  createPlushSpring,
  createRubDetector,
  createStarDeliverer,
  createTimerPool,
  createWakePokeController,
  dropScripted,
  inView,
  prefersReducedMotion,
  smoothStep,
  subscribeReducedMotion,
} from './sparkCastCore.js'

export { inView }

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

const darkQuery = typeof window !== 'undefined' && window.matchMedia
  ? window.matchMedia('(prefers-color-scheme: dark)')
  : null

const LID_PARTS = [
  'lid-top', 'lid-top-shadow', 'lid-top-rim', 'lid-top-edge',
  'lid-bottom', 'lid-bottom-rim', 'lid-bottom-edge', 'lid-crease',
]

const rand = (min, max) => min + Math.random() * (max - min)

function isDarkTheme() {
  const theme = document.documentElement.dataset.theme
  if (theme === 'dark') return true
  if (theme === 'light') return false
  return Boolean(darkQuery?.matches)
}

export function createSparkMascot(root, { onLand, onLeave, onLeaveRequest, onRestless, enter = false } = {}) {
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

  const timers = createTimerPool()
  const rub = createRubDetector()
  const wakePoke = createWakePokeController()
  const plush = createPlushSpring()

  const S = {
    mood: null,
    pose: 'desk',
    cue: null,
    cueEl: null,
    gaze: 'pointer',
    gazeEl: null,
    prevStarGaze: null,
    lid: 0,
    lower: 0,
    pupil: 1,
    lidCur: 0,
    lowerCur: 0,
    flatCur: 0,
    lean: 0,
    leanCss: '',
    squashCss: '',
    sleeping: false,
    deep: false,
    mirrored: false,
    sulk: false,
    away: false,
    hover: false,
    pressHold: false,
    pointer: null,
    blinkAt: 0,
    blinkTwice: false,
    blinkHold: 0,
    saccade: [0, 0],
    saccadeAt: 0,
    read: { x: -0.14, line: 0 },
    lidEase: 0.18,
    cheering: false,
    glanced: false,
    fidgeted: false,
    fallen: false,
    fallenY: 0,
    pendingMoodSync: false,
    dark: isDarkTheme(),
    missedCheer: null,
  }

  let raf = 0
  let lastFrameAt = 0
  let moodToken = 0
  let cheerToken = 0
  let leaveToken = 0
  let activePointerId = null
  let hadPointerPress = false
  let noteTimer = 0
  let sulkTimer = 0
  let redozeTimer = 0
  let nodTimer = 0
  let workTimer = 0
  let cheerTimer = 0

  const anim = (node, frames, opts) => runAnim(node, frames, opts, timers.isDestroyed)
  const k = () => (n.mascot.offsetWidth || MASCOT_FRAME_WIDTH) / MASCOT_FRAME_WIDTH

  // ───────── 文字气泡 ─────────
  function hideNote() {
    timers.cancelLater(noteTimer)
    noteTimer = 0
    if (n.note) delete n.note.dataset.on
  }

  function say(text, ms = 1800) {
    if (!text || !n.note) return
    const pose = MASCOT_POSES[S.pose]
    const x = S.mirrored ? MASCOT_FRAME_WIDTH - pose.headX : pose.headX
    root.style.setProperty('--sp-note-x', String(x))
    n.note.textContent = text
    n.note.dataset.on = 'true'
    timers.cancelLater(noteTimer)
    noteTimer = timers.later(() => { delete n.note.dataset.on }, ms)
  }

  // ───────── 视线、眨眼与渲染调度 ─────────
  function requestRender() {
    if (raf || timers.isDestroyed() || !lifecycle.visible || document.hidden) return
    raf = window.requestAnimationFrame(frame)
  }

  function setGaze(gaze, el = null) {
    const changed = gaze !== S.gaze || el !== S.gazeEl
    S.gaze = gaze
    S.gazeEl = el
    if (changed && !S.sleeping && Math.random() < 0.45) blink()
    requestRender()
  }

  function blink(twice = false) {
    if (prefersReducedMotion() || S.sleeping) return
    S.blinkAt = performance.now()
    S.blinkTwice = twice
    requestRender()
  }

  function scheduleBlink() {
    timers.later(() => {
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
      if (!prefersReducedMotion() && now > S.saccadeAt) {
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
      const saccade = prefersReducedMotion() ? [0, 0] : S.saccade
      return [(S.mirrored ? -0.55 : 0.55) + saccade[0], 0.74 + saccade[1]]
    } else if (S.gaze === 'down') return [0.08, 0.92]

    if (!target) {
      if (!prefersReducedMotion() && now > S.saccadeAt) {
        S.saccade = Math.random() < 0.6 ? [0, 0] : [rand(-0.3, 0.3), rand(-0.16, 0.22)]
        S.saccadeAt = now + rand(900, 2400)
      }
      if (prefersReducedMotion()) return null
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
    if (timers.isDestroyed() || !lifecycle.visible || document.hidden) {
      lastFrameAt = 0
      return
    }
    const dt = lastFrameAt ? Math.min(50, Math.max(1, now - lastFrameAt)) : 16.6667
    lastFrameAt = now

    const rig = rigs[S.pose]
    const rect = rig.svg.getBoundingClientRect()
    const snap = prefersReducedMotion()

    let blinkAmount = 0
    if (!snap && S.blinkAt) {
      const t = now - S.blinkAt
      blinkAmount = t < 0 ? 0 : t < 70 ? t / 70 : t < 175 ? 1 - (t - 70) / 105 : 0
      if (t >= 175) {
        if (S.blinkTwice) {
          S.blinkTwice = false
          S.blinkAt = now + 70
        } else S.blinkAt = 0
      }
    }
    if (!snap && now < S.blinkHold) blinkAmount = Math.max(blinkAmount, 0.82)
    if (!snap && S.pressHold) blinkAmount = Math.max(blinkAmount, 0.38)

    // 打盹时眼皮跟着呼吸微微起落；熟睡时已经合拢，不再动，免得眼缝一开一合。
    const lidTarget = S.lid + (S.sulk ? 0.28 : 0) + (!snap && S.sleeping && !S.deep ? Math.sin(now / 950) * 0.035 : 0)
    S.lidCur += (lidTarget - S.lidCur) * (snap ? 1 : smoothStep(S.lidEase, dt))
    S.lowerCur += (S.lower - S.lowerCur) * (snap ? 1 : smoothStep(0.14, dt))
    S.flatCur += ((S.sulk ? 1 : 0) - S.flatCur) * (snap ? 1 : smoothStep(0.12, dt))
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
      const eyeEase = snap ? 1 : smoothStep(0.16, dt)
      const scaleEase = snap ? 1 : smoothStep(0.18, dt)
      r.cur[0] += (tx - r.cur[0]) * eyeEase
      r.cur[1] += (ty - r.cur[1]) * eyeEase
      r.scale += (pupilTarget - r.scale) * scaleEase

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

    // 减少动态下关闭身体倾斜与毛绒弹簧，并停掉空转循环，仅在事件触发时按需重绘。
    if (snap) {
      S.lean = 0
      if (n.lean && S.leanCss) {
        n.lean.style.transform = ''
        S.leanCss = ''
      }
      if (plush.isActive() || S.squashCss) {
        plush.reset()
        if (n.squash) n.squash.style.transform = ''
        S.squashCss = ''
      }
      lastFrameAt = 0
      return
    }

    // 身体跟着视线微微探过去：以脚底为轴的斜切，桌面那条线不动。
    const leanMax = S.pose === 'stand' ? 2.2 : 1.1
    const leanTarget = S.gaze === 'pointer' && leanVector && !S.sleeping ? -leanVector[0] * leanMax * (S.hover ? 1.5 : 1) : 0
    S.lean += (leanTarget - S.lean) * smoothStep(0.07, dt)
    const leanCss = Math.abs(S.lean) < 0.01 ? '' : `skewX(${S.lean.toFixed(3)}deg)`
    if (n.lean && leanCss !== S.leanCss) {
      n.lean.style.transform = leanCss
      S.leanCss = leanCss
    }

    // 毛绒弹簧按压与回弹：实时写入 squash 层，静止时清空以免干扰其他动画。
    if (plush.isActive()) {
      const spring = plush.step(dt, now)
      if (n.squash && spring.transform !== S.squashCss) {
        n.squash.style.transform = spring.transform
        S.squashCss = spring.transform
      }
    } else if (S.squashCss) {
      if (n.squash) n.squash.style.transform = ''
      S.squashCss = ''
    }

    raf = window.requestAnimationFrame(frame)
  }

  // ───────── 身体与毛绒按压 ─────────
  function clearPlush() {
    plush.reset()
    S.pressHold = false
    if (n.squash && S.squashCss) {
      n.squash.style.transform = ''
      S.squashCss = ''
    }
  }

  function setIdle(kind) {
    if (kind) n.idle.dataset.idle = kind
    else delete n.idle.dataset.idle
  }

  function setPose(pose) {
    S.pose = pose
    root.dataset.pose = pose
    requestRender()
  }

  async function swapPose(pose, instant = false) {
    if (S.pose === pose) return
    if (instant || prefersReducedMotion()) {
      dropScripted(n.swap)
      setPose(pose)
      return
    }
    dropScripted(n.swap)
    await anim(n.swap, [
      { transform: 'scale(1)', opacity: 1 },
      { transform: 'scale(.9, .86)', opacity: 0 },
    ], { duration: 150, easing: 'ease-in', fill: 'forwards' })
    if (timers.isDestroyed()) return
    setPose(pose)
    await anim(n.swap, [
      { transform: 'scale(.86, .9)', opacity: 0 },
      { transform: 'scale(1.05, .97)', opacity: 1, offset: 0.6 },
      { transform: 'scale(1)', opacity: 1 },
    ], { duration: 340, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'forwards' })
    dropScripted(n.swap)
  }

  function hop(height = 18) {
    if (prefersReducedMotion()) return
    clearPlush()
    dropScripted(n.squash)
    dropScripted(n.shadow)
    const h = -height * k()
    anim(n.squash, [
      { transform: 'translateY(0) scale(1)' },
      { transform: 'translateY(0) scale(1.055, .91)', offset: 0.18 },
      { transform: `translateY(${h}px) scale(.97, 1.035)`, offset: 0.48 },
      { transform: 'translateY(0) scale(1.045, .935)', offset: 0.78 },
      { transform: 'translateY(0) scale(1)' },
    ], { duration: 720, easing: 'ease-in-out' })
    anim(n.shadow, [
      { transform: 'scale(1)', opacity: 1 },
      { transform: 'scale(1.05)', opacity: 1, offset: 0.18 },
      { transform: 'scale(.76)', opacity: 0.58, offset: 0.48 },
      { transform: 'scale(1.04)', opacity: 1, offset: 0.78 },
      { transform: 'scale(1)', opacity: 1 },
    ], { duration: 720, easing: 'ease-in-out' })
  }

  function sigh() {
    if (prefersReducedMotion()) return
    dropScripted(n.squash)
    plush.impulse(2.6)
    requestRender()
  }

  function nudge() {
    if (prefersReducedMotion()) return
    if (plush.isPressed()) return
    dropScripted(n.squash)
    plush.impulse(-2.8)
    requestRender()
  }

  function pressDown(event) {
    if (!event.isPrimary || event.button > 0) return
    if (S.away || S.sleeping) return
    hadPointerPress = true
    activePointerId = event.pointerId
    if (prefersReducedMotion()) return
    dropScripted(n.squash)
    dropScripted(n.shadow)
    S.pressHold = true
    plush.pressDown(performance.now())
    requestRender()
  }

  function releasePress(event, cancelled = false) {
    if (activePointerId !== null && event?.pointerId !== undefined && event.pointerId !== activePointerId) return
    activePointerId = null
    S.pressHold = false
    if (cancelled) hadPointerPress = false
    if (!plush.isPressed()) return
    plush.pressUp(performance.now(), { cancelled })
    requestRender()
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
    requestRender()
  }

  async function sulk() {
    S.sulk = true
    say('哼。', 1600)
    await turnTo(true)
    timers.cancelLater(sulkTimer)
    sulkTimer = timers.later(async () => {
      if (S.away) return
      S.sulk = false
      await turnTo(false)
    }, 3400)
  }

  async function leave() {
    timers.cancelLater(sulkTimer)
    interruptCheer()
    clearPlush()
    S.away = true
    const token = ++leaveToken
    const handoff = onLeaveRequest?.()
    say('不跟你玩了。', 1400)

    // 下一位准备好再退场；减少动态下先留在台上展示告别台词，不提前留空舞台。
    const holdMs = prefersReducedMotion() ? 1300 : 500
    await (handoff ? Promise.all([timers.wait(holdMs), handoff.ready]) : timers.wait(holdMs))
    if (timers.isDestroyed() || token !== leaveToken || handoff?.isCancelled()) return

    if (!prefersReducedMotion()) {
      lapStarHiddenWhileTurned(true)
      await anim(n.slide, [
        { transform: 'translateX(0)', opacity: 1 },
        { transform: 'translateX(-6%)', opacity: 1, offset: 0.2 },
        { transform: 'translateX(130%)', opacity: 0 },
      ], { duration: 760, easing: 'ease-in', fill: 'forwards' })
      if (timers.isDestroyed() || token !== leaveToken || handoff?.isCancelled()) return
    }

    if (handoff) {
      handoff.commit()
      return
    }
    if (onLeave) {
      onLeave()
      return
    }
    await timers.sleep(2400)
    if (timers.isDestroyed() || token !== leaveToken) return
    await turnTo(false)
    S.sulk = false
    await anim(n.slide, [
      { transform: 'translateX(130%)', opacity: 1 },
      { transform: 'translateX(68%)', opacity: 1 },
    ], { duration: 520, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'forwards' })
    setGaze('pointer')
    blink(true)
    await timers.sleep(1300)
    if (timers.isDestroyed() || token !== leaveToken) return
    await anim(n.slide, [
      { transform: 'translateX(68%)' },
      { transform: 'translateX(0)' },
    ], { duration: 620, easing: 'cubic-bezier(.22,1,.36,1)', fill: 'forwards' })
    dropScripted(n.slide)
    S.away = false
    lapStarHiddenWhileTurned(false)
  }

  function cancelLeave() {
    if (!S.away) return
    leaveToken += 1
    S.away = false
    S.sulk = false
    wakePoke.reset()
    timers.cancelLater(sulkTimer)
    hideNote()

    const currentStyle = getComputedStyle(n.slide)
    const fromTransform = currentStyle.transform && currentStyle.transform !== 'none' ? currentStyle.transform : 'none'
    const fromOpacity = Number.parseFloat(currentStyle.opacity)
    const needsReturn = fromTransform !== 'none' || (Number.isFinite(fromOpacity) && fromOpacity < 0.99)

    dropScripted(n.slide)
    dropScripted(n.turn)
    S.mirrored = false
    root.dataset.mirrored = 'false'
    lapStarHiddenWhileTurned(false)
    if (S.pendingMoodSync && S.mood) {
      void applyMood(S.mood, true)
    } else {
      restoreBase()
    }
    lifecycle.touch()
    requestRender()

    if (needsReturn && !prefersReducedMotion()) {
      anim(n.slide, [
        { transform: fromTransform, opacity: Number.isFinite(fromOpacity) ? fromOpacity : 1 },
        { transform: 'translateX(0)', opacity: 1 },
      ], { duration: 360, easing: 'cubic-bezier(.22,1,.36,1)' })
    }
  }

  // ───────── 打盹 ─────────
  function doze(deep = false, { guard = 0 } = {}) {
    S.sleeping = true
    S.deep = deep
    // 熟睡时上下眼皮在下三分之一处合拢成一道 ◡；打盹只是上眼皮沉下来，还露一条缝。
    S.lid = deep ? 0.78 : 0.7
    S.lidEase = deep ? 0.18 : 0.035
    S.lower = deep ? 0.22 : 0
    lifecycle.setWakeGuard(guard)
    setGaze('down')
    setIdle('dozing')
    n.zzz.dataset.on = 'true'
    timers.cancelLater(nodTimer)
    if (!deep) nodTimer = timers.later(nodOff, rand(3200, 4400))
    requestRender()
  }

  // 打瞌睡时头一沉、猛地惊一下，眼睛睁开一瞬又慢慢合上，越睡越沉。
  function nodOff() {
    if (!S.sleeping || S.deep || prefersReducedMotion()) return
    clearPlush()
    anim(n.squash, [
      { transform: 'translate(0, 0) rotate(0)' },
      { transform: `translate(0, ${5 * k()}px) rotate(1deg)`, offset: 0.62, easing: 'ease-in' },
      { transform: `translate(0, ${-4 * k()}px) rotate(-.35deg)`, offset: 0.74, easing: 'ease-out' },
      { transform: 'translate(0, 0) rotate(0)' },
    ], { duration: 1700 })
    timers.later(() => {
      if (!S.sleeping || S.deep) return
      S.lidEase = 0.4
      S.lid = 0.08
      setGaze('rest')
    }, 1060)
    timers.later(() => {
      if (!S.sleeping || S.deep) return
      S.lidEase = 0.03
      S.lid = 0.84
      S.lower = 0.08
      setGaze('down')
    }, 1700)
    nodTimer = timers.later(nodOff, rand(6500, 9000))
  }

  function wake(startle) {
    if (!S.sleeping) return
    S.sleeping = false
    S.deep = false
    S.lidEase = 0.18
    lifecycle.setWakeGuard(0)
    timers.cancelLater(nodTimer)
    clearPlush()
    dropScripted(n.squash)
    delete n.zzz.dataset.on
    restoreBase()
    lifecycle.touch()
    S.glanced = false
    S.fidgeted = false
    requestRender()
    if (!startle) return
    anim(n.squash, [
      { transform: 'translateY(0)' },
      { transform: `translateY(${-14 * k()}px) scale(.97, 1.04)`, offset: 0.35 },
      { transform: 'translateY(0)' },
    ], { duration: 420, easing: 'ease-out' })
    blink(true)
    if (S.mood === 'night') {
      say('……都续上了，再睡会儿。', 1800)
      timers.cancelLater(redozeTimer)
      redozeTimer = timers.later(() => {
        if (S.mood === 'night' && !S.sleeping) doze(true)
      }, 4200)
    } else say('我没睡！', 1500)
  }

  // ───────── 心情与可打断庆祝 ─────────
  function restoreBase() {
    const base = MOOD_BASE[S.mood] || MOOD_BASE.armed
    setIdle(base.idle)
    S.lid = base.lid
    S.lower = base.lower
    S.pupil = base.pupil
    setGaze(base.gaze)
  }

  function interruptCheer() {
    cheerToken += 1
    timers.cancelLater(cheerTimer)
    cheerTimer = 0
    if (!S.cheering) return
    S.cheering = false
    hideNote()
    dropScripted(n.swap)
    dropScripted(n.squash)
    dropScripted(n.shadow)
    lapStarHiddenWhileTurned(false)
  }

  function clearTransient() {
    interruptCheer()
    timers.cancelLater(sulkTimer)
    timers.cancelLater(redozeTimer)
    timers.cancelLater(nodTimer)
    timers.cancelLater(workTimer)
    lifecycle.setWakeGuard(0)
    S.lidEase = 0.18
    clearPlush()
    for (const node of [n.slide, n.turn, n.swap, n.squash, n.shadow]) dropScripted(node)
    S.mirrored = false
    S.sulk = false
    root.dataset.mirrored = 'false'
    n.lapStar.style.opacity = ''
    S.sleeping = false
    S.deep = false
    delete n.zzz.dataset.on
    S.cue = null
    S.cueEl = null
    delete n.sweat.dataset.on
    hideNote()
    rub.reset()
  }

  function fallDistance() {
    const star = n.lapStar.getBoundingClientRect()
    const desk = n.desk.getBoundingClientRect()
    return Math.max(0, desk.top - star.bottom + star.width * 0.12)
  }

  function currentStarTransform() {
    const raw = getComputedStyle(n.lapStar).transform
    if (raw && raw !== 'none') {
      try {
        const m = new DOMMatrix(raw)
        const deg = (Math.atan2(m.b, m.a) * 180) / Math.PI
        return `translate(${m.e.toFixed(2)}px, ${m.f.toFixed(2)}px) rotate(${deg.toFixed(2)}deg)`
      } catch {
        return raw
      }
    }
    const fallbackFall = S.fallenY > 0 ? S.fallenY : fallDistance()
    return `translate(${(31 * k()).toFixed(2)}px, ${fallbackFall.toFixed(2)}px) rotate(74deg)`
  }

  async function dropStar(instant, token) {
    if (S.fallen) return
    S.fallen = true
    showLapStar('dead')
    const fall = fallDistance()
    S.fallenY = fall
    const end = `translate(${31 * k()}px, ${fall}px) rotate(74deg)`
    if (instant || prefersReducedMotion()) {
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
    if (token !== moodToken) return
  }

  async function pickUp() {
    if (!S.fallen) return
    S.fallen = false
    // 先从落地后的实时变换读出起点，再取消旧动画，避免第一帧跳回原位。
    const from = currentStarTransform()
    S.fallenY = 0
    say('捡回来了。', 1400)
    dropScripted(n.lapStar)
    if (prefersReducedMotion()) return
    await anim(n.lapStar, [
      { transform: from },
      { transform: `translate(0, ${-24 * k()}px) rotate(-10deg)`, offset: 0.7 },
      { transform: 'translate(0, 0) rotate(0)' },
    ], { duration: 700, easing: 'cubic-bezier(.22,1,.36,1)' })
  }

  // 干活：一阵一阵地敲，停下来读一会儿屏幕，再接着敲；整个工作期间身体与电脑不呼吸。
  function workLoop(typing) {
    timers.cancelLater(workTimer)
    if (timers.isDestroyed() || S.mood !== 'working' || S.cue || S.sleeping) return
    setIdle(typing ? 'typing' : '')
    workTimer = timers.later(() => workLoop(!typing), typing ? rand(2200, 4600) : rand(800, 1900))
  }

  async function applyMood(mood, first) {
    if (timers.isDestroyed()) return
    if (S.away) {
      S.mood = mood
      root.dataset.mood = mood
      S.pendingMoodSync = true
      return
    }
    if (S.mood === mood && !S.cheering && !S.pendingMoodSync) return
    S.pendingMoodSync = false
    const token = ++moodToken
    const prev = S.mood
    S.mood = mood
    root.dataset.mood = mood
    clearTransient()

    if (prev === 'error' && S.fallen) {
      await pickUp()
      if (timers.isDestroyed() || token !== moodToken) return
    }
    if (S.fallen && mood !== 'error') {
      dropScripted(n.lapStar)
      S.fallen = false
      S.fallenY = 0
    }
    if (mood === 'kept' || mood === 'night') {
      await deliverer.flightsIdle()
      if (timers.isDestroyed() || token !== moodToken) return
    }

    n.headStar.dataset.on = mood === 'kept' ? 'true' : 'false'
    restoreBase()

    if (mood === 'welcome' || mood === 'armed' || mood === 'paused') {
      showLapStar(mood === 'paused' ? 'still' : 'bob')
      await swapPose('desk', first)
      if (timers.isDestroyed() || token !== moodToken) return
      if (mood === 'paused' && prev && !first) say('那我先歇会儿。', 1800)
    } else if (mood === 'working') {
      showLapStar('fast')
      await swapPose('desk', first)
      if (timers.isDestroyed() || token !== moodToken) return
      workLoop(true)
    } else if (mood === 'kept') {
      showLapStar(null)
      await swapPose('stand', first)
      if (timers.isDestroyed() || token !== moodToken) return
      hop(18)
      if (!first) say('都续上啦！', 2000)
    } else if (mood === 'night') {
      showLapStar(null)
      await swapPose('desk', first)
      if (timers.isDestroyed() || token !== moodToken) return
      doze(true)
    } else if (mood === 'error') {
      showLapStar('still')
      await swapPose('desk', first)
      if (timers.isDestroyed() || token !== moodToken) return
      await timers.sleep(first ? 520 : 160)
      if (timers.isDestroyed() || token !== moodToken || S.mood !== 'error') return
      await dropStar(false, token)
    }
    lifecycle.touch()
    S.glanced = false
    S.fidgeted = false
    requestRender()
  }

  // ───────── 送达：星星从电脑飞进名单（多人错峰起飞） ─────────
  const deliverer = createStarDeliverer({
    root,
    timers,
    getOriginEl: () => n.lapStar,
    canFly: () => lifecycle.visible && !S.away && n.lapStar.dataset.state !== 'gone',
    flightFrames: (dx, dy, lift, s) => [
      { transform: 'translate(0, 0) scale(1) rotate(0)' },
      { transform: `translate(${dx * 0.18}px, ${lift}px) scale(1.25) rotate(120deg)`, offset: 0.32, easing: 'ease-in' },
      { transform: `translate(${dx}px, ${dy}px) scale(${s}) rotate(340deg)` },
    ],
    onLaunch: nudge,
    onStarStart: (star) => {
      if (!S.prevStarGaze) S.prevStarGaze = [S.gaze, S.gazeEl]
      setGaze('el', star)
    },
    onStarEnd: (star) => {
      if (deliverer.flying === 0 && S.prevStarGaze) {
        const [prevGaze] = S.prevStarGaze
        S.prevStarGaze = null
        if (S.gaze === 'el' && (!S.gazeEl?.isConnected || S.gazeEl === star)) {
          setGaze(prevGaze === 'el' ? 'laptop' : prevGaze, null)
        }
      }
    },
    onLand,
  })

  // ───────── 站起来竖大拇指：业务状态更新时立即打断，绝不阻塞新任务 ─────────
  async function doCheer(text) {
    if (timers.isDestroyed() || S.away || deliverer.flying > 0) return
    const mood = S.mood
    if (!mood || mood === 'working' || mood === 'error') return
    if (!lifecycle.seen || document.hidden) {
      S.missedCheer = { text, mood, at: performance.now() }
      return
    }
    S.missedCheer = null
    if (prefersReducedMotion()) {
      say(text, 2200)
      return
    }
    clearTransient()
    if (S.sleeping) wake(false)
    const token = ++cheerToken
    S.cheering = true
    const standing = S.pose === 'stand'
    if (!standing) {
      lapStarHiddenWhileTurned(true)
      await swapPose('stand')
      if (timers.isDestroyed() || token !== cheerToken || S.mood !== mood) return
    }
    hop(standing ? 14 : 18)
    setGaze('pointer')
    S.lid = 0
    S.lower = 0.38
    S.pupil = 1.08
    say(text, 2200)
    requestRender()
    cheerTimer = timers.later(async () => {
      cheerTimer = 0
      if (timers.isDestroyed() || token !== cheerToken) return
      S.cheering = false
      if (!standing) await swapPose('desk')
      if (timers.isDestroyed() || token !== cheerToken) return
      lapStarHiddenWhileTurned(false)
      restoreBase()
      if (S.mood === 'night') doze(true)
      lifecycle.touch()
      requestRender()
    }, 2700)
  }

  function replayCheer() {
    const missed = S.missedCheer
    if (!missed) return
    S.missedCheer = null
    if (missed.mood !== S.mood || performance.now() - missed.at > 30000) return
    timers.later(() => {
      if (S.mood !== missed.mood || !lifecycle.seen || document.hidden) return
      void doCheer(missed.text)
    }, 450)
  }

  // ───────── 按钮暗示：紧张 / 期待 ─────────
  function cue(kind, el = null, { quiet = false } = {}) {
    if (timers.isDestroyed() || kind === S.cue) return
    const prev = S.cue
    S.cue = kind
    S.cueEl = el
    if (kind) {
      if (S.away) return
      if (S.sleeping) wake(false)
      lifecycle.touch()
      setGaze(el ? 'el' : 'pointer', el)
      if (kind === 'nervous') {
        setIdle('nervous')
        n.sweat.dataset.on = 'true'
        S.pupil = 0.68
      } else if (kind === 'hopeful') {
        S.pupil = 1.18
        S.lid = Math.min(S.lid, 0.08)
      }
      requestRender()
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
    requestRender()
  }

  // ───────── 戳他 ─────────
  function onPoke(event) {
    const now = performance.now()
    lifecycle.touch(now)
    const fromPointer = hadPointerPress && event.detail > 0
    hadPointerPress = false

    const res = wakePoke.onClick({
      isSleeping: S.sleeping,
      isAway: S.away,
      isCheering: S.cheering,
      isBusy: S.mood === 'working',
      now,
    })

    if (res.action === 'ignore' || res.action === 'wake-suppressed') return
    if (res.action === 'wake') {
      wake(true)
      return
    }

    S.blinkHold = now + 180
    if (!fromPointer && !prefersReducedMotion()) {
      dropScripted(n.squash)
      plush.tap(now)
    }
    requestRender()

    if (res.action === 'cheering') return
    if (res.action === 'busy') {
      say(Math.random() < 0.5 ? '别闹，在忙呢。' : '嘘——', 1400)
      return
    }
    if (S.mood === 'kept' && res.pokes < 5) {
      S.lower = Math.max(S.lower, 0.36)
      timers.later(() => {
        if (S.mood === 'kept' && !S.sleeping && !S.cheering) {
          S.lower = MOOD_BASE.kept.lower
          requestRender()
        }
      }, 900)
    }
    if (res.action === 'restless') {
      void sulk()
      onRestless?.()
      return
    }
    if (res.action === 'leave') {
      void leave()
      return
    }
    const lines = POKE_LINES[S.mood] || POKE_LINES.armed
    const line = lines[Math.min(res.pokes, lines.length) - 1]
    if (line && (S.mood === 'welcome' || res.pokes > 1 || Math.random() < 0.6)) say(line, 1300)
  }

  function onPointerEnter() {
    S.hover = true
    requestRender()
  }

  function onPointerLeave(event) {
    S.hover = false
    releasePress(event, true)
    requestRender()
  }

  function onThemeChange() {
    const dark = isDarkTheme()
    if (dark === S.dark) return
    S.dark = dark
    blink(true)
    requestRender()
  }

  function onReducedChange() {
    lastFrameAt = 0
    requestRender()
  }

  // ───────── 生命周期与共享交互调度 ─────────
  const lifecycle = createCastLifecycle({
    root,
    buttonEl: n.mascot,
    timers,
    wakePoke,
    rub,
    getState: () => ({
      mood: S.mood,
      sleeping: S.sleeping,
      deep: S.deep,
      away: S.away,
      busy: Boolean(S.cue || deliverer.flying > 0 || S.cheering),
      canRub: !S.sleeping && !S.away && !S.cheering && deliverer.flying === 0 && !S.cue && S.mood !== 'working',
    }),
    dozeAfterMs: (mood) => {
      if (!mood || mood === 'working' || mood === 'night') return null
      if (mood === 'paused') return 6000
      if (mood === 'error') return 30000
      return 16000
    },
    onWake: () => wake(true),
    onDoze: ({ deep, guard }) => doze(deep, { guard }),
    onRubEvent: (kind) => {
      if (kind === 'tickle') {
        S.lower = Math.max(S.lower, 0.42)
        say('嘿嘿。', 1100)
        requestRender()
        timers.later(() => {
          if (!S.cheering && !S.sleeping) {
            S.lower = (MOOD_BASE[S.mood] || MOOD_BASE.armed).lower
            requestRender()
          }
        }, 1600)
      } else if (kind === 'praise') {
        void doCheer('舒服！')
      }
    },
    onPointerTrack: (event, onTarget) => {
      S.pointer = [event.clientX, event.clientY]
      if (event.type === 'pointermove') {
        S.hover = event.pointerType === 'mouse' && onTarget
      }
      requestRender()
    },
    onActivity: () => {
      if (!S.cue && !S.sleeping && (S.gaze === 'rest' || (S.gaze === 'el' && S.gazeEl?.dataset?.sparkClock !== undefined))) {
        const base = MOOD_BASE[S.mood] || MOOD_BASE.armed
        if (base.gaze === 'pointer') setGaze('pointer')
      }
      if (S.mood === 'armed' && n.idle.dataset.idle === 'typing' && !S.cue) setIdle('')
      requestRender()
    },
    onIdleTick: (idleMs, mood) => {
      if (mood === 'armed' && idleMs > 3600 && !S.glanced) {
        S.glanced = true
        const clock = document.querySelector('[data-spark-clock]')
        if (clock) {
          setGaze('el', clock)
          timers.later(() => { if (S.gaze === 'el' && S.gazeEl === clock) setGaze('laptop') }, 1500)
          timers.later(() => { if (S.gaze === 'laptop' && S.mood === 'armed' && !S.cue) setGaze('rest') }, 2900)
        }
      }
      if (mood === 'armed' && idleMs > 10500 && !S.fidgeted) {
        S.fidgeted = true
        setGaze('laptop')
        setIdle('typing')
        timers.later(() => {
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
    },
    onViewportChange: ({ visible, seen }) => {
      if (visible) {
        lastFrameAt = 0
        requestRender()
      } else {
        lastFrameAt = 0
      }
      if (seen) replayCheer()
    },
    onVisibilityReturn: ({ gone, visible, seen }) => {
      if (seen) replayCheer()
      const sleepy = S.mood === 'welcome' || S.mood === 'armed' || S.mood === 'paused' || S.mood === 'kept'
      if (gone > 5000 && sleepy && visible && !S.sleeping && !S.away && !S.cue && deliverer.flying === 0 && !S.cheering && !prefersReducedMotion()) {
        doze(false, { guard: 1600 })
      }
      lastFrameAt = 0
      requestRender()
    },
  })

  const themeObserver = new MutationObserver(onThemeChange)
  themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
  darkQuery?.addEventListener?.('change', onThemeChange)
  const unsubReduced = subscribeReducedMotion(onReducedChange)

  const onPointerUp = (event) => releasePress(event, false)
  const onPointerCancel = (event) => releasePress(event, true)
  window.addEventListener('resize', requestRender, { passive: true })
  n.mascot.addEventListener('click', onPoke)
  n.mascot.addEventListener('pointerdown', pressDown)
  n.mascot.addEventListener('pointerup', onPointerUp)
  n.mascot.addEventListener('pointercancel', onPointerCancel)
  n.mascot.addEventListener('pointerenter', onPointerEnter)
  n.mascot.addEventListener('pointerleave', onPointerLeave)

  setPose('desk')
  root.dataset.mirrored = 'false'
  scheduleBlink()
  requestRender()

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
      return applyMood(mood, first)
    },
    cue,
    deliver: deliverer.deliver,
    cheer(scene) {
      const text = CHEER_LINES[scene]
      if (!text) return Promise.resolve()
      return doCheer(text)
    },
    cancelLeave,
    destroy() {
      timers.destroy()
      if (raf) window.cancelAnimationFrame(raf)
      raf = 0
      deliverer.destroy()
      lifecycle.destroy()
      themeObserver.disconnect()
      darkQuery?.removeEventListener?.('change', onThemeChange)
      unsubReduced()
      window.removeEventListener('resize', requestRender)
      n.mascot.removeEventListener('click', onPoke)
      n.mascot.removeEventListener('pointerdown', pressDown)
      n.mascot.removeEventListener('pointerup', onPointerUp)
      n.mascot.removeEventListener('pointercancel', onPointerCancel)
      n.mascot.removeEventListener('pointerenter', onPointerEnter)
      n.mascot.removeEventListener('pointerleave', onPointerLeave)
      for (const node of [n.slide, n.turn, n.swap, n.squash, n.shadow, n.lapStar]) node?.getAnimations().forEach((a) => a.cancel())
      if (n.lean) n.lean.style.transform = ''
      if (n.squash) n.squash.style.transform = ''
      n.lapStar.style.opacity = ''
      delete n.zzz.dataset.on
      delete n.sweat.dataset.on
      delete n.note.dataset.on
    },
  }
}
