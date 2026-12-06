import { useEffect, useRef } from 'react'

const ENTRANCE_DELAY_MS = 480
const FIRST_ECHO_MIN_MS = 3500
const FIRST_ECHO_MAX_MS = 4500
const ECHO_GAP_MIN_MS = 3400
const ECHO_GAP_MAX_MS = 6000
const TWIN_GAP_MIN_MS = 1350
const TWIN_GAP_MAX_MS = 2150
const AFTER_TWIN_MIN_MS = 5000
const AFTER_TWIN_MAX_MS = 6800
const MAX_DPR = 2.5

function readDarkMode(schemeQuery) {
  const forced = document.documentElement.dataset.theme
  if (forced === 'dark') return true
  if (forced === 'light') return false
  return Boolean(schemeQuery?.matches)
}

function easeSpread(u) {
  return 1 - Math.pow(1 - u, 2.05)
}

// 柔和浮起、中段清晰舒展、末段平缓消融至纸纹
function easeEnvelope(u) {
  if (u <= 0 || u >= 1) return 0
  const riseEnd = 0.14
  if (u < riseEnd) {
    return Math.pow(Math.sin((u / riseEnd) * (Math.PI / 2)), 1.15)
  }
  const tail = (u - riseEnd) / (1 - riseEnd)
  return Math.pow(Math.cos(tail * Math.PI * 0.5), 1.45)
}

function randomBetween(min, max) {
  return min + Math.random() * (max - min)
}

function pickEchoPosition(isMobile, recentSpots) {
  const minX = isMobile ? 0.22 : 0.15
  const maxX = isMobile ? 0.78 : 0.85
  const minY = isMobile ? 0.24 : 0.22
  const maxY = isMobile ? 0.76 : 0.78

  let chosen = { x: randomBetween(minX, maxX), y: randomBetween(minY, maxY) }
  let bestScore = -1

  // 采样避开最近两次落点，让每次随机落波自然散落在远近左右水面
  for (let attempt = 0; attempt < 14; attempt += 1) {
    const x = randomBetween(minX, maxX)
    const y = randomBetween(minY, maxY)
    let minDist = 1
    for (let i = 0; i < recentSpots.length; i += 1) {
      const prev = recentSpots[i]
      const dx = (x - prev.x) * 1.15
      const dy = y - prev.y
      const dist = Math.hypot(dx, dy)
      if (i === 0 && dist < 0.28) {
        minDist = dist * 0.45
        break
      }
      if (dist < minDist) minDist = dist
    }
    if (minDist >= 0.3) {
      chosen = { x, y }
      break
    }
    if (minDist > bestScore) {
      bestScore = minDist
      chosen = { x, y }
    }
  }

  recentSpots.unshift(chosen)
  if (recentSpots.length > 2) recentSpots.pop()
  return chosen
}

function createMainDrop(width, height, now, recentSpots) {
  const isMobile = width <= 672
  const aspect = isMobile ? 4.15 : 4.75
  const maxByW = isMobile ? width * 0.44 : Math.min(width * 0.295, 415)
  const maxByH = height * 0.39 * aspect
  const maxRx = Math.max(96, Math.min(maxByW, maxByH))

  const xNorm = isMobile ? randomBetween(0.49, 0.55) : randomBetween(0.53, 0.59)
  const yNorm = isMobile ? randomBetween(0.47, 0.52) : randomBetween(0.49, 0.55)
  recentSpots.unshift({ x: xNorm, y: yNorm })
  if (recentSpots.length > 2) recentSpots.pop()

  return {
    kind: 'main',
    startTime: now,
    cx: width * xNorm,
    cy: height * yNorm,
    aspect,
    maxRx,
    auraDuration: 4700,
    touchDuration: 580,
    inkBloomDuration: 2400,
    phaseA: randomBetween(0, Math.PI * 2),
    phaseB: randomBetween(0, Math.PI * 2),
    rings: [
      { delay: 0, duration: 4850, reach: 1.0, strength: 1.0 },
      { delay: 380, duration: 4350, reach: 0.8, strength: 0.84 },
      { delay: 860, duration: 3850, reach: 0.6, strength: 0.68 },
      { delay: 1420, duration: 3350, reach: 0.42, strength: 0.5 },
    ],
  }
}

function createRandomEchoDrop(width, height, now, recentSpots) {
  const isMobile = width <= 672
  const baseAspect = isMobile ? 4.15 : 4.75
  const maxMainByW = isMobile ? width * 0.44 : Math.min(width * 0.295, 415)
  const maxMainByH = height * 0.39 * baseAspect
  const mainRx = Math.max(96, Math.min(maxMainByW, maxMainByH))

  const spot = pickEchoPosition(isMobile, recentSpots)
  // 纵深映射到透视扁率与尺寸：上方远水更扁略轻，下方近水更舒展饱满
  const depth = Math.max(0, Math.min(1, (spot.y - 0.22) / (0.78 - 0.22)))
  const aspect = isMobile
    ? 4.65 - depth * 0.9 + randomBetween(-0.12, 0.12)
    : 5.5 - depth * 1.25 + randomBetween(-0.15, 0.15)

  const scaleBase = isMobile
    ? 0.5 + depth * 0.24 + randomBetween(-0.04, 0.05)
    : 0.42 + depth * 0.3 + randomBetween(-0.04, 0.05)

  const cx = width * spot.x
  const cy = height * spot.y
  const clearX = Math.min(cx, width - cx) * 0.9
  const clearY = Math.min(cy, height - cy) * 0.84 * aspect
  const maxRx = Math.max(62, Math.min(mainRx * scaleBase, clearX, clearY))

  const ringCount = depth > 0.28 || Math.random() > 0.35 ? 3 : 2
  const strengthScale = 0.78 + depth * 0.24
  const durationScale = randomBetween(0.94, 1.08)

  const rings = ringCount === 3
    ? [
        { delay: 0, duration: Math.round(4350 * durationScale), reach: 1.0, strength: 0.82 * strengthScale },
        { delay: 400, duration: Math.round(3800 * durationScale), reach: 0.75, strength: 0.64 * strengthScale },
        { delay: 880, duration: Math.round(3250 * durationScale), reach: 0.5, strength: 0.45 * strengthScale },
      ]
    : [
        { delay: 0, duration: Math.round(4050 * durationScale), reach: 1.0, strength: 0.76 * strengthScale },
        { delay: 440, duration: Math.round(3450 * durationScale), reach: 0.68, strength: 0.54 * strengthScale },
      ]

  return {
    kind: 'echo',
    startTime: now,
    cx,
    cy,
    aspect,
    maxRx,
    auraDuration: Math.round(3800 * durationScale),
    touchDuration: 480,
    inkBloomDuration: Math.round(2000 * durationScale),
    phaseA: randomBetween(0, Math.PI * 2),
    phaseB: randomBetween(0, Math.PI * 2),
    rings,
  }
}

function traceOrganicEllipse(ctx, cx, cy, rx, ry, phaseA, phaseB, u, arcOnlyFront) {
  const steps = arcOnlyFront ? 64 : 112
  const startAngle = arcOnlyFront ? Math.PI * 0.1 : 0
  const endAngle = arcOnlyFront ? Math.PI * 0.9 : Math.PI * 2
  const wobble = (1 - u * 0.45) * 0.0042

  ctx.beginPath()
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps
    const a = startAngle + (endAngle - startAngle) * t
    const mod = 1 + wobble * (Math.sin(2 * a + phaseA) * 0.68 + Math.cos(3 * a + phaseB) * 0.32)
    const px = cx + Math.cos(a) * rx * mod
    const py = cy + Math.sin(a) * ry * mod
    if (i === 0) ctx.moveTo(px, py)
    else ctx.lineTo(px, py)
  }
  if (!arcOnlyFront) ctx.closePath()
}

function makeWaveGradient(ctx, cx, cy, rx, ry, rgb, alpha, tilt = 0.08, bias = 0.47) {
  const g = ctx.createLinearGradient(cx - rx * 1.01, cy - ry * tilt, cx + rx * 1.01, cy + ry * tilt)
  g.addColorStop(0.0, `rgba(${rgb}, 0)`)
  g.addColorStop(0.11, `rgba(${rgb}, ${(alpha * 0.22).toFixed(4)})`)
  g.addColorStop(0.28, `rgba(${rgb}, ${(alpha * 0.8).toFixed(4)})`)
  g.addColorStop(bias, `rgba(${rgb}, ${alpha.toFixed(4)})`)
  g.addColorStop(0.72, `rgba(${rgb}, ${(alpha * 0.68).toFixed(4)})`)
  g.addColorStop(0.89, `rgba(${rgb}, ${(alpha * 0.18).toFixed(4)})`)
  g.addColorStop(1.0, `rgba(${rgb}, 0)`)
  return g
}

function makeFrontArcGradient(ctx, cx, cy, rx, rgb, alpha) {
  const g = ctx.createLinearGradient(cx - rx * 0.94, cy, cx + rx * 0.94, cy)
  g.addColorStop(0.0, `rgba(${rgb}, 0)`)
  g.addColorStop(0.2, `rgba(${rgb}, ${(alpha * 0.56).toFixed(4)})`)
  g.addColorStop(0.46, `rgba(${rgb}, ${alpha.toFixed(4)})`)
  g.addColorStop(0.74, `rgba(${rgb}, ${(alpha * 0.62).toFixed(4)})`)
  g.addColorStop(1.0, `rgba(${rgb}, 0)`)
  return g
}

// B2 墨韵水光：极淡墨气晕开后化净，配窗光波谷、清瘦波峰与近端水光
function drawInkWaterDrop(ctx, drop, now, dark) {
  const elapsed = now - drop.startTime
  if (elapsed < 0) return true

  const { cx, cy, aspect, maxRx, phaseA, phaseB } = drop
  const isMain = drop.kind === 'main'

  // 1. 极淡水面气韵，将水波锚进纸面
  const auraU = elapsed / drop.auraDuration
  if (auraU < 1) {
    const auraEnv = Math.sin(Math.min(1, auraU / 0.26) * Math.PI * 0.5) * Math.pow(1 - auraU, 1.3)
    const auraRx = maxRx * (0.48 + 0.56 * easeSpread(auraU))
    const auraRy = auraRx / (aspect * 0.8)
    const auraAlpha = auraEnv * (isMain ? 1 : 0.72) * (dark ? 0.036 : 0.028)
    if (auraAlpha > 0.001) {
      ctx.save()
      ctx.translate(cx, cy)
      ctx.scale(1, auraRy / auraRx)
      const rad = ctx.createRadialGradient(0, 0, 0, 0, 0, auraRx)
      const rgb = dark ? '242, 239, 230' : '26, 23, 18'
      rad.addColorStop(0.0, `rgba(${rgb}, ${auraAlpha.toFixed(4)})`)
      rad.addColorStop(0.55, `rgba(${rgb}, ${(auraAlpha * 0.36).toFixed(4)})`)
      rad.addColorStop(1.0, `rgba(${rgb}, 0)`)
      ctx.fillStyle = rad
      ctx.beginPath()
      ctx.arc(0, 0, auraRx, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    }
  }

  // 2. 淡墨轻晕：触水一瞬在纸纹中散开一缕水墨气，随后彻底化净
  const inkU = elapsed / drop.inkBloomDuration
  if (inkU < 1) {
    const inkEnv = Math.sin(Math.min(1, inkU / 0.16) * Math.PI * 0.5) * Math.pow(1 - inkU, 1.7)
    const inkRx = 14 + maxRx * 0.34 * easeSpread(inkU)
    const inkRy = inkRx / (aspect * 0.86)
    const inkAlpha = inkEnv * (isMain ? 1 : 0.84) * (dark ? 0.112 : 0.108)
    if (inkAlpha > 0.001) {
      ctx.save()
      ctx.translate(cx, cy)
      ctx.scale(1, inkRy / inkRx)
      const rad = ctx.createRadialGradient(0, 0, 0, 0, 0, inkRx)
      const rgb = dark ? '242, 239, 230' : '22, 20, 16'
      rad.addColorStop(0.0, `rgba(${rgb}, ${(inkAlpha * 0.9).toFixed(4)})`)
      rad.addColorStop(0.42, `rgba(${rgb}, ${(inkAlpha * 0.48).toFixed(4)})`)
      rad.addColorStop(0.78, `rgba(${rgb}, ${(inkAlpha * 0.14).toFixed(4)})`)
      rad.addColorStop(1.0, `rgba(${rgb}, 0)`)
      ctx.fillStyle = rad
      ctx.beginPath()
      ctx.arc(0, 0, inkRx, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    }
  }

  // 3. 触水微漾：水面被无形轻轻点开的一瞬柔光
  const touchU = elapsed / drop.touchDuration
  if (touchU < 1) {
    const touchEnv = Math.sin(Math.min(1, touchU / 0.24) * Math.PI * 0.5) * Math.pow(1 - touchU, 1.65)
    const touchRx = 4 + 26 * easeSpread(touchU)
    const touchRy = touchRx / aspect
    const strength = isMain ? 1 : 0.8

    ctx.save()
    ctx.translate(cx, cy)
    ctx.scale(1, touchRy / touchRx)
    const rad = ctx.createRadialGradient(0, 0, 0, 0, 0, touchRx)
    if (dark) {
      rad.addColorStop(0.0, `rgba(242, 239, 230, ${(touchEnv * 0.26 * strength).toFixed(4)})`)
      rad.addColorStop(0.55, `rgba(242, 239, 230, ${(touchEnv * 0.08 * strength).toFixed(4)})`)
      rad.addColorStop(1.0, 'rgba(242, 239, 230, 0)')
    } else {
      rad.addColorStop(0.0, `rgba(255, 254, 250, ${(touchEnv * 0.84 * strength).toFixed(4)})`)
      rad.addColorStop(0.48, `rgba(28, 25, 20, ${(touchEnv * 0.105 * strength).toFixed(4)})`)
      rad.addColorStop(1.0, 'rgba(28, 25, 20, 0)')
    }
    ctx.fillStyle = rad
    ctx.beginPath()
    ctx.arc(0, 0, touchRx, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }

  // 4. 分层光学波纹：扩散中保持纤细并渐薄消融
  let anyAlive = auraU < 1 || inkU < 1 || touchU < 1
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'

  for (const ring of drop.rings) {
    const ringElapsed = elapsed - ring.delay
    if (ringElapsed < 0) {
      anyAlive = true
      continue
    }
    const u = ringElapsed / ring.duration
    if (u >= 1) continue
    anyAlive = true

    const spread = easeSpread(u)
    const env = easeEnvelope(u) * ring.strength
    if (env <= 0.002) continue

    const minRx = 11
    const targetRx = maxRx * ring.reach
    const rx = minRx + (targetRx - minRx) * spread
    const ry = rx / aspect

    const crestWidth = 1.55 - 0.6 * spread
    const troughCoreW = 4.2 + 1.2 * spread
    const troughHaloW = 10.2 + 2.6 * spread

    if (!dark) {
      const troughBase = env * 0.215
      const crestBase = env * 0.8
      const outerBase = env * (1 - u * 0.5) * 0.112

      traceOrganicEllipse(ctx, cx, cy - 0.9, rx - 2.1, Math.max(1.5, ry - 0.65), phaseA, phaseB, u, false)
      ctx.lineWidth = troughHaloW
      ctx.strokeStyle = makeWaveGradient(ctx, cx, cy, rx, ry, '30, 26, 20', troughBase * 0.34, 0.09, 0.46)
      ctx.stroke()

      ctx.lineWidth = troughCoreW
      ctx.strokeStyle = makeWaveGradient(ctx, cx, cy, rx, ry, '24, 21, 16', troughBase * 0.88, 0.09, 0.46)
      ctx.stroke()

      traceOrganicEllipse(ctx, cx, cy + 0.55, rx, ry, phaseA, phaseB, u, false)
      ctx.lineWidth = crestWidth
      ctx.strokeStyle = makeWaveGradient(ctx, cx, cy, rx, ry, '255, 254, 249', crestBase, 0.07, 0.49)
      ctx.stroke()

      traceOrganicEllipse(ctx, cx, cy + 0.85, rx + 0.4, ry + 0.25, phaseA, phaseB, u, true)
      ctx.lineWidth = Math.max(0.85, crestWidth * 0.85)
      ctx.strokeStyle = makeFrontArcGradient(ctx, cx, cy, rx, '255, 255, 252', crestBase * 0.64)
      ctx.stroke()

      if (outerBase > 0.003) {
        traceOrganicEllipse(ctx, cx, cy + 1.15, rx + 2.0, ry + 0.65, phaseA, phaseB, u, false)
        ctx.lineWidth = 0.95
        ctx.strokeStyle = makeWaveGradient(ctx, cx, cy, rx, ry, '26, 24, 20', outerBase, 0.08, 0.5)
        ctx.stroke()
      }
    } else {
      const mistBase = env * 0.095
      const crestBase = env * 0.295
      const frontBase = env * 0.255
      const troughBase = env * 0.5

      traceOrganicEllipse(ctx, cx, cy - 1.1, rx - 2.6, Math.max(1.5, ry - 0.75), phaseA, phaseB, u, false)
      ctx.lineWidth = troughHaloW * 0.95
      ctx.strokeStyle = makeWaveGradient(ctx, cx, cy, rx, ry, '0, 0, 0', troughBase, 0.09, 0.48)
      ctx.stroke()

      traceOrganicEllipse(ctx, cx, cy + 0.2, rx, ry, phaseA, phaseB, u, false)
      ctx.lineWidth = troughHaloW * 1.1
      ctx.strokeStyle = makeWaveGradient(ctx, cx, cy, rx, ry, '242, 239, 230', mistBase, 0.08, 0.48)
      ctx.stroke()

      ctx.lineWidth = Math.max(0.85, crestWidth * 0.82)
      ctx.strokeStyle = makeWaveGradient(ctx, cx, cy, rx, ry, '242, 239, 230', crestBase, 0.07, 0.48)
      ctx.stroke()

      traceOrganicEllipse(ctx, cx, cy + 0.55, rx + 0.45, ry + 0.25, phaseA, phaseB, u, true)
      ctx.lineWidth = Math.max(0.9, crestWidth * 0.92)
      ctx.strokeStyle = makeFrontArcGradient(ctx, cx, cy, rx, '246, 243, 235', frontBase)
      ctx.stroke()
    }
  }

  return anyAlive
}

export function AboutWater() {
  const wrapRef = useRef(null)
  const canvasRef = useRef(null)

  useEffect(() => {
    const wrap = wrapRef.current
    const canvas = canvasRef.current
    if (!wrap || !canvas) return undefined
    const ctx = canvas.getContext('2d', { alpha: true })
    if (!ctx) return undefined

    const reduceQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    const schemeQuery = window.matchMedia?.('(prefers-color-scheme: dark)')

    let reduced = Boolean(reduceQuery?.matches)
    let dark = readDarkMode(schemeQuery)
    let width = 0
    let height = 0
    let dpr = 1
    let inView = true
    let rafId = 0
    let nextTimer = 0
    let drops = []
    let hasPlayedMain = false
    let echoCount = 0
    let pendingTwin = false
    const recentSpots = []

    function clearCanvas() {
      if (width > 0 && height > 0) ctx.clearRect(0, 0, width, height)
    }

    function stopLoop() {
      if (rafId) {
        cancelAnimationFrame(rafId)
        rafId = 0
      }
    }

    function clearTimer() {
      clearTimeout(nextTimer)
      nextTimer = 0
    }

    function resize() {
      const rect = wrap.getBoundingClientRect()
      const nextW = Math.max(1, Math.round(rect.width))
      const nextH = Math.max(1, Math.round(rect.height))
      const nextDpr = Math.min(window.devicePixelRatio || 1, MAX_DPR)
      if (nextW === width && nextH === height && nextDpr === dpr) return
      width = nextW
      height = nextH
      dpr = nextDpr
      canvas.width = Math.round(width * dpr)
      canvas.height = Math.round(height * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      if (drops.length > 0 && !reduced) {
        render(performance.now())
      }
    }

    function render(now) {
      clearCanvas()
      const nextDrops = []
      for (const drop of drops) {
        if (drawInkWaterDrop(ctx, drop, now, dark)) nextDrops.push(drop)
      }
      drops = nextDrops
      return drops.length > 0
    }

    function startLoop() {
      if (rafId || reduced || document.hidden || !inView) return
      const tick = (now) => {
        if (reduced || document.hidden || !inView) {
          rafId = 0
          return
        }
        const alive = render(now)
        if (alive) {
          rafId = requestAnimationFrame(tick)
        } else {
          // 无活跃波纹时彻底停帧休眠（0% CPU），由定时器唤醒下一记余澜
          rafId = 0
          clearCanvas()
        }
      }
      rafId = requestAnimationFrame(tick)
    }

    function scheduleNextEcho(delayOverride) {
      clearTimer()
      if (reduced || document.hidden || !inView) return
      let waitMs
      if (typeof delayOverride === 'number') {
        waitMs = Math.round(delayOverride)
      } else if (pendingTwin) {
        pendingTwin = false
        waitMs = Math.round(randomBetween(AFTER_TWIN_MIN_MS, AFTER_TWIN_MAX_MS))
      } else if (echoCount > 0 && echoCount % 3 === 2 && Math.random() < 0.65) {
        // 偶发一记远近轻呼应，随后留更从容的静默呼吸
        pendingTwin = true
        waitMs = Math.round(randomBetween(TWIN_GAP_MIN_MS, TWIN_GAP_MAX_MS))
      } else {
        waitMs = Math.round(randomBetween(ECHO_GAP_MIN_MS, ECHO_GAP_MAX_MS))
      }

      nextTimer = window.setTimeout(() => {
        nextTimer = 0
        if (reduced || document.hidden || !inView) return
        resize()
        if (width <= 1 || height <= 1) {
          scheduleNextEcho(800)
          return
        }
        echoCount += 1
        drops.push(createRandomEchoDrop(width, height, performance.now(), recentSpots))
        startLoop()
        scheduleNextEcho()
      }, waitMs)
    }

    function startEntrance() {
      clearTimer()
      stopLoop()
      drops = []
      clearCanvas()
      if (reduced || document.hidden || !inView) return
      nextTimer = window.setTimeout(() => {
        nextTimer = 0
        if (reduced || document.hidden || !inView) return
        resize()
        if (width <= 1 || height <= 1) {
          startEntrance()
          return
        }
        hasPlayedMain = true
        drops.push(createMainDrop(width, height, performance.now(), recentSpots))
        startLoop()
        scheduleNextEcho(randomBetween(FIRST_ECHO_MIN_MS, FIRST_ECHO_MAX_MS))
      }, ENTRANCE_DELAY_MS)
    }

    function resumeWater() {
      if (reduced || document.hidden || !inView) return
      if (!hasPlayedMain) startEntrance()
      else scheduleNextEcho(randomBetween(1100, 2000))
    }

    function syncTheme() {
      const nextDark = readDarkMode(schemeQuery)
      if (nextDark === dark) return
      dark = nextDark
      if (drops.length > 0 && !reduced) {
        render(performance.now())
      }
    }

    function handleReducedChange() {
      reduced = Boolean(reduceQuery?.matches)
      if (reduced) {
        clearTimer()
        stopLoop()
        drops = []
        clearCanvas()
      } else {
        resumeWater()
      }
    }

    function handleVisibilityChange() {
      if (document.hidden) {
        clearTimer()
        stopLoop()
        drops = []
        clearCanvas()
      } else {
        resumeWater()
      }
    }

    resize()

    const resizeObserver = typeof ResizeObserver === 'function' ? new ResizeObserver(resize) : null
    resizeObserver?.observe(wrap)

    const themeObserver = new MutationObserver(syncTheme)
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })

    const viewObserver = typeof IntersectionObserver === 'function'
      ? new IntersectionObserver((entries) => {
          const visible = entries.some((entry) => entry.isIntersecting)
          if (visible === inView) return
          inView = visible
          if (!inView) {
            clearTimer()
            stopLoop()
            drops = []
            clearCanvas()
          } else {
            resumeWater()
          }
        })
      : null
    viewObserver?.observe(wrap)

    reduceQuery?.addEventListener?.('change', handleReducedChange)
    schemeQuery?.addEventListener?.('change', syncTheme)
    document.addEventListener('visibilitychange', handleVisibilityChange)

    startEntrance()

    return () => {
      clearTimer()
      stopLoop()
      drops = []
      clearCanvas()
      resizeObserver?.disconnect()
      themeObserver.disconnect()
      viewObserver?.disconnect()
      reduceQuery?.removeEventListener?.('change', handleReducedChange)
      schemeQuery?.removeEventListener?.('change', syncTheme)
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [])

  return (
    <div className="about-water" ref={wrapRef} aria-hidden="true">
      <canvas className="about-water-canvas" ref={canvasRef} />
    </div>
  )
}
