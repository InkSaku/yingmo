import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  hexToRgb, inkColor, inkLife, inkWidth, notePath, noteWidth, seededRandom,
} from '../motion/penInk.js'
import { NibSticker } from './Primitives.jsx'

// 首屏钢笔（D-043）：笔尖贴纸是笔架。点一下拿起钢笔，按住写字，墨会慢慢干；
// 点 data-pen-note 的词，钢笔自己去圈、去划。
// 触屏和键盘没有「拿着」这回事：按笔架后钢笔自己在「再写清楚」下面划一道再回去。

const TIP = { x: 24, y: 211 } // 钢笔图里笔尖的位置
const BASE_TILT = 24
const FINE_POINTER = '(hover: hover) and (pointer: fine)'
const REDUCED = '(prefers-reduced-motion: reduce)'

const matches = (query) => typeof window !== 'undefined' && window.matchMedia?.(query).matches

function PenDrawing() {
  const roughId = useId()
  const stippleId = useId()
  return (
    <svg viewBox="0 0 48 214" aria-hidden="true" focusable="false">
      <defs>
        <filter id={roughId} x="-20%" y="-5%" width="140%" height="110%">
          <feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" seed="4" result="n" />
          <feDisplacementMap in="SourceGraphic" in2="n" scale="1.4" />
        </filter>
        <pattern id={stippleId} width="4" height="4" patternUnits="userSpaceOnUse">
          <circle cx="1.2" cy="1.2" r=".65" fill="rgba(245,243,235,.26)" />
          <circle cx="3.2" cy="3.0" r=".45" fill="rgba(245,243,235,.18)" />
        </pattern>
      </defs>
      <g className="hero-pen-halo" fill="none" stroke="#FAF8F0" strokeWidth="6" strokeLinejoin="round" strokeLinecap="round">
        <path d="M12 14Q12 3 24 3Q36 3 36 14V136H12Z" />
        <path d="M30 10H40Q42 10 42 13V70Q42 76 37 76" />
        <rect x="10.5" y="124" width="27" height="10" rx="2" />
        <path d="M12 136H36L32 164H16Z" />
        <path d="M16 164H32L31 182Q28 196 24 211Q20 196 17 182Z" />
      </g>
      <g filter={`url(#${roughId})`}>
        <path d="M12 14Q12 3 24 3Q36 3 36 14V136H12Z" fill="#181817" stroke="#141414" strokeWidth="2.4" strokeLinejoin="round" />
        <path d="M12 14Q12 3 24 3Q36 3 36 14V136H12Z" fill={`url(#${stippleId})`} />
        <path d="M17 18V120" stroke="#FAF8F0" strokeWidth="2.2" strokeLinecap="round" opacity=".85" />
        <path d="M30 10H40Q42 10 42 13V70Q42 76 37 76" fill="#FAF8F0" stroke="#141414" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />
        {/* 全图唯一的亮蓝：笔杆上的一道环 */}
        <rect x="10.5" y="124" width="27" height="10" rx="2" fill="#0085FC" stroke="#141414" strokeWidth="2.2" />
        <path d="M12 136H36L32 164H16Z" fill="#FAF8F0" stroke="#141414" strokeWidth="2.4" strokeLinejoin="round" />
        <path d="M16.5 145H31.5M17.5 153H30.5" stroke="#141414" strokeWidth="1.8" strokeLinecap="round" />
        <path d="M16 164H32L31 182Q28 196 24 211Q20 196 17 182Z" fill="#FAF8F0" stroke="#141414" strokeWidth="2.4" strokeLinejoin="round" />
        <path d="M24 186V209" stroke="#141414" strokeWidth="1.6" strokeLinecap="round" />
        <circle cx="24" cy="184" r="2.6" fill="#141414" />
      </g>
    </svg>
  )
}

export function HeroPen({ heroRef, variant = 'sticker' }) {
  const [hero, setHero] = useState(null)
  const [held, setHeld] = useState(false)
  const [hint, setHint] = useState(false)
  const nibRef = useRef(null)
  const canvasRef = useRef(null)
  const notesRef = useRef(null)
  const penRef = useRef(null)
  const engineRef = useRef(null)

  useEffect(() => {
    setHero(heroRef.current)
  }, [heroRef])

  useEffect(() => {
    const canvas = canvasRef.current
    const notes = notesRef.current
    const pen = penRef.current
    const nib = nibRef.current
    if (!hero || !canvas || !notes || !pen || !nib) return undefined

    const ctx = canvas.getContext('2d')
    const docEl = document.documentElement
    const cssVar = (name, fallback) => getComputedStyle(hero).getPropertyValue(name).trim() || fallback
    const random = seededRandom(7)
    const st = {
      mode: 'docked', // docked | flying | holding | returning | tracing
      x: 0, y: 0, tx: 0, ty: 0, mx: 0, my: 0, vx: 0, tilt: BASE_TILT,
      down: null, raf: 0, tracing: null,
    }
    const strokes = []
    let current = null
    const cleanups = []
    const listen = (target, type, fn, options) => {
      target.addEventListener(type, fn, options)
      cleanups.push(() => target.removeEventListener(type, fn, options))
    }

    function size() {
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      const { width, height } = hero.getBoundingClientRect()
      canvas.width = Math.round(width * dpr)
      canvas.height = Math.round(height * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      notes.setAttribute('viewBox', `0 0 ${width} ${height}`)
      // 版面变了，批注位置就不准了，直接擦掉
      notes.replaceChildren()
      hero.querySelectorAll('[data-pen-noted]').forEach((el) => el.removeAttribute('data-pen-noted'))
    }
    const observer = new ResizeObserver(size)
    observer.observe(hero)
    cleanups.push(() => observer.disconnect())

    function restPoint() {
      const r = nib.getBoundingClientRect()
      return { x: r.left + r.width * 0.5, y: r.top + r.height * 0.9 }
    }
    function place() {
      const lift = st.down || st.mode === 'tracing' ? 0 : -6
      pen.style.transform = `translate(${st.x - TIP.x}px, ${st.y - TIP.y + lift}px) rotate(${st.tilt.toFixed(2)}deg)`
    }
    function show(on) {
      pen.classList.toggle('is-on', on)
    }

    /* ---------- 墨：湿 → 干 → 渗进纸里 ---------- */
    function drawInk(now) {
      const { width, height } = hero.getBoundingClientRect()
      ctx.clearRect(0, 0, width, height)
      if (!strokes.length) return false
      const reduced = matches(REDUCED)
      // 湿墨是带电光蓝光泽的墨黑（深色纸面上自动取纸色与蓝），干了退成纸面次要字色
      const ink = hexToRgb(cssVar('--home-ink', cssVar('--ps-ink', '#141414')))
      const blue = hexToRgb(cssVar('--wood-blue', '#0085FC'))
      const wet = ink.map((v, i) => Math.round(v + (blue[i] - v) * 0.28))
      const dry = hexToRgb(cssVar('--home-muted', cssVar('--ps-text-muted', '#6E6A61')))
      const life = inkLife(reduced)
      ctx.lineCap = 'round'
      for (let s = strokes.length - 1; s >= 0; s -= 1) {
        const pts = strokes[s]
        if (strokes[s] !== current && now - pts[pts.length - 1].t > life) {
          strokes.splice(s, 1)
          continue
        }
        for (let i = 1; i < pts.length; i += 1) {
          const color = inkColor(now - pts[i].t, wet, dry, reduced)
          if (!color) continue
          ctx.strokeStyle = color
          ctx.lineWidth = (pts[i - 1].w + pts[i].w) / 2
          ctx.beginPath()
          ctx.moveTo(pts[i - 1].x, pts[i - 1].y)
          ctx.lineTo(pts[i].x, pts[i].y)
          ctx.stroke()
        }
      }
      return strokes.length > 0
    }

    /* ---------- 拿起、放回 ---------- */
    function pickUp(x, y) {
      const rest = restPoint()
      st.x = rest.x
      st.y = rest.y
      st.mx = x ?? rest.x + 60
      st.my = y ?? rest.y + 40
      st.mode = matches(REDUCED) ? 'holding' : 'flying'
      if (st.mode === 'holding') { st.x = st.mx; st.y = st.my }
      docEl.classList.add('is-holding-pen')
      show(true)
      setHeld(true)
      setHint(true)
      loop()
    }
    function putDown() {
      if (st.mode === 'docked' || st.mode === 'returning') return
      st.down = null
      current = null
      pen.classList.remove('is-down')
      docEl.classList.remove('is-holding-pen')
      setHint(false)
      if (st.mode === 'tracing') {
        st.tracing.returnAfter = true
        return
      }
      if (matches(REDUCED)) dock()
      else { st.mode = 'returning'; loop() }
    }
    function dock() {
      st.mode = 'docked'
      show(false)
      setHeld(false)
    }

    /* ---------- 批注：钢笔自己去圈、去划 ---------- */
    function annotate(word, returnAfter) {
      if (!word || word.hasAttribute('data-pen-noted') || st.mode === 'tracing') {
        if (returnAfter) putDown()
        return
      }
      word.setAttribute('data-pen-noted', '')
      const hr = hero.getBoundingClientRect()
      const wr = word.getBoundingClientRect()
      const rect = { x: wr.left - hr.left, y: wr.top - hr.top, w: wr.width, h: wr.height }
      const kind = word.dataset.penNote
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
      path.setAttribute('d', notePath(kind, rect, random))
      path.setAttribute('stroke-width', String(noteWidth(kind, rect)))
      if (kind === 'wave') path.classList.add('is-blue')
      notes.appendChild(path)
      if (matches(REDUCED)) {
        if (returnAfter) dock()
        return
      }
      const length = path.getTotalLength()
      path.style.strokeDasharray = String(length)
      path.style.strokeDashoffset = String(length)
      if (st.mode === 'docked') {
        const rest = restPoint()
        st.x = rest.x
        st.y = rest.y
        show(true)
      }
      st.tracing = {
        path, length, returnAfter: returnAfter || st.mode === 'docked' || st.mode === 'returning',
        start: performance.now() + 160, duration: Math.min(900, 360 + length * 0.9),
      }
      st.mode = 'tracing'
      pen.classList.add('is-down')
      loop()
    }

    /* ---------- 主循环 ---------- */
    function loop() {
      if (!st.raf) st.raf = requestAnimationFrame(frame)
    }
    function frame(now) {
      st.raf = 0
      if (st.mode === 'tracing') {
        const t = st.tracing
        const k = Math.max(0, Math.min(1, (now - t.start) / t.duration))
        const eased = 1 - (1 - k) ** 3
        t.path.style.strokeDashoffset = String(t.length * (1 - eased))
        const p = t.path.getPointAtLength(t.length * eased)
        const hr = hero.getBoundingClientRect()
        st.tx = hr.left + p.x
        st.ty = hr.top + p.y
        if (k >= 1) {
          pen.classList.remove('is-down')
          st.tracing = null
          st.mode = t.returnAfter ? 'returning' : 'holding'
          if (t.returnAfter) { docEl.classList.remove('is-holding-pen'); setHint(false) }
        }
      } else if (st.mode === 'holding' || st.mode === 'flying') {
        st.tx = st.mx
        st.ty = st.my
      } else if (st.mode === 'returning') {
        const rest = restPoint()
        st.tx = rest.x
        st.ty = rest.y
      }
      if (st.mode !== 'docked') {
        const follow = st.mode === 'tracing' ? 0.55 : st.mode === 'holding' ? 0.42 : 0.26
        const nx = st.x + (st.tx - st.x) * follow
        const ny = st.y + (st.ty - st.y) * follow
        st.vx = st.vx * 0.7 + (nx - st.x) * 0.3
        st.x = nx
        st.y = ny
        st.tilt += (BASE_TILT + Math.max(-14, Math.min(14, st.vx * 1.1)) - st.tilt) * 0.2
        place()
        if (st.mode === 'flying' && Math.hypot(st.tx - st.x, st.ty - st.y) < 3) st.mode = 'holding'
        if (st.mode === 'returning' && Math.hypot(st.tx - st.x, st.ty - st.y) < 2) dock()
      }
      const wet = drawInk(now)
      if (wet || st.mode !== 'docked') loop()
    }

    /* ---------- 输入 ---------- */
    const inHero = (x, y) => {
      const r = hero.getBoundingClientRect()
      return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom
    }
    listen(window, 'pointermove', (e) => {
      if (e.pointerType !== 'mouse' && e.pointerType !== 'pen') return
      st.mx = e.clientX
      st.my = e.clientY
      pen.classList.toggle('is-away', false)
      if (!st.down) return
      if (Math.hypot(e.clientX - st.down.x, e.clientY - st.down.y) > 5) st.down.moved = true
      if (!current) return
      const hr = hero.getBoundingClientRect()
      const x = e.clientX - hr.left
      const y = e.clientY - hr.top
      const t = performance.now()
      const prev = current[current.length - 1]
      if ((x - prev.x) ** 2 + (y - prev.y) ** 2 < 2) return
      current.push({ x, y, t, w: inkWidth(prev, x, y, t) })
    }, { passive: true })
    listen(docEl, 'mouseleave', () => pen.classList.add('is-away'))
    listen(window, 'pointerdown', (e) => {
      if ((st.mode !== 'holding' && st.mode !== 'flying') || e.button !== 0) return
      st.mode = 'holding'
      st.down = { x: e.clientX, y: e.clientY, moved: false, word: e.target.closest?.('[data-pen-note]') }
      pen.classList.add('is-down')
      if (e.target.closest?.('a, button, input, textarea, select, [data-ps-sketch]')) return
      if (!inHero(e.clientX, e.clientY)) return
      e.preventDefault()
      const hr = hero.getBoundingClientRect()
      current = [{ x: e.clientX - hr.left, y: e.clientY - hr.top, t: performance.now(), w: 2.6 }]
      strokes.push(current)
      loop()
    })
    listen(window, 'pointerup', () => {
      if (!st.down) return
      const { word, moved } = st.down
      if (word && !moved) {
        if (current) strokes.splice(strokes.indexOf(current), 1)
        annotate(word, false)
      }
      st.down = null
      current = null
      if (st.mode !== 'tracing') pen.classList.remove('is-down')
    })
    listen(window, 'dblclick', () => { if (st.mode === 'holding') putDown() })
    listen(window, 'keydown', (e) => {
      if (e.key === 'Escape') putDown()
    })

    // 没拿笔时点关键词：钢笔从笔架出来画完再回去
    hero.querySelectorAll('[data-pen-note]').forEach((word) => {
      listen(word, 'click', () => {
        if (st.mode === 'docked' || st.mode === 'returning') annotate(word, true)
      })
    })

    engineRef.current = {
      toggle(event) {
        const pointer = event.detail > 0 && matches(FINE_POINTER)
        if (st.mode === 'holding' || st.mode === 'flying') { putDown(); return }
        if (pointer) pickUp(event.clientX, event.clientY)
        else annotate(hero.querySelector('[data-pen-note="wave"]'), true)
      },
    }

    return () => {
      cleanups.forEach((fn) => fn())
      cancelAnimationFrame(st.raf)
      docEl.classList.remove('is-holding-pen')
      engineRef.current = null
    }
  }, [hero])

  return (
    <>
      <button
        ref={nibRef}
        type="button"
        className={`hero-pen-rest hero-pen-rest--${variant}`}
        aria-pressed={held}
        aria-keyshortcuts={held ? 'Escape' : undefined}
        aria-label={held ? '放回钢笔' : '拿起钢笔，在首屏写几笔'}
        title={held ? '放回钢笔（Esc）' : '拿起钢笔，在首屏写几笔'}
        onClick={(event) => engineRef.current?.toggle(event)}
      >
        <NibSticker />
      </button>
      {hero && createPortal(
        <>
          <canvas ref={canvasRef} className="hero-pen-ink" aria-hidden="true" />
          <svg ref={notesRef} className="hero-pen-notes" aria-hidden="true" focusable="false" />
        </>,
        hero,
      )}
      {hero && createPortal(
        <>
          <div ref={penRef} className="hero-pen" aria-hidden="true"><PenDrawing /></div>
          <p className="hero-pen-hint" data-on={hint || undefined} role="status">
            {hint ? '按住纸面写字 · 点标题词自动批注 · Esc 放回钢笔' : ''}
          </p>
        </>,
        hero.closest('.home-page') ?? document.body,
      )}
    </>
  )
}
