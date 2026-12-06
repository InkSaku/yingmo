import { useEffect } from 'react'

// 日常页（D-020）只用三样动效：首屏落定、22px 显现、会收起的页头。参数与 story-motion 一致。

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

// 首屏落定：字体就绪后给根元素加 .is-ready，锁排第二行升起、副标题淡入
export function useSettle(ref) {
  useEffect(() => {
    const root = ref.current
    if (!root) return undefined
    let alive = true
    const add = () => { if (alive) root.classList.add('is-ready') }
    const timer = setTimeout(add, 1200)
    document.fonts?.ready.then(() => requestAnimationFrame(add))
    return () => {
      alive = false
      clearTimeout(timer)
      root.classList.remove('is-ready')
    }
  }, [ref])
}

// 22px 显现：根元素里的 .ps-reveal 进入视口一次就显现；之后新加的（往前翻页）也会被接上
export function useReveal(ref) {
  useEffect(() => {
    const root = ref.current
    if (!root) return undefined
    const pending = () => root.querySelectorAll('.ps-reveal:not(.is-in)')
    if (reducedMotion() || !('IntersectionObserver' in window)) {
      const showAll = () => pending().forEach((el) => el.classList.add('is-in'))
      showAll()
      const watcher = new MutationObserver(showAll)
      watcher.observe(root, { childList: true, subtree: true })
      return () => watcher.disconnect()
    }
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-in')
          io.unobserve(entry.target)
        }
      })
    }, { threshold: 0.14, rootMargin: '0px 0px -40px 0px' })
    const scan = () => pending().forEach((el) => io.observe(el))
    scan()
    const watcher = new MutationObserver(scan)
    watcher.observe(root, { childList: true, subtree: true })
    return () => {
      io.disconnect()
      watcher.disconnect()
    }
  }, [ref])
}

/*
 * 页头与悬浮胶囊（与 story-motion 的 setupChrome 同一套规则）：
 * 下滚收起页头，上滚带纱幕回来；页面里的 [data-ps-dock]（如首页的随记胶囊）在视口里时，悬浮胶囊停靠隐藏。
 */
export function useHeaderChrome(headerRef, floatRef) {
  useEffect(() => {
    let lastY = window.scrollY || 0
    let frame = 0
    function update() {
      frame = 0
      const header = headerRef.current
      const float = floatRef?.current
      const y = window.scrollY || 0
      const d = y - lastY
      if (header) {
        if (header.dataset.sheetOpen === 'true') {
          header.classList.remove('is-tucked')
          if (y >= 24) header.classList.add('has-veil')
        } else if (y < 90) header.classList.remove('is-tucked', 'has-veil')
        else if (d > 6) header.classList.add('is-tucked')
        else if (d < -6 || !header.classList.contains('is-tucked')) {
          header.classList.remove('is-tucked')
          header.classList.add('has-veil')
        }
      }
      lastY = y
      if (float) {
        const dock = document.querySelector('[data-ps-dock]')
        const r = dock?.getBoundingClientRect()
        float.classList.toggle('is-docked', Boolean(r && r.top < window.innerHeight * 0.74 && r.bottom > 64))
      }
    }
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update) }
    update()
    // 路由切换、内容读完时 [data-ps-dock] 会出现或消失，再算一次
    const watcher = new MutationObserver(schedule)
    watcher.observe(document.body, { childList: true, subtree: true })
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    return () => {
      cancelAnimationFrame(frame)
      watcher.disconnect()
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
    }
  }, [headerRef, floatRef])
}
