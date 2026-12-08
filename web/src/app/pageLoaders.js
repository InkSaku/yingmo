// 路由页面按需加载。列表页空闲时先取下一步最可能打开的页面，点进去时不必等代码到达。
export const loadPostPage = () => import('../pages/PostPage.jsx')

export function preloadWhenIdle(load) {
  let cancelled = false
  const run = () => {
    if (!cancelled) load().catch(() => {})
  }
  if (typeof window.requestIdleCallback === 'function') {
    const id = window.requestIdleCallback(run, { timeout: 2500 })
    return () => {
      cancelled = true
      window.cancelIdleCallback(id)
    }
  }
  const timer = window.setTimeout(run, 1200)
  return () => {
    cancelled = true
    window.clearTimeout(timer)
  }
}
