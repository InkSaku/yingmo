// 续火花小怪物的动画引擎（D-134）。
// 界面由 ui/SparkMascot.jsx 渲染；这里只按 data-m / data-eye 找节点，驱动眼睛、眼皮、身体和星星。
// 坐标单位：眼睛用素材像素（各姿势的 viewBox），身体位移用画框单位（画框宽 520，按实际宽度缩放）。

export const MASCOT_FRAME_WIDTH = 520

export const MASCOT_POSES = {
  desk: {
    w: 702,
    h: 505,
    headX: 215,
    eyes: [
      { iris: [295, 108, 30.5, 29.5], pupil: [298.4, 113.8, 16, 16.2], travel: [12, 10.5], lid: '#f3e986' },
      { iris: [393, 106, 10.5, 26.5], pupil: [399.9, 113.3, 6, 15.8], travel: [3, 7], lid: '#f1e386', edge: true },
    ],
  },
  stand: {
    w: 409,
    h: 582,
    headX: 211,
    eyes: [
      { iris: [187.5, 44, 19, 19.5], pupil: [184.6, 46, 9.8, 10.6], travel: [7.5, 7.2], lid: '#f2ee94' },
      { iris: [276, 53.5, 16.5, 19.5], pupil: [278.2, 56.3, 8.8, 11.2], travel: [6, 6.6], lid: '#efe79e' },
    ],
  },
}

// 眼皮是两枚比眼睛宽的椭圆，下缘（上眼皮）或上缘（下眼皮）正好是一道弧，闭眼时弧线扫过眼睛。
export function eyeLidShape(eye) {
  const [cx, cy, rx, ry] = eye.iris
  return {
    cx,
    rx: rx * 1.75,
    ry: ry * 1.2,
    top: cy - ry - 3.4,
    bottom: cy + ry + 3.4,
    span: ry * 2 + 6.8,
    shade: ry * 0.16,
    lash: Math.max(1.2, ry * 0.055),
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

const POKE_LINES = {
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

const reduced = () => Boolean(reduceQuery?.matches)
const rand = (min, max) => min + Math.random() * (max - min)

function isDarkTheme() {
  const theme = document.documentElement.dataset.theme
  if (theme === 'dark') return true
  if (theme === 'light') return false
  return Boolean(darkQuery?.matches)
}

function inView(el, whole = false) {
  if (!el?.isConnected) return false
  const r = el.getBoundingClientRect()
  if (r.width <= 0) return false
  if (whole) return r.top >= 0 && r.bottom <= window.innerHeight && r.left >= 0 && r.right <= window.innerWidth
  return r.bottom > 0 && r.top < window.innerHeight && r.right > 0 && r.left < window.innerWidth
}

export function createSparkMascot(root, { onLand } = {}) {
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
        lidTop: part('lid-top'),
        lidShade: part('lid-shade'),
        lidBottom: part('lid-bottom'),
        written: '',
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
    flying: 0,
  }

  let destroyed = false
  let raf = 0
  let chain = Promise.resolve()
  const queue = []
  let draining = null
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

    const lidTarget = S.lid + (S.sulk ? 0.28 : 0) + (S.sleeping ? Math.sin(now / 950) * 0.035 : 0)
    S.lidCur += (lidTarget - S.lidCur) * (snap ? 1 : S.lidEase)
    S.lowerCur += (S.lower - S.lowerCur) * (snap ? 1 : 0.14)
    const lidTop = Math.min(1, Math.max(S.lidCur, blinkAmount))
    const lidBottom = Math.max(0, Math.min(0.5, S.lowerCur))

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
      const sig = `${px.toFixed(2)}|${py.toFixed(2)}|${r.scale.toFixed(3)}|${lidTop.toFixed(3)}|${lidBottom.toFixed(3)}`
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
      const topCy = r.lid.top + lidTop * r.lid.span - r.lid.ry
      r.lidTop.setAttribute('cy', topCy.toFixed(2))
      r.lidShade.setAttribute('cy', (topCy + r.lid.shade).toFixed(2))
      r.lidBottom.setAttribute('cy', (r.lid.bottom - lidBottom * r.lid.span + r.lid.ry).toFixed(2))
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
    S.lid = deep ? 0.86 : 0.7
    S.lidEase = deep ? 0.18 : 0.035
    S.lower = 0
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

    if (mood === 'armed' || mood === 'paused') {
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
      onLand?.(id)
      if (canFly) await sleep(220)
    }
  }
  function deliver(ids) {
    for (const id of ids) if (!queue.includes(id)) queue.push(id)
    if (!draining) {
      draining = drain().finally(() => { draining = null })
    }
    return draining
  }

  // ───────── 站起来竖大拇指：用户亲手做成一件事的时候 ─────────
  async function doCheer(text) {
    if (destroyed || S.away || S.flying || !S.visible || document.hidden) return
    const mood = S.mood
    if (!mood || mood === 'working' || mood === 'error') return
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
      return
    }
    if (S.pokes >= 8) {
      leave()
      return
    }
    const lines = POKE_LINES[S.mood] || POKE_LINES.armed
    const line = lines[Math.min(S.pokes, lines.length) - 1]
    if (line && (S.pokes > 1 || Math.random() < 0.6)) say(line, 1300)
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
      if (S.visible) startLoop()
    }, { rootMargin: '80px' })
    : null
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
    const sleepy = S.mood === 'armed' || S.mood === 'paused' || S.mood === 'kept'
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

  return {
    setMood(mood, { first = false } = {}) {
      chain = chain.then(() => applyMood(mood, first)).catch(() => {})
      return chain
    },
    cue,
    deliver,
    cheer(text) {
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
      queue.length = 0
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
    },
  }
}
