// 路由页面按需加载。读者登录后，趁浏览器空闲把书眉入口和最常打开的页面代码依次取好，
// 点进去时不必再等代码到达（D-113）。
export const loadPostPage = () => import('../pages/PostPage.jsx')
export const loadPostsPage = () => import('../pages/PostsPage.jsx')
export const loadNotesPage = () => import('../pages/NotesPage.jsx')
export const loadNotePage = () => import('../pages/NotePage.jsx')
export const loadAlbumPage = () => import('../pages/AlbumPage.jsx')
export const loadArchivePage = () => import('../pages/ArchivePage.jsx')

// 按读者最可能的下一步排：首页「最近写的」进文章，再是书眉的文章、随记、相册、归档，最后是随记详情。
const READER_PAGES = [loadPostPage, loadPostsPage, loadNotesPage, loadAlbumPage, loadArchivePage, loadNotePage]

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

// 一次只取一页，取完再等下一次空闲，不和当前页面的图片与接口抢网络。读者开了省流量就不取。
export function preloadReaderPages() {
  if (navigator.connection?.saveData) return () => {}
  const queue = [...READER_PAGES]
  let stopped = false
  let cancel = null
  const next = () => {
    const load = queue.shift()
    if (stopped || !load) return
    cancel = preloadWhenIdle(() => load().finally(next))
  }
  next()
  return () => {
    stopped = true
    cancel?.()
  }
}
