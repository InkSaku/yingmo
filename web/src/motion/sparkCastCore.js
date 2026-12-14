// 续火花值班角色（奶蛙 D-134 / 灭建国 D-140）共用的交互逻辑、物理弹簧与状态调度。
// 两位各自保留自己的动作、表情、台词和按压力度；这里只统一会被重复实现且容易分叉的底层机制：
// 定时器管理、减少动态、抚摸行程识别、唤醒与连戳判定、批量飞星错峰队列、打盹/切页生命周期。

const reduceQuery = typeof window !== 'undefined' && window.matchMedia
  ? window.matchMedia('(prefers-reduced-motion: reduce)')
  : null

export function prefersReducedMotion() {
  return Boolean(reduceQuery?.matches)
}

export function subscribeReducedMotion(listener) {
  if (!reduceQuery?.addEventListener) return () => {}
  reduceQuery.addEventListener('change', listener)
  return () => reduceQuery.removeEventListener('change', listener)
}

// 帧间隔无关的指数缓动：60Hz 下等于 alpha60，120Hz/144Hz 下保持一致的跟随速度。
export function smoothStep(alpha60, dtMs) {
  const dt = Math.max(0, Math.min(50, dtMs))
  if (alpha60 >= 1 || dt <= 0) return alpha60 >= 1 ? 1 : 0
  return 1 - (1 - alpha60) ** (dt / 16.6667)
}

export function inView(el, whole = false) {
  if (!el?.isConnected) return false
  const r = el.getBoundingClientRect()
  if (r.width <= 0) return false
  if (whole) return r.top >= 0 && r.bottom <= window.innerHeight && r.left >= 0 && r.right <= window.innerWidth
  return r.bottom > 0 && r.top < window.innerHeight && r.right > 0 && r.left < window.innerWidth
}

export function createTimerPool() {
  const timers = new Set()
  let destroyed = false

  function later(fn, ms) {
    if (destroyed) return 0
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

  // wait 是真实阅读停顿（台词需要看得清）；sleep 是动画节拍，减少动态下几乎不等。
  const wait = (ms) => new Promise((resolve) => {
    if (destroyed) {
      resolve()
      return
    }
    later(resolve, ms)
  })
  const sleep = (ms) => wait(prefersReducedMotion() ? Math.min(ms, 40) : ms)

  function destroy() {
    destroyed = true
    for (const id of timers) window.clearTimeout(id)
    timers.clear()
  }

  return {
    later,
    cancelLater,
    wait,
    sleep,
    destroy,
    isDestroyed: () => destroyed,
  }
}

export function anim(node, frames, opts, isDestroyed = () => false) {
  if (!node || isDestroyed()) return Promise.resolve()
  const a = node.animate(frames, { ...opts, duration: prefersReducedMotion() ? 1 : opts.duration })
  return a.finished.catch(() => {})
}

// 只取消脚本动画，保留 CSS 动画（例如星星漂浮）。
export function dropScripted(node) {
  node?.getAnimations().forEach((a) => {
    if (typeof CSSAnimation === 'undefined' || !(a instanceof CSSAnimation)) a.cancel()
  })
}

// ───────── 抚摸识别：按转折点累计行程，过滤细小抖动，照顾慢摸与高刷鼠标 ─────────
export function createRubDetector({
  minStrokePx = 18,
  resetMs = 650,
  tickleTurns = 3,
  praiseTurns = 7,
  cooldownMs = 15000,
} = {}) {
  let active = false
  let anchorX = 0
  let extremeX = 0
  let dir = 0
  let turns = 0
  let lastAt = 0
  let praisedAt = -Infinity

  function reset() {
    active = false
    dir = 0
    turns = 0
  }

  function move(x, now) {
    if (!active || now - lastAt > resetMs) {
      active = true
      anchorX = x
      extremeX = x
      dir = 0
      turns = 0
      lastAt = now
      return null
    }
    lastAt = now

    if (dir === 0) {
      const travel = x - anchorX
      if (Math.abs(travel) >= minStrokePx) {
        dir = Math.sign(travel)
        extremeX = x
      }
      return null
    }

    if ((x - extremeX) * dir > 0) {
      extremeX = x
      return null
    }

    const back = (extremeX - x) * dir
    if (back < minStrokePx) return null

    dir = -dir
    extremeX = x
    turns += 1

    if (turns === tickleTurns) return 'tickle'
    if (turns >= praiseTurns && now - praisedAt > cooldownMs) {
      praisedAt = now
      reset()
      return 'praise'
    }
    return null
  }

  return {
    move,
    reset,
    get turns() { return turns },
  }
}

// ───────── 统一唤醒与连戳判定：只忽略唤醒当次按下对应的点击，下次按压立即计数 ─────────
export function createWakePokeController({
  streakWindowMs = 3500,
  restlessAt = 5,
  leaveAt = 8,
} = {}) {
  let pokes = 0
  let lastPoke = 0
  let suppressClick = false

  function onPointerDown({ isSleeping, isDeep, onTarget }) {
    suppressClick = false
    if (isSleeping && !isDeep) {
      if (onTarget) suppressClick = true
      return { action: 'wake', bypassGuard: Boolean(onTarget) }
    }
    return { action: 'none', bypassGuard: false }
  }

  function onKeyDown({ key, repeat, isSleeping, isDeep, onTarget }) {
    if (repeat) return { action: 'none', bypassGuard: false }
    const isActivate = key === 'Enter' || key === ' '
    if (isSleeping && !isDeep) {
      if (onTarget && isActivate) {
        suppressClick = true
        return { action: 'wake', bypassGuard: true }
      }
      suppressClick = false
      return { action: 'wake', bypassGuard: false }
    }
    suppressClick = false
    return { action: 'none', bypassGuard: false }
  }

  function onOtherActivity({ isSleeping, isDeep }) {
    if (isSleeping && !isDeep) return { action: 'wake', bypassGuard: false }
    return { action: 'none', bypassGuard: false }
  }

  function onBlur() {
    suppressClick = false
  }

  function onClick({ isSleeping, isAway, isCheering, isBusy, now }) {
    if (isAway) {
      suppressClick = false
      return { action: 'ignore', pokes }
    }
    if (suppressClick) {
      suppressClick = false
      return { action: 'wake-suppressed', pokes }
    }
    if (isSleeping) {
      return { action: 'wake', pokes }
    }
    if (isCheering) {
      return { action: 'cheering', pokes }
    }
    if (isBusy) {
      return { action: 'busy', pokes }
    }
    pokes = now - lastPoke > streakWindowMs ? 1 : pokes + 1
    lastPoke = now
    if (pokes === restlessAt) return { action: 'restless', pokes }
    if (pokes >= leaveAt) {
      pokes = 0
      return { action: 'leave', pokes: leaveAt }
    }
    return { action: 'poke', pokes }
  }

  function reset() {
    pokes = 0
    lastPoke = 0
    suppressClick = false
  }

  return {
    onPointerDown,
    onKeyDown,
    onOtherActivity,
    onBlur,
    onClick,
    reset,
    get pokes() { return pokes },
  }
}

// ───────── 奶蛙毛绒按压弹簧：按下即压扁、按住保持、连戳叠加形变、松手柔和回弹 ─────────
export function createPlushSpring({
  holdTarget = 0.94,
  maxSquish = 1.65,
  pressStiffness = 290,
  pressDamping = 22,
  releaseStiffness = 235,
  releaseDamping = 11.2,
} = {}) {
  let q = 0
  let v = 0
  let pressed = false
  let target = 0
  let combo = 0
  let lastPressAt = -Infinity
  let pressStartAt = 0
  let tapHoldUntil = 0

  function pressDown(now) {
    pressed = true
    pressStartAt = now
    tapHoldUntil = 0
    if (now - lastPressAt < 450 || q > 0.12) {
      combo = Math.min(4, combo + 1)
    } else {
      combo = 0
    }
    lastPressAt = now
    // 连续戳时继承当前形变与速度，并在现有压缩基础上再压深一点。
    const baseDepth = holdTarget + combo * 0.14
    target = Math.min(maxSquish, Math.max(baseDepth, q + 0.3))
    v += 2.6
  }

  function pressUp(now, { cancelled = false } = {}) {
    if (!pressed) return
    pressed = false
    // 极短点击（如同帧按下抬起）保留短暂压缩惯性再回弹，避免手感发空。
    if (!cancelled && now - pressStartAt < 55 && q < 0.56) {
      tapHoldUntil = now + 45
      v = Math.max(v, 5.0)
      return
    }
    target = 0
  }

  function tap(now) {
    pressDown(now)
    pressed = false
    tapHoldUntil = now + 70
  }

  function impulse(deltaV) {
    if (pressed) return
    v += deltaV
  }

  function step(dtMs, now) {
    if (!pressed && tapHoldUntil && now >= tapHoldUntil) {
      tapHoldUntil = 0
      target = 0
    }
    const clampedSec = Math.min(0.032, Math.max(0.001, dtMs / 1000))
    const steps = Math.max(1, Math.ceil(clampedSec / 0.008))
    const h = clampedSec / steps
    const holding = pressed || Boolean(tapHoldUntil)
    const k = holding ? pressStiffness : releaseStiffness
    const c = holding ? pressDamping : releaseDamping

    for (let i = 0; i < steps; i += 1) {
      const a = k * (target - q) - c * v
      v += a * h
      q += v * h
      if (q > maxSquish + 0.12) {
        q = maxSquish + 0.12
        if (v > 0) v *= 0.25
      } else if (q < -0.5) {
        q = -0.5
        if (v < 0) v *= 0.25
      }
    }

    const active = holding || Math.abs(q) > 0.002 || Math.abs(v) > 0.012
    if (!active) {
      q = 0
      v = 0
    }
    const sx = 1 + 0.092 * q
    const sy = 1 - 0.12 * q
    return {
      active,
      q,
      v,
      sx,
      sy,
      transform: active ? `scale(${sx.toFixed(4)}, ${sy.toFixed(4)})` : '',
    }
  }

  function reset() {
    q = 0
    v = 0
    pressed = false
    target = 0
    combo = 0
    tapHoldUntil = 0
  }

  return {
    pressDown,
    pressUp,
    tap,
    impulse,
    step,
    reset,
    isActive: () => pressed || Boolean(tapHoldUntil) || Math.abs(q) > 0.002 || Math.abs(v) > 0.012,
    isPressed: () => pressed,
    get q() { return q },
    get v() { return v },
  }
}

// ───────── 批量飞星错峰排程：单人保留 1 秒慢落，多人错峰起飞并限制整批总时长 ─────────
export function planStarBatch(ids, {
  singleDurationMs = 960,
  batchDurationMs = 820,
  maxSpreadMs = 1150,
  maxStaggerMs = 180,
  maxSprites = 10,
} = {}) {
  const list = [...ids]
  if (list.length === 0) return []
  if (list.length === 1) {
    return [{ ids: list, delayMs: 0, durationMs: singleDurationMs }]
  }

  const spriteCount = Math.min(list.length, maxSprites)
  const groups = Array.from({ length: spriteCount }, () => [])
  list.forEach((id, index) => {
    groups[Math.floor((index * spriteCount) / list.length)].push(id)
  })

  const stagger = spriteCount <= 1
    ? 0
    : Math.min(maxStaggerMs, Math.round(maxSpreadMs / (spriteCount - 1)))

  return groups.map((groupIds, index) => ({
    ids: groupIds,
    delayMs: index * stagger,
    durationMs: batchDurationMs,
  }))
}

export function createStarDeliverer({
  root,
  timers,
  getOriginEl,
  canFly,
  flightFrames,
  onLaunch,
  onStarStart,
  onStarEnd,
  onLand,
  onFlyingChange,
}) {
  const pendingIds = new Set()
  const flights = new Set()
  let activeWaves = 0
  let activeFlights = 0
  let idleResolvers = []

  function notifyFlying() {
    onFlyingChange?.(activeFlights)
  }

  function resolveIdleIfDone() {
    if (activeWaves > 0 || activeFlights > 0 || pendingIds.size > 0) return
    const list = idleResolvers
    idleResolvers = []
    list.forEach((resolve) => resolve())
  }

  function findTarget(id) {
    const slot = document.querySelector(`[data-spark-slot="${CSS.escape(String(id))}"]`)
    const tally = root.ownerDocument.querySelector('[data-spark-tally]')
    return inView(slot, true) ? slot : inView(tally, true) ? tally : null
  }

  function finishIds(ids) {
    for (const id of ids) {
      if (!pendingIds.has(id)) continue
      pendingIds.delete(id)
      onLand?.(id)
    }
  }

  async function launchSprite(groupIds, durationMs) {
    if (timers.isDestroyed()) return
    const origin = getOriginEl()
    const target = findTarget(groupIds[0])
    if (!target || !canFly() || prefersReducedMotion() || !inView(origin)) {
      finishIds(groupIds)
      return
    }

    const a = origin.getBoundingClientRect()
    const b = target.getBoundingClientRect()
    const star = document.createElement('img')
    star.src = origin.currentSrc || origin.src
    star.alt = ''
    star.className = 'sp-m-flying'
    star.setAttribute('aria-hidden', 'true')
    star.style.left = `${a.left + window.scrollX}px`
    star.style.top = `${a.top + window.scrollY}px`
    star.style.inlineSize = `${a.width}px`
    document.body.append(star)
    flights.add(star)

    activeFlights += 1
    notifyFlying()
    onLaunch?.()
    onStarStart?.(star)

    const dx = b.left + b.width / 2 - (a.left + a.width / 2)
    const dy = b.top + b.height / 2 - (a.top + a.height / 2)
    const scale = Math.max(0.2, b.width / Math.max(1, a.width))
    const lift = Math.min(-90, dy * 0.25 - 120)
    await anim(star, flightFrames(dx, dy, lift, scale), {
      duration: durationMs,
      easing: 'cubic-bezier(.3,.1,.3,1)',
    }, timers.isDestroyed)

    star.remove()
    flights.delete(star)
    activeFlights = Math.max(0, activeFlights - 1)
    notifyFlying()
    onStarEnd?.(star)

    if (!timers.isDestroyed()) finishIds(groupIds)
  }

  function deliver(ids) {
    const fresh = []
    for (const id of ids) {
      if (!pendingIds.has(id)) {
        pendingIds.add(id)
        fresh.push(id)
      }
    }
    if (fresh.length === 0) return flightsIdle()

    if (timers.isDestroyed() || prefersReducedMotion() || !canFly()) {
      finishIds(fresh)
      resolveIdleIfDone()
      return Promise.resolve()
    }

    const flyable = []
    const instant = []
    const originVisible = inView(getOriginEl())
    for (const id of fresh) {
      if (originVisible && findTarget(id)) flyable.push(id)
      else instant.push(id)
    }
    if (instant.length > 0) finishIds(instant)
    if (flyable.length === 0) {
      resolveIdleIfDone()
      return Promise.resolve()
    }

    const plan = planStarBatch(flyable)
    activeWaves += 1
    const wave = Promise.all(plan.map(async (step) => {
      if (step.delayMs > 0) await timers.wait(step.delayMs)
      if (timers.isDestroyed()) return
      await launchSprite(step.ids, step.durationMs)
    })).finally(() => {
      activeWaves = Math.max(0, activeWaves - 1)
      resolveIdleIfDone()
    })

    return wave
  }

  function flightsIdle() {
    if (activeWaves === 0 && activeFlights === 0 && pendingIds.size === 0) return Promise.resolve()
    return new Promise((resolve) => idleResolvers.push(resolve))
  }

  function destroy() {
    for (const star of flights) star.remove()
    flights.clear()
    activeFlights = 0
    activeWaves = 0
    // 换班或销毁时，还没飞完的星星直接落地，保证计数和名单不卡住。
    const remaining = [...pendingIds]
    pendingIds.clear()
    remaining.forEach((id) => onLand?.(id))
    resolveIdleIfDone()
  }

  return {
    deliver,
    flightsIdle,
    destroy,
    get flying() { return activeFlights },
  }
}

// ───────── 角色共用生命周期：视口可见性、切后台打盹、闲置计时、活动与抚摸分发 ─────────
export function createCastLifecycle({
  root,
  buttonEl,
  timers,
  wakePoke,
  rub,
  getState,
  dozeAfterMs,
  onWake,
  onDoze,
  onRubEvent,
  onVisibilityReturn,
  onViewportChange,
  onPointerTrack,
  onActivity,
  onIdleTick,
}) {
  let visible = true
  let seen = true
  let lastActive = performance.now()
  let wakeGuard = 0
  let wakeTimer = 0
  let hiddenAt = 0

  function cancelWakeTimer() {
    timers.cancelLater(wakeTimer)
    wakeTimer = 0
  }

  function setWakeGuard(ms) {
    wakeGuard = ms ? performance.now() + ms : 0
    cancelWakeTimer()
  }

  function touch(now = performance.now()) {
    lastActive = now
  }

  function triggerWake(bypassGuard, now) {
    if (bypassGuard || now >= wakeGuard) {
      cancelWakeTimer()
      wakeGuard = 0
      onWake()
      return
    }
    if (!wakeTimer) {
      wakeTimer = timers.later(() => {
        wakeTimer = 0
        const st = getState()
        if (st.sleeping && !st.deep) onWake()
      }, Math.max(0, wakeGuard - now))
    }
  }

  function handlePointerMove(event) {
    const now = performance.now()
    lastActive = now
    const st = getState()
    const onTarget = event.target instanceof Node && buttonEl.contains(event.target)
    onPointerTrack?.(event, onTarget)

    if (event.pointerType === 'mouse' && onTarget && st.canRub) {
      const rubEvent = rub.move(event.clientX, now)
      if (rubEvent) onRubEvent(rubEvent)
    } else {
      rub.reset()
    }

    const res = wakePoke.onOtherActivity({ isSleeping: st.sleeping, isDeep: st.deep })
    if (res.action === 'wake') triggerWake(false, now)
    onActivity?.(event, now)
  }

  function handlePointerDown(event) {
    const now = performance.now()
    lastActive = now
    const st = getState()
    const onTarget = event.target instanceof Node && buttonEl.contains(event.target)
    onPointerTrack?.(event, onTarget)

    const res = wakePoke.onPointerDown({ isSleeping: st.sleeping, isDeep: st.deep, onTarget })
    if (res.action === 'wake') triggerWake(res.bypassGuard, now)
    onActivity?.(event, now)
  }

  function handleKeyDown(event) {
    const now = performance.now()
    lastActive = now
    const st = getState()
    const onTarget = event.target instanceof Node && buttonEl.contains(event.target)
    const res = wakePoke.onKeyDown({
      key: event.key,
      repeat: event.repeat,
      isSleeping: st.sleeping,
      isDeep: st.deep,
      onTarget,
    })
    if (res.action === 'wake') triggerWake(res.bypassGuard, now)
    onActivity?.(event, now)
  }

  function handleScroll() {
    const now = performance.now()
    lastActive = now
    const st = getState()
    const res = wakePoke.onOtherActivity({ isSleeping: st.sleeping, isDeep: st.deep })
    if (res.action === 'wake') triggerWake(false, now)
    onActivity?.(null, now)
  }

  function handleButtonLeave() {
    rub.reset()
  }

  function handleButtonBlur() {
    wakePoke.onBlur()
  }

  function tick() {
    if (timers.isDestroyed() || !visible || document.hidden) return
    const st = getState()
    if (st.sleeping || st.away || st.busy) return
    const idleMs = performance.now() - lastActive
    const limit = dozeAfterMs(st.mood)
    if (limit !== null && idleMs > limit) {
      onDoze({ deep: false, guard: 0 })
      return
    }
    onIdleTick?.(idleMs, st.mood)
  }

  const io = 'IntersectionObserver' in window
    ? new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      seen = entry.isIntersecting && entry.intersectionRatio >= 0.3
      onViewportChange?.({ visible, seen })
    }, { threshold: [0, 0.3] })
    : null
  io?.observe(root)

  const onVisibility = () => {
    if (document.hidden) {
      hiddenAt = performance.now()
      return
    }
    const gone = hiddenAt ? performance.now() - hiddenAt : 0
    hiddenAt = 0
    onVisibilityReturn?.({ gone, visible, seen })
  }

  window.addEventListener('pointermove', handlePointerMove, { passive: true })
  window.addEventListener('pointerdown', handlePointerDown, { passive: true })
  window.addEventListener('keydown', handleKeyDown)
  window.addEventListener('scroll', handleScroll, { passive: true })
  document.addEventListener('visibilitychange', onVisibility)
  buttonEl.addEventListener('pointerleave', handleButtonLeave)
  buttonEl.addEventListener('blur', handleButtonBlur)
  const tickTimer = window.setInterval(tick, 400)

  return {
    touch,
    setWakeGuard,
    cancelWakeTimer,
    get visible() { return visible },
    get seen() { return seen },
    get lastActive() { return lastActive },
    destroy() {
      cancelWakeTimer()
      window.clearInterval(tickTimer)
      io?.disconnect()
      window.removeEventListener('pointermove', handlePointerMove)
      window.removeEventListener('pointerdown', handlePointerDown)
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('scroll', handleScroll)
      document.removeEventListener('visibilitychange', onVisibility)
      buttonEl.removeEventListener('pointerleave', handleButtonLeave)
      buttonEl.removeEventListener('blur', handleButtonBlur)
    },
  }
}
