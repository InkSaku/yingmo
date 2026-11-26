import { useEffect } from 'react'

const reducedMotion = () =>
  typeof window !== 'undefined' && (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false)

// 首页动效控制器：首屏落定、22px reveal、页头自动收起与夜章反色、顶部阅读进度细线。
export function useHomeMotion(rootRef, progressRef) {
  useEffect(() => {
    const root = rootRef.current
    if (!root) return undefined

    let alive = true
    const cleanups = []

    /* 1. 首屏入场落定（字体就绪 + 1200ms 兜底） */
    let settled = false
    const addReady = () => { if (alive) root.classList.add('is-ready') }
    const triggerReady = () => {
      if (settled) return
      settled = true
      requestAnimationFrame(addReady)
      const fallback = window.setTimeout(addReady, 80)
      cleanups.push(() => window.clearTimeout(fallback))
    }
    if (document.fonts?.ready) {
      document.fonts.ready.then(triggerReady)
    }
    const maxWait = window.setTimeout(triggerReady, 1200)
    cleanups.push(() => window.clearTimeout(maxWait))

    /* 2. 章节 22px 沉稳 reveal（支持异步加载后的新节点） */
    const pendingReveals = () => root.querySelectorAll('.home-reveal:not(.is-in)')
    if (reducedMotion() || !('IntersectionObserver' in window)) {
      const showAll = () => pendingReveals().forEach((el) => el.classList.add('is-in'))
      showAll()
      const watcher = new MutationObserver(showAll)
      watcher.observe(root, { childList: true, subtree: true })
      cleanups.push(() => watcher.disconnect())
    } else {
      const io = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-in')
            io.unobserve(entry.target)
          }
        })
      }, { threshold: 0.1, rootMargin: '0px 0px -36px 0px' })
      const scan = () => pendingReveals().forEach((el) => io.observe(el))
      scan()
      const watcher = new MutationObserver(scan)
      watcher.observe(root, { childList: true, subtree: true })
      cleanups.push(() => {
        io.disconnect()
        watcher.disconnect()
      })
    }

    /* 3. 页头收起/纱幕 + 夜章反色 + 顶部 2px 电光蓝阅读进度细轨 */
    let lastY = window.scrollY || 0
    let frame = 0

    function updateChrome() {
      frame = 0
      const y = window.scrollY || 0
      const dy = y - lastY
      const header = root.querySelector('[data-ps-header]')
      const darkBands = Array.from(root.querySelectorAll('[data-home-ink="true"]'))

      if (header) {
        if (y < 76) {
          header.classList.remove('is-tucked', 'has-veil')
        } else if (dy > 6) {
          header.classList.add('is-tucked')
        } else if (dy < -6 || !header.classList.contains('is-tucked')) {
          header.classList.remove('is-tucked')
          header.classList.add('has-veil')
        }
        const overDark = darkBands.some((band) => {
          const rect = band.getBoundingClientRect()
          return rect.top <= 42 && rect.bottom >= 42
        })
        header.classList.toggle('on-ink', overDark)
      }
      lastY = y

      const bar = progressRef?.current
      if (bar) {
        const scrollable = Math.max(1, document.documentElement.scrollHeight - window.innerHeight)
        const ratio = Math.min(1, Math.max(0, y / scrollable))
        bar.style.transform = `scaleX(${ratio.toFixed(4)})`
      }
    }

    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(updateChrome)
    }

    updateChrome()
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule, { passive: true })
    cleanups.push(() => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
    })

    return () => {
      alive = false
      cleanups.forEach((fn) => fn())
      root.classList.remove('is-ready')
    }
  }, [rootRef, progressRef])
}
