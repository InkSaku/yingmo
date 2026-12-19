// 路由页面按需加载。等当前页主区和首屏资源落定后，再趁浏览器空闲把常用页面代码依次取好，
// 既不和当前页的图片与接口抢网络，点进下一页时也不必再等代码到达（D-113、D-175）。
export const loadPostPage = () => import('../pages/PostPage.jsx')
export const loadPostsPage = () => import('../pages/PostsPage.jsx')
export const loadNotesPage = () => import('../pages/NotesPage.jsx')
export const loadNotePage = () => import('../pages/NotePage.jsx')
export const loadAlbumPage = () => import('../pages/AlbumPage.jsx')
export const loadArchivePage = () => import('../pages/ArchivePage.jsx')
export const loadWelcomePage = () => import('../pages/WelcomePage.jsx')
export const loadAboutPage = () => import('../pages/AboutPage.jsx')
export const loadTaxonomyIndexPage = () => import('../pages/TaxonomyIndexPage.jsx')
export const loadTaxonomyDetailPage = () => import('../pages/TaxonomyDetailPage.jsx')
export const loadTagsPage = () => import('../pages/TagsPage.jsx')
export const loadSearchPage = () => import('../pages/SearchPage.jsx')
export const loadSparkPage = () => import('../pages/SparkPage.jsx')
export const loadLoginPage = () => import('../pages/LoginPage.jsx').then((module) => ({ default: module.LoginPage }))

export const loadStudioPage = () => import('../pages/studio/StudioPage.jsx')
export const loadStudioEditorPage = () => import('../pages/studio/StudioEditorPage.jsx')
export const loadStudioNotePage = () => import('../pages/studio/StudioNotePage.jsx')
export const loadStudioProfilePage = () => import('../pages/studio/StudioProfilePage.jsx')
export const loadStudioTaxonomyPage = () => import('../pages/studio/StudioTaxonomyPage.jsx')

const isStudioPath = (path) => /^\/studio(?:\/|$)/.test(path)

function studioPageLoader(path) {
  if (path === '/studio' || path === '/studio/notes') return loadStudioPage
  if (path === '/studio/taxonomy') return loadStudioTaxonomyPage
  if (path === '/studio/profile') return loadStudioProfilePage
  return path.startsWith('/studio/notes/') ? loadStudioNotePage : loadStudioEditorPage
}

// 后台的外壳和要看的那一页同时取，不等外壳到了再去取第二趟（D-197）。
// 先请求外壳，它带的底层样式才会排在各页样式前面。
export function loadStudioLayout(pathname = window.location.pathname) {
  const layout = import('../pages/studio/StudioLayout.jsx')
  void studioPageLoader(trimSlash(pathname))().catch(() => {})
  return layout
}

// 没登录的人点续火花，先看到的是登录页。
function loadSparkEntry() {
  void loadLoginPage().catch(() => {})
  return loadSparkPage()
}

const trimSlash = (pathname) => pathname.replace(/\/+$/, '') || '/'

const PAGES = [
  [/^\/$/, loadWelcomePage],
  [/^\/posts$/, loadPostsPage],
  [/^\/posts\/[^/]+$/, loadPostPage],
  [/^\/notes$/, loadNotesPage],
  [/^\/notes\/[^/]+$/, loadNotePage],
  [/^\/album$/, loadAlbumPage],
  [/^\/archive$/, loadArchivePage],
  [/^\/about$/, loadAboutPage],
  [/^\/categories$/, loadTaxonomyIndexPage],
  [/^\/(?:categories|tags)\/[^/]+$/, loadTaxonomyDetailPage],
  [/^\/tags$/, loadTagsPage],
  [/^\/search$/, loadSearchPage],
  [/^\/tools\/spark$/, loadSparkEntry],
]

// 按读者最可能的下一步排：首页「最近写的」进文章，再是书眉的文章、随记、相册、归档和随记详情，
// 然后是从「索引」、文章页和列表才点得到的几页（D-200）。登录页很小，退出登录时能马上换上。
const READER_PAGES = [
  loadPostPage, loadPostsPage, loadNotesPage, loadAlbumPage, loadArchivePage, loadNotePage,
  loadSearchPage, loadAboutPage, loadTaxonomyDetailPage, loadTaxonomyIndexPage, loadTagsPage, loadWelcomePage, loadLoginPage,
]
const STUDIO_PAGES = [
  loadStudioEditorPage, loadStudioPage, loadStudioNotePage, loadStudioTaxonomyPage, loadStudioProfilePage, loadLoginPage,
]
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
    && !main.querySelector('[aria-busy="true"]')
    && (!matchMedia('(max-width: 900px)').matches || !main.querySelector('[data-image-pending]')),
  )
}

export function waitForPageSettled(callback) {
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
    observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-busy', 'class', 'data-image-pending'] })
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

/** 停在站内链接上时，先取好那一页的代码。在后台里只取后台的页，阅读页取失败会拖累后台共用的代码。 */
export function pageCodeFor(pathname, inStudio) {
  const path = trimSlash(pathname)
  if (isStudioPath(path)) return () => loadStudioLayout(path)
  return inStudio ? null : PAGES.find(([pattern]) => pattern.test(path))?.[1] ?? null
}

export function preloadNow(load) {
  // WebKit 会记住失败的导入，断网时不试。
  if (constrainedNetwork() || navigator.onLine === false) return
  load().catch(() => {})
}

// 一次只取一页，取完再等下一次空闲，不和当前页面的图片与接口抢网络。省流量或极慢网络下不取，有一页没取到就停下。
export function preloadPages(inStudio) {
  if (constrainedNetwork()) return () => {}
  const queue = [...(inStudio ? STUDIO_PAGES : READER_PAGES)]
  let stopped = false
  let cancel = null
  const next = () => {
    const load = queue.shift()
    if (stopped || !load || navigator.onLine === false) return
    cancel = preloadWhenIdle(() => load().then(next))
  }
  cancel = waitForPageSettled(next)
  return () => {
    stopped = true
    cancel?.()
  }
}
