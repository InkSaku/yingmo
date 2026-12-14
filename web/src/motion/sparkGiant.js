import {
  anim as runAnim,
  createCastLifecycle,
  createRubDetector,
  createStarDeliverer,
  createTimerPool,
  createWakePokeController,
  dropScripted,
  prefersReducedMotion,
} from './sparkCastCore.js'

// 灭建国（D-140）：续火花的第二位值班角色。大块头挤在小学生课桌后面，
// 用全部的严肃对付最小的事；笑点是冷面反差，脸上不演情绪。
// 他没有可动的眼睛，靠六张姿势照轮换着演。接口与奶蛙（motion/sparkMascot.js）相同：
// setMood、cue、deliver、cheer(scene)、cancelLeave、destroy。

// left / width：姿势照在画框里的横向位置与宽度（画框宽的百分比），底边都贴桌线；
// 各姿势按课桌中心对齐。head：头的左上角（画框的百分比），台词从这里往左上方长。
export const GIANT_POSES = {
  phone: { left: 4.81, width: 98.83, head: [52.5, 14.65] },
  write: { left: 4.2, width: 100.38, head: [52.0, 11.22] },
  thumb: { left: -1.14, width: 107.8, head: [44.25, 5.19] },
  sleep: { left: 4.11, width: 92.8, head: [51.5, 34.67] },
  slam: { left: 4.6, width: 98.52, head: [42.8, 15.06] },
  presbyopia: { left: -3.61, width: 109.53, head: [53.8, 12.6] },
}

// 刷手机（待发）、写作业（发送中）、竖拇指（都续上了）、趴桌睡（深夜、暂停）、砸桌（出错）。
export const giantPoseFor = (mood) => MOOD_POSE[mood] || 'phone'
const MOOD_POSE = {
  welcome: 'phone',
  armed: 'phone',
  working: 'write',
  kept: 'thumb',
  night: 'sleep',
  error: 'slam',
  paused: 'sleep',
}

// 台词由维护者定稿（D-140）。数组按次数往下走；RANDOM 里的随机取一句。
const LINES = {
  bind: '嗯，是你。',
  poke: ['干嘛。', '你是扎啤吧？', '别戳，在等点呢。', '再戳我告老师了。'],
  keptPoke: ['都续上了，满意了？', '扎啤吧，还点呢。', '手挺闲啊，扎啤。', '再点告尼克主任了。'],
  error: ['这下可惨了……', '网断了，尼克主任拔的？', '先重连吧扎啤。'],
  rub: ['嗯？别摸光头。', '行吧，算你懂事。'],
  poke8: '不跟你们玩了，告老师去！',
  keptPoke5: '真是个扎啤！',
  keptPoke8: '行，最扎啤的一集，走了！',
  phew: '吓我一跳，差点打响指。',
  pickup: '捡回来了，这下不惨了。',
  pause: '先歇会儿，我爸喊吃饭。',
  nightWake: '……都续上了，灭建国也得睡。',
  pausePoke: '扫后院呢，别催。',
  kept: '全续上了，最扎啤的一集！',
  check: '检查通过！这下不惨了。',
  sync: '名单理好了，都是扎啤。',
  auto: '交给我，包续上的。',
}
const RANDOM = {
  poke5: ['你们这是八零！', '你个扎啤！'],
  busy: ['别闹，整上加攻速的了。', '嘘，正续着呢。'],
  wake: ['坏了，被发现了！', '我没睡！在写作业！'],
}
// 连戳一到四下按次数往下说，第五下砸桌、第八下气跑，各个心情都一样。
// 深夜就是今天都续上了、他趴着睡：第一下说梦话，接着戳照已续上的台词往下数。
// 暂停时只有一句专属台词，后面借平时的，第四下照样预告要告状。
const POKE_LINES = {
  welcome: [LINES.poke[0], LINES.poke[1], '别戳，在值班呢。', LINES.poke[3]],
  armed: LINES.poke,
  kept: LINES.keptPoke,
  night: [LINES.nightWake, ...LINES.keptPoke.slice(1)],
  error: LINES.error,
  paused: [LINES.pausePoke, LINES.poke[1], LINES.keptPoke[2], LINES.poke[3]],
}
const CHEER_SCENES = new Set(['bind', 'check', 'sync', 'auto'])

const HEAVY = 'cubic-bezier(.5, 0, .2, 1)'
const SETTLE = 'cubic-bezier(.22, 1, .36, 1)'
// 被戳时沉下去的位置：块头大，沉重而克制，松手不弹跳。
const SUNK = 'translateY(.85%) scale(1.006, .988)'
// 角色不在屏幕上时错过的竖拇指，回来后多久之内还补演。
const CHEER_REPLAY_MS = 30000

const pickOne = (list) => list[Math.floor(Math.random() * list.length)]

export function createSparkGiant(root, { onLand, onLeave, onLeaveRequest, onRestless, enter = false } = {}) {
  const pick = (name) => root.querySelector(`[data-g="${name}"]`)
  const n = {
    box: pick('box'),
    jolt: pick('jolt'),
    star: pick('star'),
    zzz: pick('zzz'),
    note: pick('note'),
    desk: pick('desk-edge'),
  }
  const poses = [...root.querySelectorAll('[data-g-pose]')]

  const timers = createTimerPool()
  const rub = createRubDetector()
  const wakePoke = createWakePokeController()

  const S = {
    mood: null,
    pose: null,
    cue: null,
    dozing: false,
    away: false,
    cheering: false,
    tantrumLine: '',
    missedCheer: null,
  }

  let moodToken = 0
  let leaveToken = 0
  let holdTimer = 0
  let noteTimer = 0
  let lineTimer = 0
  let pressing = null
  let activePointerId = null
  let pressStartAt = 0
  let hadPointerPress = false

  const anim = (node, frames, opts) => runAnim(node, frames, opts, timers.isDestroyed)

  // ───────── 台词：挂在头的左上方往左长，在逗号、感叹号、问号后面换行 ─────────
  function placeNote(pose) {
    const [x, y] = GIANT_POSES[pose].head
    n.note.style.insetInlineEnd = `${101 - x}%`
    n.note.style.insetBlockEnd = `${98 - y}%`
    n.note.style.maxInlineSize = `${x - 3}%`
  }

  // 稍后才说的话（换心情、移开「立即发送」）排在这里；先说了别的就作废。
  function sayLater(text, ms) {
    timers.cancelLater(lineTimer)
    lineTimer = timers.later(() => {
      lineTimer = 0
      if (!S.away) say(text)
    }, ms)
  }

  function hideNote() {
    timers.cancelLater(lineTimer)
    lineTimer = 0
    timers.cancelLater(noteTimer)
    noteTimer = 0
    delete n.note.dataset.on
  }

  function say(text, ms) {
    if (!text || !n.note) return
    timers.cancelLater(lineTimer)
    lineTimer = 0
    const parts = text.match(/[^，！？]+[，！？]?/g) || [text]
    n.note.replaceChildren(...parts.map((part) => {
      const span = document.createElement('span')
      span.textContent = part
      return span
    }))
    n.note.dataset.on = 'true'
    timers.cancelLater(noteTimer)
    noteTimer = timers.later(() => { delete n.note.dataset.on }, ms || Math.min(3400, 1300 + text.length * 150))
  }

  // ───────── 姿势 ─────────
  function setPose(pose) {
    if (S.pose === pose) return
    S.pose = pose
    n.box.dataset.pose = pose
    for (const el of poses) el.toggleAttribute('data-on', el.dataset.gPose === pose)
    placeNote(pose)
  }

  const moodAsleep = () => S.mood === 'night' || S.mood === 'paused'
  function setZzz(on) {
    if (on) n.zzz.dataset.on = 'true'
    else delete n.zzz.dataset.on
  }

  // 回到这个心情该有的样子；悬停「立即发送」时仍举着手机眯眼看。
  function restPose() {
    const nervous = S.cue === 'nervous' && (S.mood === 'armed' || S.mood === 'kept')
    const curious = S.cue === 'hopeful' && S.mood === 'welcome'
    setPose(nervous || curious ? 'presbyopia' : MOOD_POSE[S.mood] || 'phone')
    setZzz(moodAsleep())
  }

  // ───────── 沉重物理反馈：按下略沉，松手克制回位，极短点击补一次轻微下沉，砸桌才释放力量 ─────────
  const joltNow = () => {
    const value = getComputedStyle(n.jolt).transform
    return !value || value === 'none' ? 'none' : value
  }

  function thud() {
    if (prefersReducedMotion()) return
    const from = joltNow()
    dropScripted(n.jolt)
    anim(n.jolt, [
      { transform: from, easing: 'ease-out' },
      { transform: SUNK, offset: 0.24, easing: SETTLE },
      { transform: 'none' },
    ], { duration: 360 })
  }

  function pressDown(event) {
    if (!event.isPrimary || event.button > 0) return
    if (S.away || S.dozing) return
    hadPointerPress = true
    activePointerId = event.pointerId
    pressStartAt = performance.now()
    if (prefersReducedMotion()) return
    const from = joltNow()
    dropScripted(n.jolt)
    pressing = n.jolt.animate(
      [{ transform: from }, { transform: SUNK }],
      { duration: 75, easing: 'ease-out', fill: 'forwards' },
    )
  }

  function releasePress(event, cancelled = false) {
    if (activePointerId !== null && event?.pointerId !== undefined && event.pointerId !== activePointerId) return
    activePointerId = null
    if (cancelled) hadPointerPress = false
    if (!pressing) return
    const heldMs = performance.now() - pressStartAt
    const from = joltNow()
    pressing.cancel()
    pressing = null
    // 同帧按下抬起的极短点击补一次轻微下沉，避免只有台词、毫无反馈。
    if (!cancelled && heldMs < 65) {
      thud()
      return
    }
    anim(n.jolt, [{ transform: from }, { transform: 'none' }], { duration: 300, easing: SETTLE })
  }

  // 换上竖拇指时落定一下。
  function settle() {
    anim(n.jolt, [
      { transform: 'none' },
      { transform: 'translateY(.8%) scale(1.004, .99)', offset: 0.4 },
      { transform: 'none' },
    ], { duration: 640, easing: SETTLE })
  }

  // 一拳：人往下一顿，桌线跟着震。
  function slam() {
    if (prefersReducedMotion()) return
    anim(n.jolt, [
      { transform: 'translateY(0)' },
      { transform: 'translateY(-1.2%)', offset: 0.14 },
      { transform: 'translateY(.9%) scale(1.01, .985)', offset: 0.26 },
      { transform: 'translateY(-.3%)', offset: 0.46 },
      { transform: 'none' },
    ], { duration: 420, easing: HEAVY })
    anim(n.desk, [
      { transform: 'translateY(0)' },
      { transform: 'translateY(2px)', offset: 0.18 },
      { transform: 'translateY(-1px)', offset: 0.36 },
      { transform: 'translateY(1px)', offset: 0.6 },
      { transform: 'translateY(0)' },
    ], { duration: 420, easing: HEAVY })
  }

  // ───────── 打盹：闲久了、或切走标签页再回来，趴在桌上睡着 ─────────
  function doze({ guard = 0 } = {}) {
    S.dozing = true
    lifecycle.setWakeGuard(guard)
    setPose('sleep')
    setZzz(true)
  }

  function wake() {
    if (!S.dozing) return
    S.dozing = false
    lifecycle.setWakeGuard(0)
    lifecycle.touch()
    restPose()
    anim(n.jolt, [
      { transform: 'none' },
      { transform: 'translateY(-1.2%)', offset: 0.35 },
      { transform: 'none' },
    ], { duration: 420, easing: SETTLE })
    say(pickOne(RANDOM.wake))
  }

  // ───────── 心情与即时打断 ─────────
  function clearTransient() {
    timers.cancelLater(holdTimer)
    holdTimer = 0
    lifecycle.setWakeGuard(0)
    S.cheering = false
    hideNote()
    S.dozing = false
    S.cue = null
    if (pressing) {
      pressing.cancel()
      pressing = null
    }
    dropScripted(n.jolt)
    rub.reset()
  }

  async function applyMood(mood, first) {
    if (timers.isDestroyed()) return
    if (S.away) {
      S.mood = mood
      n.box.dataset.mood = mood
      return
    }
    if (S.mood === mood && !S.cheering && !holdTimer) return
    const token = ++moodToken
    const prev = S.mood
    S.mood = mood
    n.box.dataset.mood = mood
    clearTransient()
    if (mood === 'kept' || mood === 'night') {
      await deliverer.flightsIdle()
      if (timers.isDestroyed() || token !== moodToken) return
    }
    if (!S.away) restPose()
    lifecycle.touch()
    if (first || !prev || S.away) {
      if (mood === 'error') {
        await timers.sleep(520)
        if (!timers.isDestroyed() && token === moodToken && S.mood === 'error') slam()
      }
      return
    }
    if (mood === 'kept') settle()
    const line = prev === 'error' ? LINES.pickup
      : mood === 'paused' ? LINES.pause
        : mood === 'kept' ? LINES.kept
          : ''
    if (line) sayLater(line, 360)
    if (mood === 'error') {
      await timers.sleep(380)
      if (!timers.isDestroyed() && token === moodToken && S.mood === 'error') slam()
    }
  }

  // ───────── 送达：星星从手机上方飞进名单（多人错峰起飞） ─────────
  const deliverer = createStarDeliverer({
    root,
    timers,
    getOriginEl: () => n.star,
    canFly: () => lifecycle.visible && !S.away,
    flightFrames: (dx, dy, lift, s) => [
      { transform: 'translate(0, 0) scale(1) rotate(0)', opacity: 0 },
      { transform: `translate(${dx * 0.06}px, ${lift * 0.3}px) scale(1.1) rotate(40deg)`, opacity: 1, offset: 0.12 },
      { transform: `translate(${dx * 0.18}px, ${lift}px) scale(1.25) rotate(120deg)`, offset: 0.32, easing: 'ease-in' },
      { transform: `translate(${dx}px, ${dy}px) scale(${s}) rotate(340deg)`, opacity: 1 },
    ],
    onLaunch: thud,
    onLand,
  })

  // ───────── 竖拇指：用户亲手做成一件事的时候 ─────────
  function doCheer(line) {
    if (timers.isDestroyed() || S.away || deliverer.flying > 0) return
    const mood = S.mood
    if (!mood || mood === 'working' || mood === 'error') return
    if (!lifecycle.seen || document.hidden) {
      S.missedCheer = { line, mood, at: performance.now() }
      return
    }
    S.missedCheer = null
    if (prefersReducedMotion()) {
      say(line, 2600)
      return
    }
    clearTransient()
    S.cheering = true
    setZzz(false)
    setPose('thumb')
    settle()
    say(line, 2800)
    holdTimer = timers.later(() => {
      holdTimer = 0
      S.cheering = false
      if (S.away) return
      restPose()
      lifecycle.touch()
    }, 2900)
  }

  function replayCheer() {
    const missed = S.missedCheer
    if (!missed) return
    S.missedCheer = null
    if (missed.mood !== S.mood || performance.now() - missed.at > CHEER_REPLAY_MS) return
    timers.later(() => {
      if (S.mood === missed.mood && lifecycle.seen && !document.hidden) doCheer(missed.line)
    }, 450)
  }

  // ───────── 按钮暗示：悬停「立即发送」时眯眼把手机举远了看 ─────────
  function cue(kind, ...rest) {
    const quiet = Boolean(rest[1]?.quiet)
    if (timers.isDestroyed() || kind === S.cue) return
    const prev = S.cue
    S.cue = kind
    if (kind) {
      if (S.away || S.cheering) return
      if (S.dozing) {
        S.dozing = false
        lifecycle.setWakeGuard(0)
      }
      lifecycle.touch()
      if (!holdTimer) restPose()
      return
    }
    if (S.pose !== 'presbyopia') return
    restPose()
    if (prev === 'nervous' && !quiet) sayLater(LINES.phew, 150)
  }

  // ───────── 戳他与可取消退场 ─────────
  function holdSlam() {
    timers.cancelLater(holdTimer)
    holdTimer = timers.later(() => {
      holdTimer = 0
      if (!S.away && !S.cheering) restPose()
    }, 2700)
  }

  function tantrum(kept) {
    setZzz(false)
    setPose('slam')
    slam()
    S.tantrumLine = kept ? LINES.keptPoke5 : pickOne(RANDOM.poke5)
    say(S.tantrumLine, 2600)
    holdSlam()
    onRestless?.()
  }

  // 砸完桌接着戳：还在气头上，同一句话再撂一遍，姿势不回去。
  function fume() {
    setZzz(false)
    setPose('slam')
    say(S.tantrumLine || pickOne(RANDOM.poke5), 2600)
    holdSlam()
  }

  async function leave(kept) {
    timers.cancelLater(holdTimer)
    holdTimer = 0
    S.cheering = false
    S.away = true
    const token = ++leaveToken
    const handoff = onLeaveRequest?.()
    say(kept ? LINES.keptPoke8 : LINES.poke8, 2600)

    await (handoff ? Promise.all([timers.wait(2300), handoff.ready]) : timers.wait(2300))
    if (timers.isDestroyed() || token !== leaveToken || handoff?.isCancelled()) return

    if (!prefersReducedMotion()) {
      await anim(n.box, [
        { opacity: 1, transform: 'none' },
        { opacity: 0, transform: 'translateX(14%)' },
      ], { duration: 700, easing: 'ease-in', fill: 'forwards' })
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
    await timers.wait(6000)
    if (timers.isDestroyed() || token !== leaveToken) return
    dropScripted(n.box)
    S.away = false
    restPose()
    await arrive()
  }

  function cancelLeave() {
    if (!S.away) return
    leaveToken += 1
    S.away = false
    wakePoke.reset()
    timers.cancelLater(holdTimer)
    holdTimer = 0
    hideNote()

    const currentStyle = getComputedStyle(n.box)
    const fromTransform = currentStyle.transform && currentStyle.transform !== 'none' ? currentStyle.transform : 'none'
    const fromOpacity = Number.parseFloat(currentStyle.opacity)
    const needsReturn = fromTransform !== 'none' || (Number.isFinite(fromOpacity) && fromOpacity < 0.99)

    dropScripted(n.box)
    restPose()
    lifecycle.touch()

    if (needsReturn && !prefersReducedMotion()) {
      anim(n.box, [
        { opacity: Number.isFinite(fromOpacity) ? fromOpacity : 1, transform: fromTransform },
        { opacity: 1, transform: 'none' },
      ], { duration: 360, easing: SETTLE })
    }
  }

  function onPoke(event) {
    const now = performance.now()
    lifecycle.touch(now)
    const fromPointer = hadPointerPress && event.detail > 0
    hadPointerPress = false

    const res = wakePoke.onClick({
      isSleeping: S.dozing,
      isAway: S.away,
      isCheering: S.cheering,
      isBusy: S.mood === 'working',
      now,
    })

    if (res.action === 'ignore' || res.action === 'wake-suppressed') return
    if (res.action === 'wake') {
      wake()
      return
    }

    // 鼠标和触屏在按下/抬起时已处理下沉；键盘或程序触发的点击在这里补一次沉重下沉。
    if (!fromPointer) thud()
    if (res.action === 'cheering') return
    if (res.action === 'busy') {
      say(pickOne(RANDOM.busy))
      return
    }

    const kept = S.mood === 'kept' || S.mood === 'night'
    if (res.action === 'restless') {
      tantrum(kept)
      return
    }
    if (res.action === 'leave') {
      void leave(kept)
      return
    }
    if (res.pokes > 5) {
      fume()
      return
    }
    const lines = POKE_LINES[S.mood] || POKE_LINES.armed
    say(lines[Math.min(res.pokes, lines.length) - 1])
  }

  // ───────── 生命周期与共享交互调度 ─────────
  const lifecycle = createCastLifecycle({
    root,
    buttonEl: n.box,
    timers,
    wakePoke,
    rub,
    getState: () => ({
      mood: S.mood,
      sleeping: S.dozing,
      deep: false,
      away: S.away,
      busy: Boolean(S.cue || deliverer.flying > 0 || S.cheering || holdTimer),
      canRub: !S.dozing && !moodAsleep() && !S.away && !S.cheering && deliverer.flying === 0 && !S.cue && S.mood !== 'working',
    }),
    dozeAfterMs: (mood) => {
      if (!mood || mood === 'working' || mood === 'night' || mood === 'paused') return null
      return mood === 'error' ? 30000 : 16000
    },
    onWake: wake,
    onDoze: ({ guard }) => doze({ guard }),
    onRubEvent: (kind) => {
      if (kind === 'tickle') say(LINES.rub[0], 1600)
      else if (kind === 'praise') doCheer(LINES.rub[1])
    },
    onViewportChange: ({ seen }) => {
      if (seen) replayCheer()
    },
    onVisibilityReturn: ({ gone, visible, seen }) => {
      if (seen) replayCheer()
      const sleepy = S.mood === 'welcome' || S.mood === 'armed' || S.mood === 'kept'
      if (gone > 5000 && sleepy && visible && !S.dozing && !S.away && !S.cue && deliverer.flying === 0 && !S.cheering && !holdTimer && !prefersReducedMotion()) {
        doze({ guard: 1600 })
      }
    },
  })

  // 换班上来：从桌后慢慢坐稳。
  function arrive() {
    return anim(n.box, [
      { opacity: 0, transform: 'translateY(3%)' },
      { opacity: 1, transform: 'none' },
    ], { duration: 640, easing: SETTLE })
  }

  const onPointerUp = (event) => releasePress(event, false)
  const onPointerCancel = (event) => releasePress(event, true)
  const onPointerLeave = (event) => releasePress(event, true)
  n.box.addEventListener('click', onPoke)
  n.box.addEventListener('pointerdown', pressDown)
  n.box.addEventListener('pointerup', onPointerUp)
  n.box.addEventListener('pointercancel', onPointerCancel)
  n.box.addEventListener('pointerleave', onPointerLeave)

  if (enter) arrive()

  return {
    setMood(mood, { first = false } = {}) {
      return applyMood(mood, first)
    },
    cue,
    deliver: deliverer.deliver,
    cheer(scene) {
      if (!CHEER_SCENES.has(scene)) return Promise.resolve()
      doCheer(LINES[scene])
      return Promise.resolve()
    },
    cancelLeave,
    destroy() {
      timers.destroy()
      deliverer.destroy()
      lifecycle.destroy()
      if (pressing) {
        pressing.cancel()
        pressing = null
      }
      n.box.removeEventListener('click', onPoke)
      n.box.removeEventListener('pointerdown', pressDown)
      n.box.removeEventListener('pointerup', onPointerUp)
      n.box.removeEventListener('pointercancel', onPointerCancel)
      n.box.removeEventListener('pointerleave', onPointerLeave)
      for (const node of [n.box, n.jolt, n.desk]) node?.getAnimations().forEach((a) => a.cancel())
      delete n.zzz.dataset.on
      delete n.note.dataset.on
    },
  }
}
