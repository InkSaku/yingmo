/* ==========================================================================
   story-motion：Paper Story 滚动编排引擎的 React 版。
   移植自 paper-story-ui 的 assets/story-motion.js，行为与参数不变，只改了三处：
   1. 不再是全局单例：mountStory(root) 只管 root 里面的元素，返回 destroy()，
      路由切走时把监听、rAF、计时器、调试 HUD 全部收掉；
   2. 首屏入场的 is-ready 加在 root 上（原版加在 <html> 的 is-loaded）；
   3. 逐字点亮复用页面里已经切好的 .ps-word，不改 React 管理的文字节点。
   全部行为由 data-ps-* 属性声明，参数见 paper-story-ui 的 references/motion.md。
   ========================================================================== */

const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const lerp = (a, b, t) => a + (b - a) * t
const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1)
  return t * t * (3 - 2 * t)
}
const easeBurst = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3.4)
const hexToRgb = (hex) => {
  let h = hex.replace('#', '')
  if (h.length === 3) h = h.split('').map((c) => c + c).join('')
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]
}
const mix = (from, to, k) =>
  `rgb(${Math.round(lerp(from[0], to[0], k))},${Math.round(lerp(from[1], to[1], k))},${Math.round(lerp(from[2], to[2], k))})`
const CJK = /[㐀-鿿]/

const defaultLabels = {
  pause: '暂停',
  play: '播放',
  soundOn: '声音：开',
  soundOff: '声音：关',
  invalid: '请先填写内容。',
  thanks: '谢谢。',
}

export function mountStory(root, opts = {}) {
  const labels = { ...defaultLabels, ...opts.labels }
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
  const $ = (sel, scope = root) => scope.querySelector(sel)
  const $$ = (sel, scope = root) => Array.from(scope.querySelectorAll(sel))
  const cssVar = (name, fallback) => getComputedStyle(root).getPropertyValue(name).trim() || fallback

  const cleanups = []
  const listen = (target, type, fn, options) => {
    target.addEventListener(type, fn, options)
    cleanups.push(() => target.removeEventListener(type, fn, options))
  }
  const timers = new Set()
  const later = (fn, ms) => {
    const id = setTimeout(() => { timers.delete(id); fn() }, ms)
    timers.add(id)
  }
  let alive = true

  /* ---------------- 0. 声音：触感音，默认静音，用户手势后才可用 ---------------- */
  const audio = { ctx: null, on: !!opts.sound }
  function ensureAudio() {
    if (!audio.on) return null
    try {
      const AC = window.AudioContext || window.webkitAudioContext
      if (!AC) return null
      if (!audio.ctx) audio.ctx = new AC()
      if (audio.ctx.state === 'suspended') audio.ctx.resume()
      return audio.ctx
    } catch {
      return null
    }
  }
  function tone(kind) {
    const ctx = ensureAudio()
    if (!ctx) return
    const now = ctx.currentTime
    function voice(type, f0, f1, t0, dur, peak) {
      const o = ctx.createOscillator()
      const g = ctx.createGain()
      o.type = type
      o.frequency.setValueAtTime(f0, now + t0)
      if (f1) o.frequency.exponentialRampToValueAtTime(f1, now + t0 + dur * 0.85)
      g.gain.setValueAtTime(0.001, now + t0)
      g.gain.linearRampToValueAtTime(peak, now + t0 + Math.min(0.03, dur * 0.2))
      g.gain.exponentialRampToValueAtTime(0.0008, now + t0 + dur)
      o.connect(g)
      g.connect(ctx.destination)
      o.start(now + t0)
      o.stop(now + t0 + dur + 0.02)
    }
    if (kind === 'shutter') voice('triangle', 540, 135, 0, 0.065, 0.14)
    else if (kind === 'tick') voice('sine', 880, 0, 0, 0.05, 0.05)
    else if (kind === 'chime') [392.0, 493.88, 587.33, 783.99].forEach((f, i) => voice('sine', f, 0, i * 0.08, 0.95, 0.055))
  }

  /* ---------------- 1. 入场：字体就绪后给 root 加 .is-ready ---------------- */
  function boot() {
    let done = false
    const add = () => { if (alive) root.classList.add('is-ready') }
    const go = () => {
      if (done) return
      done = true
      requestAnimationFrame(add)
      later(add, 80) // rAF 在后台标签、无头浏览器里可能不触发
    }
    if (document.fonts?.ready) {
      document.fonts.ready.then(() => {
        go()
        if (alive) {
          measureStageVectors()
          stages.forEach(renderStage)
        }
      })
    }
    later(go, 1200) // 字体很慢时最多等 1.2s
  }

  /* ---------------- 2. Reveal：进入视口一次，22px 上浮 + 淡入 ---------------- */
  function setupReveal() {
    const els = $$('.ps-reveal')
    if (reduced || !('IntersectionObserver' in window)) {
      els.forEach((el) => el.classList.add('is-in'))
      return
    }
    const io = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        if (en.isIntersecting) {
          en.target.classList.add('is-in')
          io.unobserve(en.target)
        }
      })
    }, { threshold: 0.14, rootMargin: '0px 0px -40px 0px' })
    els.forEach((el) => io.observe(el))
    cleanups.push(() => io.disconnect())
  }

  /* ---------------- 3. 页头与悬浮 CTA ---------------- */
  const chrome = { lastY: 0, header: null, float: null, dock: null, nights: [] }
  function setupChrome() {
    chrome.header = $('[data-ps-header]')
    chrome.float = $('[data-ps-float]')
    chrome.dock = $('[data-ps-dock]')
    chrome.nights = $$('.ps-night, [data-ps-theme="ink"]')
    chrome.lastY = window.scrollY || 0
    if (chrome.float && chrome.dock && !chrome.float.matches('a[href]:not([href^="#"])')) {
      listen(chrome.float, 'click', () => {
        chrome.dock.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' })
        const cap = $('[data-ps-capsule]', chrome.dock)
        if (cap) later(() => openCapsule(cap, true), 60)
      })
    }
  }
  function overNight(y) {
    return chrome.nights.some((night) => {
      const r = night.getBoundingClientRect()
      return r.top <= y && r.bottom >= y
    })
  }
  function updateChrome() {
    const y = window.scrollY || 0
    const d = y - chrome.lastY
    const vh = window.innerHeight
    const vw = window.innerWidth
    if (chrome.header) {
      if (y < 90) chrome.header.classList.remove('is-tucked', 'has-veil')
      else if (d > 6) chrome.header.classList.add('is-tucked')
      else if (d < -6 || !chrome.header.classList.contains('is-tucked')) {
        chrome.header.classList.remove('is-tucked')
        chrome.header.classList.add('has-veil')
      }
      chrome.header.classList.toggle('on-ink', overNight(42))
    }
    chrome.lastY = y
    if (chrome.float) {
      const probe = vw <= 680 ? vh - 42 : 38
      chrome.float.classList.toggle('is-inverted', overNight(probe))
      if (chrome.dock) chrome.float.classList.toggle('is-docked', chrome.dock.getBoundingClientRect().top < vh * 0.74)
    }
  }

  /* ---------------- 4. 滚动剧场：每个 [data-ps-stage] 的 0→1 进度用 lerp 阻尼追赶 ---------------- */
  const stages = []
  let parallax = []
  let rafOn = false
  let rafId = 0

  function stageProgress(el) {
    const r = el.getBoundingClientRect()
    const total = Math.max(1, el.offsetHeight - window.innerHeight)
    return clamp(-r.top / total, 0, 1)
  }

  // 页面可以自己把文字切成 .ps-word（React 推荐这样做）；没切的再由引擎切。中文按字、英文按词。
  function splitWords(el) {
    const ready = Array.from(el.children).filter((c) => c.classList.contains('ps-word'))
    if (ready.length) return ready
    const words = el.textContent.trim().replace(/\s+/g, ' ')
    const tokens = CJK.test(words) ? Array.from(words) : words.split(' ')
    el.setAttribute('aria-label', words)
    el.textContent = ''
    return tokens.map((w, i) => {
      const s = document.createElement('span')
      s.className = 'ps-word'
      s.setAttribute('aria-hidden', 'true')
      s.textContent = i < tokens.length - 1 && !CJK.test(w) ? `${w} ` : w
      el.appendChild(s)
      return s
    })
  }

  function setupStages() {
    $$('[data-ps-stage]').forEach((el) => {
      const st = { el, p: 0, target: 0, factor: parseFloat(el.getAttribute('data-ps-damping') || '0.14') }
      const unlit = hexToRgb(cssVar('--ps-text-unlit', '#CCC8BD'))
      const lit = hexToRgb(cssVar('--ps-text', '#141414'))

      const ill = $('[data-ps-illuminate]', el)
      if (ill) {
        const range = (ill.getAttribute('data-ps-illuminate') || '0.03,0.78').split(',').map(parseFloat)
        st.illuminate = { words: splitWords(ill), from: unlit, to: lit, a: range[0], b: range[1] }
      }

      const collage = $('.ps-collage', el)
      const isBurst = collage?.getAttribute('data-ps-burst') === 'true'
      st.collage = collage
      st.burst = isBurst

      const snaps = $$('.ps-snap', el)
      if (snaps.length) {
        st.snaps = snaps.map((s, i) => {
          const rotStr = getComputedStyle(s).getPropertyValue('--rot').trim() || '0deg'
          const rotNum = parseFloat(rotStr) || 0
          return {
            el: s,
            at: parseFloat(s.getAttribute('data-ps-at') || String(0.06 + i * 0.12)),
            dur: parseFloat(s.getAttribute('data-ps-dur') || (isBurst ? '0.28' : '0.17')),
            drift: parseFloat(s.getAttribute('data-ps-drift') || '-24'),
            spin: parseFloat(s.getAttribute('data-ps-spin') || '0'),
            fromScale: parseFloat(s.getAttribute('data-ps-from-scale') || (s.dataset.psTier === 'spark' ? '0.18' : '0.24')),
            rot: rotStr,
            rotNum,
            fromX: 0,
            fromY: 0,
          }
        })
      }

      const burstRays = $('[data-ps-burst-rays]', el)
      if (burstRays) {
        const rr = (burstRays.getAttribute('data-ps-burst-rays') || '0.24,0.48').split(',').map(parseFloat)
        st.burstRays = { el: burstRays, a: rr[0], b: rr[1] }
      }

      const xrayRoot = $('[data-ps-xray]', el)
      const a = $('[data-ps-dual="a"]', el)
      const b = $('[data-ps-dual="b"]', el)
      if (xrayRoot) {
        const X = {
          root: xrayRoot,
          stage: $('[data-ps-xray-stage]', el),
          outside: $('[data-ps-xray-outside]', el),
          inside: $('[data-ps-xray-inside]', el),
          loupe: $('[data-ps-xray-loupe]', el),
          pins: $$('.blackbox-pin', el),
          copyA: $('[data-ps-dual="copy-a"]', el),
          copyB: $('[data-ps-dual="copy-b"]', el),
          tagA: $('[data-ps-dual="tag-a"]', el),
          tagB: $('[data-ps-dual="tag-b"]', el),
          tabs: $$('[data-ps-dual-tab]', el),
          tx: 0,
          ty: 0,
          tr: 0,
          lx: 0,
          ly: 0,
          lr: 0,
          active: false,
          lastPhase: '',
          downX: 0,
          downY: 0,
          dragged: false,
        }
        st.xray = X

        const jump = (n) => {
          const top = window.scrollY + el.getBoundingClientRect().top
          const total = Math.max(1, el.offsetHeight - window.innerHeight)
          window.scrollTo({ top: top + total * n, behavior: reduced ? 'auto' : 'smooth' })
        }
        X.tabs.forEach((t) => listen(t, 'click', () => jump(t.getAttribute('data-ps-dual-tab') === '1' ? 0.88 : 0.24)))

        if (X.stage) {
          const updateLoupeTarget = (e) => {
            const rect = X.stage.getBoundingClientRect()
            if (!rect.width || !rect.height) return
            const x = clamp(e.clientX - rect.left, 0, rect.width)
            const y = clamp(e.clientY - rect.top - (e.pointerType === 'touch' ? 36 : 0), 0, rect.height)
            X.tx = x
            X.ty = y
            X.tr = clamp(rect.width * 0.19, 72, 118)
            X.active = true
            if (X.lr < 1) {
              X.lx = x
              X.ly = y
            }
            kick()
          }
          const clearLoupe = () => {
            if (!X.active && X.tr === 0) return
            X.active = false
            X.tr = 0
            kick()
          }
          listen(X.stage, 'pointerenter', (e) => {
            if (!reduced && st.p < 0.44 && e.pointerType !== 'touch') updateLoupeTarget(e)
          })
          listen(X.stage, 'pointerdown', (e) => {
            X.downX = e.clientX
            X.downY = e.clientY
            X.dragged = false
            if (!reduced && e.pointerType === 'touch' && st.p < 0.44) updateLoupeTarget(e)
          })
          listen(X.stage, 'pointermove', (e) => {
            if (e.buttons > 0 || e.pointerType === 'touch') {
              if (Math.hypot(e.clientX - X.downX, e.clientY - X.downY) > 10) X.dragged = true
            }
            if (reduced || st.p >= 0.44) {
              clearLoupe()
              return
            }
            if (e.pointerType !== 'touch' || e.buttons > 0) updateLoupeTarget(e)
          })
          listen(X.stage, 'pointerleave', clearLoupe)
          listen(X.stage, 'pointercancel', clearLoupe)
          listen(X.stage, 'pointerup', (e) => {
            if (e.pointerType !== 'mouse') clearLoupe()
          })
          listen(X.stage, 'click', (e) => {
            if (st.p < 0.44 && !X.dragged && !e.target.closest('button')) jump(0.88)
          })
        }
      } else if (a && b) {
        st.dual = {
          a, b,
          copyA: $('[data-ps-dual="copy-a"]', el), copyB: $('[data-ps-dual="copy-b"]', el),
          tagA: $('[data-ps-dual="tag-a"]', el), tagB: $('[data-ps-dual="tag-b"]', el),
          tabs: $$('[data-ps-dual-tab]', el),
        }
        // 点击切换 = 平滑滚到对应进度，点击和滚动永不打架
        const jump = (n) => {
          const top = window.scrollY + el.getBoundingClientRect().top
          const total = Math.max(1, el.offsetHeight - window.innerHeight)
          window.scrollTo({ top: top + total * n, behavior: reduced ? 'auto' : 'smooth' })
        }
        st.dual.tabs.forEach((t) => listen(t, 'click', () => jump(t.getAttribute('data-ps-dual-tab') === '1' ? 0.86 : 0.24)))
        listen(a, 'click', () => jump(0.24))
        listen(b, 'click', () => jump(stageProgress(el) < 0.55 ? 0.86 : 0.24))
      }

      const deck = $('[data-ps-deck]', el)
      if (deck) {
        const dr = (deck.getAttribute('data-ps-deck') || '0.08,0.86').split(',').map(parseFloat)
        const cards = $$('.ps-deck-card', deck)
        st.deck = {
          cards, caps: $$('[data-ps-deck-caption]', el), a: dr[0], b: dr[1],
          rots: cards.map((c) => getComputedStyle(c).getPropertyValue('--rot').trim() || '0deg'),
        }
      }

      const zoom = $('[data-ps-zoom]', el)
      if (zoom) {
        const zr = (zoom.getAttribute('data-ps-zoom') || '0.12,0.66').split(',').map(parseFloat)
        st.zoom = { el: zoom, img: $('img', zoom), lead: $('[data-ps-zoom-lead]', el), text: $('[data-ps-zoom-text]', el), a: zr[0], b: zr[1] }
      }

      const lines = $$('[data-ps-step]', el)
      if (lines.length) {
        const sr = (el.getAttribute('data-ps-steps') || '0.06,0.9').split(',').map(parseFloat)
        st.steps = { lines, media: $$('[data-ps-step-media]', el), index: $('[data-ps-step-index]', el), a: sr[0], b: sr[1], from: unlit, to: lit }
      }

      // 分镜节拍只用于调试 HUD 与胶片条标注，让分镜写在代码里
      st.name = el.getAttribute('data-ps-name') || `stage ${stages.length + 1}`
      st.beats = (el.getAttribute('data-ps-beats') || '').split(',').map((s) => {
        const m = s.trim().match(/^(.+?):\s*([\d.]+)\s*-\s*([\d.]+)$/)
        return m ? { name: m[1].trim(), a: parseFloat(m[2]), b: parseFloat(m[3]) } : null
      }).filter(Boolean)
      stages.push(st)
    })
    parallax = $$('img[data-ps-parallax]').map((img) => ({ img, p: 0, target: 0 }))
  }

  function renderStage(st) {
    const p = st.p
    const vw = window.innerWidth
    const vh = window.innerHeight
    const compact = vw <= 960

    if (st.illuminate) {
      const I = st.illuminate
      const n = I.words.length
      const wave = smoothstep(I.a, I.b, p) * (n + 2.2)
      for (let i = 0; i < n; i++) {
        const k = reduced ? 1 : clamp(wave - i, 0, 1)
        I.words[i].style.color = mix(I.from, I.to, k)
      }
    }

    if (st.snaps) st.snaps.forEach((s) => {
      if (st.burst) {
        if (reduced) {
          s.el.style.visibility = 'visible'
          s.el.style.opacity = '1'
          s.el.style.transform = `translate3d(0,0,0) scale(1) rotate(${s.rot})`
          return
        }
        const t = clamp((p - s.at) / s.dur, 0, 1)
        const k = easeBurst(t)
        const op = smoothstep(0, 0.34, t)
        const drift = p > s.at ? (p - s.at) * s.drift : 0
        const tx = lerp(s.fromX, 0, k)
        const ty = lerp(s.fromY, 0, k) + drift
        const sc = lerp(s.fromScale, 1, k)
        const deg = lerp(s.rotNum + s.spin, s.rotNum, k)
        s.el.style.visibility = op <= 0.001 ? 'hidden' : 'visible'
        s.el.style.opacity = op.toFixed(3)
        s.el.style.transform = `translate3d(${tx.toFixed(1)}px,${ty.toFixed(1)}px,0) scale(${sc.toFixed(3)}) rotate(${deg.toFixed(2)}deg)`
        return
      }
      const lp = reduced ? 1 : smoothstep(s.at, s.at + s.dur, p)
      const drift = reduced ? 0 : (p - s.at) * s.drift
      s.el.style.opacity = lp.toFixed(3)
      s.el.style.transform = `translate3d(0,${(lerp(28, 0, lp) + drift).toFixed(1)}px,0) scale(${lerp(0.74, 1, lp).toFixed(3)}) rotate(${s.rot})`
    })

    if (st.burstRays) {
      const R = st.burstRays
      if (reduced) {
        R.el.style.opacity = '0'
      } else {
        const t = clamp((p - R.a) / (R.b - R.a), 0, 1)
        const k = easeBurst(t)
        const op = smoothstep(0, 0.18, t) * (1 - smoothstep(0.45, 1, t)) * 0.42
        const sc = lerp(0.46, 1.24, k)
        R.el.style.opacity = op.toFixed(3)
        R.el.style.transform = `translate3d(-50%,-50%,0) scale(${sc.toFixed(3)})`
      }
    }

    if (st.xray) {
      const X = st.xray
      if (p >= 0.44 && (X.active || X.tr > 0)) {
        X.active = false
        X.tr = 0
      }
      const enterT = smoothstep(0, 0.18, p)
      const revealT = reduced ? (p >= 0.5 ? 1 : 0) : smoothstep(0.38, 0.76, p)
      X.tabs.forEach((t) => t.setAttribute('aria-selected', String((t.getAttribute('data-ps-dual-tab') === '1') === (revealT >= 0.5))))

      const phase = revealT >= 0.92 ? 'open' : (revealT > 0.04 ? 'opening' : 'closed')
      if (phase !== X.lastPhase) {
        X.lastPhase = phase
        if (X.stage) X.stage.dataset.xrayPhase = phase
        X.root.dispatchEvent(new CustomEvent('ps:xray-phase', { detail: { phase } }))
      }

      if (X.stage) {
        if (reduced) {
          X.stage.style.opacity = '1'
          X.stage.style.transform = 'none'
        } else {
          X.stage.style.opacity = lerp(0.4, 1, enterT).toFixed(3)
          X.stage.style.transform = `translate3d(0,${lerp(28, 0, enterT).toFixed(1)}px,0) scale(${lerp(0.93, 1, enterT).toFixed(3)})`
        }

        const w = X.stage.clientWidth || 560
        const h = X.stage.clientHeight || 420
        const cx = w * 0.5
        const cy = h * 0.56
        const maxR = Math.hypot(w * 0.58, h * 0.62) + 48

        if (X.outside && X.inside) {
          if (reduced || revealT >= 0.995) {
            X.outside.style.opacity = revealT >= 0.5 ? '0' : '1'
            X.inside.style.opacity = revealT >= 0.5 ? '1' : '0'
            X.inside.style.clipPath = 'none'
            X.inside.style.background = 'transparent'
            if (X.loupe) X.loupe.style.opacity = '0'
          } else if (revealT <= 0.005 && X.lr <= 0.5) {
            X.outside.style.opacity = '1'
            X.inside.style.opacity = '0'
            X.inside.style.clipPath = 'circle(0px at 50% 56%)'
            X.inside.style.background = 'var(--ps-paper)'
            if (X.loupe) X.loupe.style.opacity = '0'
          } else {
            const openEase = revealT * revealT * (3 - 2 * revealT)
            const rx = X.lr > 0.5 ? lerp(X.lx, cx, smoothstep(0, 0.45, revealT)) : cx
            const ry = X.lr > 0.5 ? lerp(X.ly, cy, smoothstep(0, 0.45, revealT)) : cy
            const r = lerp(X.lr, maxR, openEase)
            X.outside.style.opacity = (1 - smoothstep(0.84, 0.995, revealT)).toFixed(3)
            X.inside.style.opacity = '1'
            X.inside.style.background = 'var(--ps-paper)'
            X.inside.style.clipPath = `circle(${r.toFixed(1)}px at ${rx.toFixed(1)}px ${ry.toFixed(1)}px)`
            if (X.loupe) {
              const ringOp = revealT <= 0.005
                ? clamp(X.lr / 36, 0, 1)
                : smoothstep(0, 0.08, revealT) * (1 - smoothstep(0.58, 0.88, revealT))
              X.loupe.dataset.mode = revealT > 0.01 ? 'scroll' : 'peek'
              X.loupe.style.opacity = ringOp.toFixed(3)
              X.loupe.style.width = `${(r * 2).toFixed(1)}px`
              X.loupe.style.height = `${(r * 2).toFixed(1)}px`
              X.loupe.style.transform = `translate3d(${(rx - r).toFixed(1)}px,${(ry - r).toFixed(1)}px,0)`
            }
          }
        }
      }

      X.pins.forEach((pin, i) => {
        const k = reduced ? Number(phase === 'open') : smoothstep(0.72 + i * 0.035, 0.82 + i * 0.035, p)
        pin.style.opacity = k.toFixed(3)
        pin.style.transform = `translate3d(-50%,-50%,0) scale(${lerp(0.72, 1, k).toFixed(3)})`
      })

      if (X.tagA) X.tagA.style.opacity = (reduced ? Number(p < 0.5) : 1 - smoothstep(0.32, 0.46, p)).toFixed(2)
      if (X.tagB) X.tagB.style.opacity = (reduced ? Number(p >= 0.5) : smoothstep(0.68, 0.80, p)).toFixed(2)
      if (X.copyA) {
        const ca = reduced ? Number(p < 0.5) : smoothstep(0.08, 0.20, p) * (1 - smoothstep(0.34, 0.42, p))
        X.copyA.style.opacity = ca.toFixed(3)
        X.copyA.style.translate = `0 ${lerp(14, 0, ca).toFixed(1)}px`
        X.copyA.style.pointerEvents = ca > 0.5 ? 'auto' : 'none'
      }
      if (X.copyB) {
        const cb = reduced ? Number(p >= 0.5) : smoothstep(0.72, 0.84, p)
        X.copyB.style.opacity = cb.toFixed(3)
        X.copyB.style.translate = `0 ${lerp(14, 0, cb).toFixed(1)}px`
        X.copyB.style.pointerEvents = cb > 0.5 ? 'auto' : 'none'
      }
    }

    if (st.dual) {
      const D = st.dual
      const enterT = smoothstep(0, 0.2, p)
      const morphT = smoothstep(0.4, 0.78, p)
      const arc = reduced ? 0 : Math.sin(morphT * Math.PI) * -20 // 沿微弧交错，像在灯箱上挪照片
      D.tabs.forEach((t) => t.setAttribute('aria-selected', String((t.getAttribute('data-ps-dual-tab') === '1') === (morphT >= 0.5))))

      const cornerX = compact ? -vw * 0.26 : -vw * 0.37
      const cornerY = compact ? -vh * 0.25 : -vh * 0.23
      const cornerS = compact ? 0.28 : 0.25
      const ax = lerp(0, cornerX, morphT)
      const ay = lerp(lerp(Math.min(80, vh * 0.12), 0, enterT), cornerY, morphT) + arc * 0.6
      const as = lerp(lerp(0.78, 1, enterT), cornerS, morphT)
      D.a.style.transform = `translate3d(${ax.toFixed(1)}px,${ay.toFixed(1)}px,0) scale(${as.toFixed(3)})`
      D.a.style.opacity = lerp(0.45, 1, enterT).toFixed(3)
      D.a.style.zIndex = morphT < 0.5 ? 4 : 3

      const px = compact ? vw * 0.25 : vw * 0.33
      const py = compact ? -vh * 0.22 : vh * 0.04
      const ps = compact ? 0.3 : 0.28
      const bx = lerp(px, compact ? 0 : -vw * 0.025, morphT)
      const by = lerp(py, compact ? -24 : 0, morphT) - arc * 0.5
      const bs = lerp(ps, 1, morphT)
      D.b.style.transform = `translate3d(${bx.toFixed(1)}px,${by.toFixed(1)}px,0) scale(${bs.toFixed(3)})`
      D.b.style.opacity = (lerp(0.9, 1, morphT) * smoothstep(0.05, 0.22, p)).toFixed(3)
      D.b.style.zIndex = morphT < 0.5 ? 3 : 4

      if (D.tagA) D.tagA.style.opacity = (1 - smoothstep(0.32, 0.52, p)).toFixed(2) // 缩成小图时角标先消失
      if (D.tagB) D.tagB.style.opacity = smoothstep(0.58, 0.78, morphT).toFixed(2) // 放大到主舞台后再出现
      if (D.copyA) {
        const ca = smoothstep(0.07, 0.2, p) * (1 - smoothstep(0.35, 0.4, p))
        D.copyA.style.opacity = ca.toFixed(3)
        D.copyA.style.transform = `translate3d(0,${lerp(14, 0, ca).toFixed(1)}px,0)`
      }
      if (D.copyB) {
        const cb = reduced ? Number(p >= 0.78) : smoothstep(0.78, 0.85, p)
        D.copyB.style.opacity = cb.toFixed(3)
      }
    }

    if (st.deck) {
      const K = st.deck
      const n = K.cards.length
      const seg = (K.b - K.a) / Math.max(1, n - 1)
      const ts = []
      let turned = 0
      for (let t = 0; t < n - 1; t++) {
        ts[t] = smoothstep(K.a + t * seg, K.a + t * seg + seg * 0.7, p) // 前 70% 掀走，后 30% 停顿
        turned += ts[t]
      }
      K.cards.forEach((c, i) => {
        const leave = i < n - 1 ? ts[i] : 0
        const depth = Math.max(0, i - turned)
        const d = Math.min(depth, 3)
        const ty = leave > 0 ? `${lerp(0, -118, leave)}%` : `${d * 14}px`
        const rot = `calc(${K.rots[i]} + ${(leave * -7).toFixed(2)}deg)`
        c.style.transform = `translate3d(0,${ty},0) scale(${(1 - 0.035 * d).toFixed(3)}) rotate(${rot})`
        c.style.opacity = (depth > 3 ? 0 : 1 - smoothstep(0.55, 1, leave)).toFixed(3)
        c.style.zIndex = String(n - i)
      })
      K.caps.forEach((cap, i) => {
        // 文字交接先走后来：上一句在这一拍前 45% 淡出，下一句在后 45% 淡入
        const inPart = i === 0 ? 1 : smoothstep(0.55, 1, ts[i - 1])
        const outPart = i < n - 1 ? 1 - smoothstep(0, 0.45, ts[i]) : 1
        const w = inPart * outPart
        cap.style.opacity = w.toFixed(3)
        cap.style.transform = `translate3d(0,${lerp(12, 0, w).toFixed(1)}px,0)`
      })
    }

    if (st.zoom) {
      const Z = st.zoom
      const zt = smoothstep(Z.a, Z.b, p)
      const iy = compact ? 26 : 20
      const ix = compact ? 10 : 30
      Z.el.style.clipPath = `inset(${lerp(iy, 0, zt).toFixed(2)}% ${lerp(ix, 0, zt).toFixed(2)}% round ${lerp(18, 0, zt).toFixed(1)}px)`
      if (Z.img) Z.img.style.transform = `scale(${lerp(1.18, 1, zt).toFixed(4)})`
      Z.el.style.setProperty('--ps-scrim', smoothstep(Z.b - 0.08, Z.b + 0.1, p).toFixed(3))
      if (Z.lead) {
        const lo = 1 - smoothstep(Z.a, Z.a + 0.14, p)
        Z.lead.style.opacity = lo.toFixed(3)
        Z.lead.style.transform = `translate3d(0,${lerp(0, -18, 1 - lo).toFixed(1)}px,0)`
      }
      if (Z.text) {
        const to = smoothstep(Z.b, Z.b + 0.12, p)
        Z.text.style.opacity = to.toFixed(3)
        Z.text.style.transform = `translate3d(0,${lerp(16, 0, to).toFixed(1)}px,0)`
      }
    }

    if (st.steps) {
      const S = st.steps
      const m = S.lines.length
      const f = clamp((p - S.a) / ((S.b - S.a) / m), 0, m - 0.0001)
      const litLevels = S.lines.map((_, i) => {
        const on = i === 0 ? 1 : smoothstep(i - 0.15, i + 0.15, f)
        const off = i === m - 1 ? 0 : smoothstep(i + 0.85, i + 1.15, f)
        return on * (1 - off)
      })
      S.lines.forEach((ln, i) => {
        const k = reduced ? (Math.floor(f) === i ? 1 : 0) : litLevels[i]
        ln.style.color = mix(S.from, S.to, k)
        ln.setAttribute('aria-current', k > 0.5 ? 'step' : 'false')
      })
      S.media.forEach((md, i) => {
        const k = litLevels[i] || 0
        md.style.opacity = k.toFixed(3)
        md.style.transform = `scale(${lerp(1.05, 1, k).toFixed(4)})`
      })
      if (S.index) S.index.textContent = `${String(Math.floor(f) + 1).padStart(2, '0')} / ${String(m).padStart(2, '0')}`
    }
  }

  /* 调试 HUD：网址带 ?ps-debug 或 mountStory(root, { debug: true }) */
  let hud = null
  function beatAt(st) {
    const beat = st.beats.find((b) => st.p >= b.a && st.p <= b.b)
    return beat ? beat.name : ''
  }
  function renderHud() {
    if (!hud) return
    const vh = window.innerHeight
    const rows = []
    stages.forEach((st) => {
      const r = st.el.getBoundingClientRect()
      if (r.bottom < 0 || r.top > vh) return
      const bar = st.beats.map((b) => `<i style="left:${b.a * 100}%;width:${(b.b - b.a) * 100}%" title="${b.name}"></i>`).join('')
      rows.push(`<div><b>${st.name}</b> ${Math.round(st.p * 100)}%${beatAt(st) ? ` · ${beatAt(st)}` : ''}<span class="ps-hud-bar">${bar}<em style="left:${st.p * 100}%"></em></span></div>`)
    })
    hud.innerHTML = rows.join('') || '<div>no stage in view</div>'
  }
  function setupHud(on) {
    if (!on) return
    hud = document.createElement('div')
    hud.className = 'ps-hud'
    hud.setAttribute('aria-hidden', 'true')
    root.appendChild(hud)
    cleanups.push(() => hud.remove())
  }

  function renderParallax(o) {
    o.img.style.transform = `scale(${lerp(1.055, 1, clamp(o.p, 0, 1)).toFixed(4)})`
  }
  function targets() {
    stages.forEach((st) => { st.target = stageProgress(st.el) })
    const vh = window.innerHeight
    parallax.forEach((o) => { o.target = clamp(1 - o.img.parentElement.getBoundingClientRect().top / vh, 0, 1.2) })
  }
  function step() {
    if (!alive) return
    targets()
    let moving = false
    stages.forEach((st) => {
      const d = st.target - st.p
      st.p = reduced ? st.target : st.p + d * st.factor
      if (Math.abs(d) > 0.0006) moving = true
      else st.p = st.target

      if (st.xray && !reduced) {
        const X = st.xray
        if (st.p >= 0.44 && (X.active || X.tr > 0)) {
          X.active = false
          X.tr = 0
        }
        const dr = X.tr - X.lr
        const dx = X.tx - X.lx
        const dy = X.ty - X.ly
        X.lr += dr * 0.24
        X.lx += dx * 0.24
        X.ly += dy * 0.24
        if (Math.abs(dr) > 0.25 || (X.lr > 0.5 && (Math.abs(dx) > 0.25 || Math.abs(dy) > 0.25))) {
          moving = true
        } else {
          X.lr = X.tr
          X.lx = X.tx
          X.ly = X.ty
        }
      }

      renderStage(st)
    })
    parallax.forEach((o) => {
      const d = o.target - o.p
      o.p = reduced ? o.target : o.p + d * 0.16
      if (Math.abs(d) > 0.0006) moving = true
      else o.p = o.target
      if (!reduced) renderParallax(o)
    })
    renderHud()
    if (moving && !reduced) rafId = requestAnimationFrame(step)
    else rafOn = false // 静止即休眠
  }
  function kick() {
    if (!rafOn) {
      rafOn = true
      rafId = requestAnimationFrame(step)
    }
  }
  function measureStageVectors() {
    stages.forEach((st) => {
      if (!st.burst || !st.collage || !st.snaps) return
      const cw = st.collage.clientWidth
      const ch = st.collage.clientHeight
      if (!cw || !ch) return
      const cx = cw * 0.5
      const cy = ch * 0.5
      const originFactor = 0.84
      st.snaps.forEach((s) => {
        const w = s.el.offsetWidth
        const h = s.el.offsetHeight
        if (!w && !h) {
          s.fromX = 0
          s.fromY = 0
          return
        }
        const ix = s.el.offsetLeft + w * 0.5
        const iy = s.el.offsetTop + h * 0.5
        s.fromX = (cx - ix) * originFactor
        s.fromY = (cy - iy) * originFactor
      })
    })
  }
  function syncNow() {
    measureStageVectors()
    targets()
    stages.forEach((st) => { st.p = st.target; renderStage(st) })
    parallax.forEach((o) => { o.p = o.target; if (!reduced) renderParallax(o) })
    renderHud()
  }

  /* ---------------- 5. 胶囊表单：按钮 → 输入框 → 完成，三态同一容器 ---------------- */
  function openCapsule(cap, focus) {
    cap.classList.remove('is-done')
    cap.classList.add('is-expanded')
    const input = $('input', cap)
    if (focus && input) later(() => input.focus(), 120)
  }
  function setupCapsules() {
    $$('[data-ps-capsule]').forEach((cap) => {
      const trigger = $('.ps-capsule-trigger', cap)
      const form = $('form', cap)
      const input = $('input', cap)
      const err = $('[data-ps-capsule-error]', cap.closest('[data-ps-dock]') || root)
      const msg = $('[data-ps-capsule-msg]', cap)
      const reset = $('[data-ps-capsule-reset]', cap)
      if (trigger) listen(trigger, 'click', () => openCapsule(cap, true))
      if (reset) listen(reset, 'click', () => openCapsule(cap, true))
      if (form) listen(form, 'submit', (e) => {
        e.preventDefault()
        const v = (input?.value || '').trim()
        const ok = input?.type === 'email' ? /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) : v.length > 0
        if (!ok) {
          if (err) err.textContent = cap.getAttribute('data-ps-capsule-invalid') || labels.invalid
          input?.focus()
          return
        }
        if (err) err.textContent = ''
        if (msg) msg.textContent = (cap.getAttribute('data-ps-capsule-thanks') || labels.thanks).replace('{v}', v)
        cap.classList.remove('is-expanded')
        cap.classList.add('is-done')
        if (input) input.value = ''
        tone('chime')
        cap.dispatchEvent(new CustomEvent('ps:submit', { bubbles: true, detail: { value: v } }))
      })
    })
  }

  /* ---------------- 6. 分镜短片：慢推镜 + 快门闪光 + 交叉溶解微尘 + 取景框四角 ---------------- */
  const films = []
  function setupFilms() {
    $$('[data-ps-film]').forEach((card) => {
      const isIllustration = card.hasAttribute('data-illustration')
      const paperStage = card.hasAttribute('data-paper-stage')
      const canvas = $('canvas', card)
      const ctx = canvas.getContext('2d')
      const frames = $$('[data-ps-film-frame]', card).map((img) => ({
        img, label: img.getAttribute('data-label') || '', dur: parseFloat(img.getAttribute('data-dur') || '4'),
      }))
      if (!frames.length) return
      const total = frames.reduce((s, f) => s + f.dur, 0)
      const f = { open: false, playing: false, t: 0, last: 0, raf: 0, chapter: -1 }
      films.push(f)
      const playBtn = $('[data-ps-film-play]', card)
      const soundBtn = $('[data-ps-film-sound]', card)
      const scrub = $('[data-ps-film-scrub]', card)
      const timeEl = $('[data-ps-film-time]', card)
      const labelEl = $('[data-ps-film-label]', card)
      const fmt = (s) => {
        s = Math.floor(s)
        return `${Math.floor(s / 60)}:${s % 60 < 10 ? '0' : ''}${s % 60}`
      }

      function size() {
        const r = canvas.getBoundingClientRect()
        const dpr = Math.min(window.devicePixelRatio || 1, 2)
        canvas.width = Math.max(320, Math.floor(r.width * dpr))
        canvas.height = Math.max(180, Math.floor(r.height * dpr))
      }
      function cover(img, x, y, w, h, r, zoom) {
        if (!img.complete || !img.naturalWidth) return
        ctx.save()
        ctx.beginPath()
        if (ctx.roundRect) ctx.roundRect(x, y, w, h, r)
        else ctx.rect(x, y, w, h)
        ctx.clip()
        if (paperStage) {
          ctx.shadowColor = 'rgba(20, 20, 20, .14)'
          ctx.shadowBlur = 20
          ctx.shadowOffsetY = 10
        }
        const ir = img.naturalWidth / img.naturalHeight
        let dw = w
        let dh = h
        if (ir > w / h) dw = h * ir
        else dh = w / ir
        dw *= zoom
        dh *= zoom
        ctx.drawImage(img, x - (dw - w) / 2, y - (dh - h) / 2, dw, dh)
        ctx.restore()
      }
      function draw() {
        const w = canvas.width
        const h = canvas.height
        const t = f.t
        let acc = 0
        let idx = 0
        for (let i = 0; i < frames.length; i++) {
          if (t < acc + frames[i].dur) { idx = i; break }
          acc += frames[i].dur
          idx = i
        }
        const local = clamp((t - acc) / frames[idx].dur, 0, 1)
        if (idx !== f.chapter) {
          f.chapter = idx
          tone(idx === frames.length - 1 ? 'chime' : 'shutter')
          if (labelEl) labelEl.textContent = frames[idx].label
        }

        const g = ctx.createRadialGradient(w * 0.5, h * 0.45, w * 0.05, w * 0.5, h * 0.5, w * 0.72)
        if (paperStage) {
          g.addColorStop(0, '#F5F3EB')
          g.addColorStop(1, '#EFECE2')
        } else {
          g.addColorStop(0, '#22241F')
          g.addColorStop(1, '#10100F')
        }
        ctx.fillStyle = g
        ctx.fillRect(0, 0, w, h)

        const full = idx === 0 // 第一镜满幅，其余镜头放进取景框
        const bw = full ? w : w * 0.68
        const bh = full ? h : h * 0.7
        const bx = (w - bw) / 2
        const by = (h - bh) / 2
        cover(frames[idx].img, bx, by, bw, bh, full ? 0 : 22, lerp(1.02, 1.1, local))

        const next = frames[idx + 1]
        const xf = smoothstep(0.78, 1, local)
        if (next && xf > 0.01) {
          ctx.save()
          ctx.globalAlpha = xf
          const nw = w * 0.68
          const nh = h * 0.7
          cover(next.img, (w - nw) / 2, (h - nh) / 2, nw, nh, 22, lerp(1.04, 1.02, xf))
          ctx.restore()
          const alpha = Math.sin(xf * Math.PI) * 0.65 // 纸面舞台为浅墨尘点，暗舞台为金色微尘
          for (let p = 0; p < 14; p++) {
            const ang = p * 0.9 + t * 1.1
            const rad = (0.12 + (p % 5) * 0.06) * nw
            ctx.fillStyle = paperStage
              ? `rgba(20,20,20,${(alpha * 0.25).toFixed(2)})`
              : `rgba(245,226,148,${alpha.toFixed(2)})`
            ctx.beginPath()
            ctx.arc(w / 2 + Math.cos(ang) * rad, h / 2 + Math.sin(ang * 1.3) * rad * 0.55, 2.6 + (p % 3), 0, Math.PI * 2)
            ctx.fill()
          }
        }
        const flash = Math.sin(clamp(local / 0.12, 0, 1) * Math.PI) // 每镜开头的快门闪光
        if (flash > 0.05 && !reduced) {
          ctx.fillStyle = paperStage
            ? `rgba(250,248,240,${(flash * 0.22).toFixed(3)})`
            : `rgba(245,243,235,${(flash * 0.22).toFixed(3)})`
          ctx.fillRect(0, 0, w, h)
          ctx.strokeStyle = paperStage
            ? `rgba(20,20,20,${(flash * 0.28).toFixed(3)})`
            : `rgba(245,243,235,${(flash * 0.7).toFixed(3)})`
          ctx.lineWidth = 2.5
          ctx.beginPath()
          ctx.arc(w / 2, h / 2, Math.min(w, h) * (0.16 + (1 - flash) * 0.22), 0, Math.PI * 2)
          ctx.stroke()
        }
        if (!full) { // 取景框四角
          ctx.strokeStyle = paperStage
            ? 'rgba(20, 20, 20, .38)'
            : (isIllustration ? 'rgba(20, 20, 20, .42)' : 'rgba(245,243,235,.78)')
          ctx.lineWidth = 2.2
          const m = 18
          const L = 22
          ;[[bx + m, by + m, 1, 1], [bx + bw - m, by + m, -1, 1], [bx + m, by + bh - m, 1, -1], [bx + bw - m, by + bh - m, -1, -1]].forEach((c) => {
            ctx.beginPath()
            ctx.moveTo(c[0], c[1] + c[3] * L)
            ctx.lineTo(c[0], c[1])
            ctx.lineTo(c[0] + c[2] * L, c[1])
            ctx.stroke()
          })
        }
        if (scrub) scrub.value = String(Math.round((t / total) * 1000))
        if (timeEl) timeEl.textContent = `${fmt(t)} / ${fmt(total)}`
      }
      function loop(ts) {
        if (!f.open || !f.playing || !alive) return
        if (!f.last) f.last = ts
        const dt = Math.min(0.1, (ts - f.last) / 1000)
        f.last = ts
        f.t += dt
        if (f.t >= total) { f.t = 0; f.chapter = -1 }
        draw()
        f.raf = requestAnimationFrame(loop)
      }
      function setPlaying(playing) {
        f.playing = playing
        f.last = 0
        cancelAnimationFrame(f.raf)
        f.raf = playing ? requestAnimationFrame(loop) : 0
        if (playBtn) playBtn.textContent = playing ? labels.pause : labels.play
      }
      function resizeFrame() {
        if (!f.open) return
        size()
        if (!f.playing) draw()
      }
      function open() {
        audio.on = card.getAttribute('data-ps-sound') !== 'off'
        ensureAudio()
        f.open = true
        f.chapter = -1
        card.classList.add('is-expanded')
        if (soundBtn) soundBtn.textContent = audio.on ? labels.soundOn : labels.soundOff
        later(resizeFrame, 60)
        setPlaying(true)
        const closeBtn = $('[data-ps-film-close]', card)
        if (closeBtn) later(() => closeBtn.focus(), 80)
      }
      function close() {
        f.open = false
        setPlaying(false)
        card.classList.remove('is-expanded')
        // 封面要 .45s 才从 visibility:hidden 淡回来，立刻 focus 会落空；等它回来再把焦点还给播放钮
        const openBtn = $('[data-ps-film-open]', card)
        openBtn?.focus()
        later(() => { if (document.activeElement !== openBtn) openBtn?.focus() }, 480)
      }
      card._psClose = close
      cleanups.push(() => { delete card._psClose })
      const openBtn = $('[data-ps-film-open]', card)
      const closeBtn = $('[data-ps-film-close]', card)
      if (openBtn) listen(openBtn, 'click', open)
      if (closeBtn) listen(closeBtn, 'click', close)
      if (playBtn) listen(playBtn, 'click', () => setPlaying(!f.playing))
      if (soundBtn) listen(soundBtn, 'click', () => {
        audio.on = !audio.on
        if (audio.on) ensureAudio()
        soundBtn.textContent = audio.on ? labels.soundOn : labels.soundOff
      })
      if (scrub) listen(scrub, 'input', () => {
        f.t = (parseFloat(scrub.value) / 1000) * total
        f.chapter = -2
        draw()
      })
      frames.forEach(({ img }) => listen(img, 'load', () => {
        if (f.open && !f.playing) draw()
      }))
      listen(window, 'resize', resizeFrame)
    })
  }

  /* ---------------- 7. 手绘画板：笔速越快线越细，二次曲线过中点 ---------------- */
  function setupSketches() {
    $$('[data-ps-sketch]').forEach((stage) => {
      const canvas = $('canvas', stage)
      const ctx = canvas.getContext('2d')
      const prompt = $('.ps-sketch-prompt', stage)
      const tools = $('.ps-sketch-tools', stage)
      const swatches = $$('[data-ps-swatch]', stage)
      const s = { color: '#141414', strokes: [], cur: null }
      if (swatches[0]) s.color = getComputedStyle(swatches[0]).getPropertyValue('--c').trim() || s.color

      function redraw() {
        const r = stage.getBoundingClientRect()
        ctx.clearRect(0, 0, r.width, r.height)
        ctx.lineCap = 'round'
        ctx.lineJoin = 'round'
        s.strokes.forEach((st) => {
          const p = st.pts
          ctx.strokeStyle = ctx.fillStyle = st.color
          if (p.length === 1) {
            ctx.beginPath()
            ctx.arc(p[0].x, p[0].y, 2, 0, Math.PI * 2)
            ctx.fill()
            return
          }
          for (let i = 1; i < p.length; i++) {
            const a = p[i - 1]
            const b = p[i]
            const mx = (a.x + b.x) / 2
            const my = (a.y + b.y) / 2
            ctx.lineWidth = b.w
            ctx.beginPath()
            if (i === 1) {
              ctx.moveTo(a.x, a.y)
              ctx.lineTo(mx, my)
            } else {
              ctx.moveTo((p[i - 2].x + a.x) / 2, (p[i - 2].y + a.y) / 2)
              ctx.quadraticCurveTo(a.x, a.y, mx, my)
            }
            ctx.stroke()
          }
        })
      }
      function size() {
        const r = stage.getBoundingClientRect()
        const dpr = Math.min(window.devicePixelRatio || 1, 2)
        canvas.width = Math.floor(r.width * dpr)
        canvas.height = Math.floor(r.height * dpr)
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
        redraw()
      }
      function ui() {
        const has = s.strokes.length > 0
        prompt?.classList.toggle('is-hidden', has)
        tools?.classList.toggle('is-visible', has)
      }
      const pt = (e) => {
        const r = canvas.getBoundingClientRect()
        return { x: e.clientX - r.left, y: e.clientY - r.top, t: performance.now(), w: 3.6 }
      }
      listen(canvas, 'pointerdown', (e) => {
        if (e.button) return
        canvas.setPointerCapture(e.pointerId)
        s.cur = { color: s.color, pts: [pt(e)] }
        s.strokes.push(s.cur)
        ui()
        redraw()
      })
      listen(canvas, 'pointermove', (e) => {
        if (!s.cur) return
        const q = pt(e)
        const prev = s.cur.pts[s.cur.pts.length - 1]
        const dx = q.x - prev.x
        const dy = q.y - prev.y
        const d2 = dx * dx + dy * dy
        if (d2 < 2.2) return
        const v = Math.sqrt(d2) / Math.max(4, q.t - prev.t)
        q.w = lerp(prev.w, clamp(4.2 - v * 0.85, 2.1, 4.4), 0.35)
        s.cur.pts.push(q)
        redraw()
      })
      ;['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) => listen(canvas, ev, () => { s.cur = null }))
      swatches.forEach((b) => {
        b.setAttribute('role', 'radio')
        b.setAttribute('aria-checked', String(b === swatches[0]))
        listen(b, 'click', () => {
          s.color = getComputedStyle(b).getPropertyValue('--c').trim()
          swatches.forEach((x) => x.setAttribute('aria-checked', String(x === b)))
        })
      })
      const undo = () => { s.strokes.pop(); redraw(); ui() }
      const undoBtn = $('[data-ps-undo]', stage)
      const clearBtn = $('[data-ps-clear]', stage)
      const saveBtn = $('[data-ps-download]', stage)
      if (undoBtn) listen(undoBtn, 'click', undo)
      if (clearBtn) listen(clearBtn, 'click', () => { s.strokes = []; redraw(); ui() })
      if (saveBtn) listen(saveBtn, 'click', () => {
        const out = document.createElement('canvas') // 导出时垫上纸色，免得透明底
        out.width = canvas.width
        out.height = canvas.height
        const o = out.getContext('2d')
        o.fillStyle = cssVar('--ps-paper', '#F5F3EB')
        o.fillRect(0, 0, out.width, out.height)
        o.drawImage(canvas, 0, 0)
        const a = document.createElement('a')
        a.href = out.toDataURL('image/png')
        a.download = opts.sketchFileName || 'sketch.png'
        a.click()
      })
      stage._psUndo = undo
      cleanups.push(() => { delete stage._psUndo })
      size()
      listen(window, 'resize', size)
    })
  }

  /* ---------------- 8. Esc：关影片 → 收胶囊；Cmd/Ctrl+Z 撤销画板 ---------------- */
  function setupKeys() {
    listen(window, 'keydown', (e) => {
      if (e.key === 'Escape') {
        const film = $('[data-ps-film].is-expanded')
        if (film?._psClose) { film._psClose(); return }
        const cap = $('[data-ps-capsule].is-expanded')
        if (cap) { cap.classList.remove('is-expanded'); return }
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        const sk = $('[data-ps-sketch]')
        const typing = document.activeElement && /INPUT|TEXTAREA/.test(document.activeElement.tagName)
        if (sk?._psUndo && !typing) {
          e.preventDefault()
          sk._psUndo()
        }
      }
    })
  }

  boot()
  setupReveal()
  setupChrome()
  setupStages()
  setupHud(!!opts.debug || /[?&]ps-debug\b/.test(window.location.search))
  setupCapsules()
  setupFilms()
  setupSketches()
  setupKeys()
  syncNow()
  updateChrome()
  listen(window, 'scroll', () => { updateChrome(); kick() }, { passive: true })
  listen(window, 'resize', () => { syncNow(); updateChrome() })

  // 质检脚本（scripts/qa/shoot.mjs）通过 window.PaperStory.stages() 读剧场进度
  const api = {
    tone,
    refresh: () => { syncNow(); updateChrome() },
    stages: () => stages.map((s) => ({ el: s.el, name: s.name, p: s.p, target: s.target, beat: beatAt(s) })),
    utils: { clamp, lerp, smoothstep },
  }
  window.PaperStory = api

  return function destroy() {
    alive = false
    cancelAnimationFrame(rafId)
    films.forEach((f) => { f.open = false; cancelAnimationFrame(f.raf) })
    timers.forEach((id) => clearTimeout(id))
    timers.clear()
    cleanups.splice(0).forEach((fn) => fn())
    root.classList.remove('is-ready')
    if (audio.ctx) audio.ctx.close().catch(() => {})
    if (window.PaperStory === api) delete window.PaperStory
  }
}
