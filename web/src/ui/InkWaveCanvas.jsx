import { useEffect, useRef } from 'react'

const BLUE = '0, 133, 252'

function readInk() {
  const root = document.documentElement
  const forced = root.dataset.theme
  const dark = forced === 'dark'
    || (forced !== 'light' && window.matchMedia?.('(prefers-color-scheme: dark)').matches)
  return dark ? '245, 243, 235' : '20, 20, 20'
}

// 绘制页脚的半调墨浪。只有指针跟随、涟漪与回落需要连续帧。
export function InkWaveCanvas() {
  const wrapRef = useRef(null)
  const canvasRef = useRef(null)

  useEffect(() => {
    const wrap = wrapRef.current
    const canvas = canvasRef.current
    if (!wrap || !canvas) return undefined
    const ctx = canvas.getContext('2d')
    if (!ctx) return undefined

    const reduceQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    const schemeQuery = window.matchMedia?.('(prefers-color-scheme: dark)')

    let reduced = Boolean(reduceQuery?.matches)
    let ink = readInk()
    let width = 0
    let height = 0
    let pixelRatio = 0
    let inView = true
    let rafId = 0
    let lastTime = 0
    let phase = 0

    // 指针物理弹簧状态
    let pointerActive = false
    let targetX = 0.56
    let smoothX = 0.56
    let hoverEnergy = 0
    const ripples = []

    function resize() {
      const rect = wrap.getBoundingClientRect()
      const nextW = Math.max(1, Math.round(rect.width))
      const nextH = Math.max(1, Math.round(rect.height))
      const nextRatio = Math.min(window.devicePixelRatio || 1, 2)
      if (nextW === width && nextH === height && nextRatio === pixelRatio) return
      width = nextW
      height = nextH
      pixelRatio = nextRatio
      canvas.width = Math.round(width * pixelRatio)
      canvas.height = Math.round(height * pixelRatio)
      ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0)
      draw(0)
    }

    function draw(dt) {
      if (!width || !height) return
      ctx.clearRect(0, 0, width, height)

      // 更新弹簧与涟漪
      if (!reduced) {
        phase += dt * 0.65
        const targetEnergy = pointerActive ? 1 : 0
        const k = pointerActive ? Math.min(1, dt * 11) : Math.min(1, dt * 4.2)
        hoverEnergy += (targetEnergy - hoverEnergy) * k
        smoothX += (targetX - smoothX) * Math.min(1, dt * 14)
        if (Math.abs(hoverEnergy - targetEnergy) < .002) hoverEnergy = targetEnergy
        if (Math.abs(smoothX - targetX) < .001) smoothX = targetX

        for (let i = ripples.length - 1; i >= 0; i -= 1) {
          const r = ripples[i]
          r.radius += dt * 0.72
          r.strength *= Math.exp(-dt * 2.6)
          if (r.strength < 0.02 || r.radius > 1.2) ripples.splice(i, 1)
        }
      }

      const cols = Math.max(40, Math.min(108, Math.round(width / 12.2)))
      const rows = width < 520 ? 8 : 10
      const stepX = width / cols
      const topPad = 14
      const usableH = Math.max(24, height - topPad - 8)

      for (let c = 0; c < cols; c += 1) {
        const nx = cols === 1 ? 0.5 : c / (cols - 1)
        const x = (c + 0.5) * stepX

        // 三峰基础墨浪 + 极克制的缓慢潮汐微漾
        const h1 = Math.exp(-Math.pow((nx - 0.16) / 0.088, 2)) * 0.34
        const h2 = Math.exp(-Math.pow((nx - 0.48) / 0.13, 2)) * 0.44
        const h3 = Math.exp(-Math.pow((nx - 0.84) / 0.09, 2)) * 0.32
        const tide = reduced ? 0 : (Math.sin(nx * 14 - phase) * 0.036 + Math.cos(nx * 23 + phase * 0.7) * 0.018)

        // 指针驱动的波峰隆起
        const mouseDist = nx - smoothX
        const mouseProx = Math.exp(-Math.pow(mouseDist / 0.075, 2))
        const mouseBoost = mouseProx * 0.50 * hoverEnergy

        // 点击涟漪叠加
        let rippleBoost = 0
        let rippleBlue = 0
        for (let i = 0; i < ripples.length; i += 1) {
          const rp = ripples[i]
          const ringDist = Math.abs(Math.abs(nx - rp.x) - rp.radius)
          const ring = Math.exp(-Math.pow(ringDist / 0.035, 2)) * rp.strength
          rippleBoost += ring * 0.42
          rippleBlue = Math.max(rippleBlue, ring * 1.15)
        }

        const crest = Math.min(0.96, 0.21 + h1 + h2 + h3 + tide + mouseBoost + rippleBoost)
        const blueProx = Math.max(mouseProx * hoverEnergy, rippleBlue)

        for (let r = 0; r < rows; r += 1) {
          const ny = 1 - r / (rows - 1)
          if (ny > crest) continue
          const y = topPad + (r / (rows - 1)) * usableH
          const nearCrest = Math.max(0, 1 - (crest - ny) / 0.30)
          const blueMix = Math.min(1, blueProx * (0.34 + nearCrest * 0.96))

          const radius = 1.2 + (1 - ny) * 1.48 + blueMix * nearCrest * 1.05
          const inkAlpha = Math.min(0.76, 0.16 + (1 - ny) * 0.50 + nearCrest * 0.12)

          ctx.beginPath()
          ctx.arc(x, y, radius, 0, Math.PI * 2)
          if (blueMix > 0.26) {
            ctx.fillStyle = `rgba(${BLUE}, ${Math.min(0.96, 0.32 + blueMix * 0.66).toFixed(3)})`
          } else {
            ctx.fillStyle = `rgba(${ink}, ${inkAlpha.toFixed(3)})`
          }
          ctx.fill()
        }
      }
    }

    function isMoving() {
      return ripples.length > 0 || hoverEnergy !== Number(pointerActive) || (pointerActive && targetX !== smoothX)
    }

    function tick(now) {
      rafId = 0
      if (reduced || !inView || document.hidden) return
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000))
      lastTime = now
      draw(dt)
      if (isMoving()) rafId = requestAnimationFrame(tick)
    }

    function ensureRunning() {
      if (reduced || !inView || document.hidden || rafId || !isMoving()) return
      lastTime = performance.now()
      rafId = requestAnimationFrame(tick)
    }

    function stop() {
      if (rafId) {
        cancelAnimationFrame(rafId)
        rafId = 0
      }
    }

    function resetMotion() {
      stop()
      pointerActive = false
      hoverEnergy = 0
      ripples.length = 0
    }

    function updatePointer(event) {
      if (reduced || event.pointerType === 'touch') return
      const rect = wrap.getBoundingClientRect()
      if (!rect.width) return
      targetX = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width))
      pointerActive = true
      ensureRunning()
    }

    function handlePointerDown(event) {
      if (reduced) return
      const rect = wrap.getBoundingClientRect()
      if (!rect.width) return
      const rx = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width))
      targetX = rx
      pointerActive = event.pointerType !== 'touch'
      if (ripples.length >= 4) ripples.shift()
      ripples.push({ x: rx, radius: 0.01, strength: 1 })
      ensureRunning()
    }

    function handlePointerLeave() {
      pointerActive = false
      ensureRunning()
    }

    function syncTheme() {
      ink = readInk()
      draw(0)
    }

    function handleReducedChange() {
      reduced = Boolean(reduceQuery?.matches)
      resetMotion()
      draw(0)
    }

    function handleVisibility() {
      if (document.hidden) resetMotion()
      else draw(0)
    }

    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null
    ro?.observe(wrap)

    const io = typeof IntersectionObserver !== 'undefined'
      ? new IntersectionObserver((entries) => {
        inView = Boolean(entries[0]?.isIntersecting)
        if (inView) draw(0)
        else resetMotion()
      }, { threshold: 0.01 })
      : null
    io?.observe(wrap)

    const mo = typeof MutationObserver !== 'undefined'
      ? new MutationObserver(syncTheme)
      : null
    mo?.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })

    wrap.addEventListener('pointermove', updatePointer, { passive: true })
    wrap.addEventListener('pointerdown', handlePointerDown, { passive: true })
    wrap.addEventListener('pointerleave', handlePointerLeave)
    wrap.addEventListener('pointercancel', handlePointerLeave)
    schemeQuery?.addEventListener?.('change', syncTheme)
    reduceQuery?.addEventListener?.('change', handleReducedChange)
    document.addEventListener('visibilitychange', handleVisibility)

    resize()

    return () => {
      stop()
      ro?.disconnect()
      io?.disconnect()
      mo?.disconnect()
      wrap.removeEventListener('pointermove', updatePointer)
      wrap.removeEventListener('pointerdown', handlePointerDown)
      wrap.removeEventListener('pointerleave', handlePointerLeave)
      wrap.removeEventListener('pointercancel', handlePointerLeave)
      schemeQuery?.removeEventListener?.('change', syncTheme)
      reduceQuery?.removeEventListener?.('change', handleReducedChange)
      document.removeEventListener('visibilitychange', handleVisibility)
    }
  }, [])

  return (
    <div className="site-footer-wave" ref={wrapRef} aria-hidden="true">
      <canvas ref={canvasRef} className="site-footer-wave-canvas" />
    </div>
  )
}
