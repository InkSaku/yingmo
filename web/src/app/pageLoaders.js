// 路由页面按需加载。等当前页主区和首屏资源落定后，再趁浏览器空闲把常用页面代码依次取好，
// 既不和当前页的图片与接口抢网络，点进下一页时也不必再等代码到达（D-113、D-175）。
export const loadPostPage = () => import('../pages/PostPage.jsx')
export const loadPostsPage = () => import('../pages/PostsPage.jsx')
export const loadNotesPage = () => import('../pages/NotesPage.jsx')
export const loadNotePage = () => import('../pages/NotePage.jsx')
export const loadAlbumPage = () => import('../pages/AlbumPage.jsx')
export const loadArchivePage = () => import('../pages/ArchivePage.jsx')

// 按读者最可能的下一步排：首页「最近写的」进文章，再是书眉的文章、随记、相册、归档，最后是随记详情。
const READER_PAGES = [loadPostPage, loadPostsPage, loadNotesPage, loadAlbumPage, loadArchivePage, loadNotePage]
const SETTLE_MS = 1200
const READY_MAX_WAIT_MS = 8000

function constrainedNetwork() {
  const connection = navigator.connection
  return Boolean(connection?.saveData || connection?.effectiveType === '2g' || connection?.effectiveType === 'slow-2g')
}

function pageSettled() {
  if (document.readyState !== 'complete') return false
  const main = document.querySelector('#root main')
  return Boolean(
    main
    && !main.classList.contains('status-loading-main')
    && main.getAttribute('aria-busy') !== 'true'
    && !main.querySelector('[aria-busy="true"]'),
  )
}

function waitForPageSettled(callback) {
  let done = false
  let observer = null
  let settleTimer = 0
  let maxTimer = 0

  const cleanup = () => {
    window.removeEventListener('load', check)
    observer?.disconnect()
    observer = null
    window.clearTimeout(settleTimer)
    window.clearTimeout(maxTimer)
  }

  const trigger = () => {
    if (done) return
    done = true
    cleanup()
    callback()
  }

  const scheduleSettle = () => {
    window.clearTimeout(settleTimer)
    settleTimer = window.setTimeout(trigger, SETTLE_MS)
  }

  const check = () => {
    if (done) return
    if (pageSettled()) scheduleSettle()
    else window.clearTimeout(settleTimer)
  }

  if (document.readyState !== 'complete') {
    window.addEventListener('load', check, { once: true })
  }
  const root = document.getElementById('root')
  if (root && typeof MutationObserver !== 'undefined') {
    observer = new MutationObserver(check)
    observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-busy', 'class'] })
  }
  maxTimer = window.setTimeout(trigger, READY_MAX_WAIT_MS)
  check()

  return () => {
    done = true
    cleanup()
  }
}

export function preloadWhenIdle(load) {
  let cancelled = false
  const run = () => {
    if (!cancelled) load().catch(() => {})
  }
  if (typeof window.requestIdleCallback === 'function') {
    const id = window.requestIdleCallback(run, { timeout: 3000 })
    return () => {
      cancelled = true
      window.cancelIdleCallback(id)
    }
  }
  const timer = window.setTimeout(run, 1500)
  return () => {
    cancelled = true
    window.clearTimeout(timer)
  }
}

// 一次只取一页，取完再等下一次空闲，不和当前页面的图片与接口抢网络。省流量或极慢网络下不取。
export function preloadReaderPages() {
  if (constrainedNetwork()) return () => {}
  const queue = [...READER_PAGES]
  let stopped = false
  let cancel = null
  const next = () => {
    const load = queue.shift()
    if (stopped || !load) return
    cancel = preloadWhenIdle(() => load().finally(next))
  }
  cancel = waitForPageSettled(next)
  return () => {
    stopped = true
    cancel?.()
  }
}
