import { lazy, useEffect, useLayoutEffect } from 'react'
import { Route, Routes, useLocation } from 'react-router-dom'
import { AuthProvider } from './auth/AuthProvider.jsx'
import { MailLinkRoute } from './auth/MailLinkRoute.jsx'
import { loadAlbumPage, loadArchivePage, loadNotePage, loadNotesPage, loadPostPage, loadPostsPage, preloadReaderPages } from './pageLoaders.js'
import { SPARK_PATH, sparkAccountPath } from './auth/spark-account.js'
import { watchReaderLinks } from './linkPrefetch.js'
import { LegacyAccountAccess, LoginAccess, SessionRecoveryFocus, SparkAccess, StudioAccess } from './auth/RouteGuards.jsx'
import { Header } from './Shell.jsx'
import { PageBoundary } from './PageBoundary.jsx'
import { syncSerifFontsForPath } from './serifFonts.js'

const DevKit = import.meta.env.DEV ? lazy(() => import('../pages/DevKit.jsx')) : null
const LoginPage = lazy(() => import('../pages/LoginPage.jsx').then((module) => ({ default: module.LoginPage })))
const NotFoundPage = lazy(() => import('../pages/NotFoundPage.jsx').then((module) => ({ default: module.NotFoundPage })))
const WelcomePage = lazy(() => import('../pages/WelcomePage.jsx'))
const PostsPage = lazy(loadPostsPage)
const PostPage = lazy(loadPostPage)
const AlbumPage = lazy(loadAlbumPage)
const NotesPage = lazy(loadNotesPage)
const NotePage = lazy(loadNotePage)
const ArchivePage = lazy(loadArchivePage)
const AboutPage = lazy(() => import('../pages/AboutPage.jsx'))
const TaxonomyIndexPage = lazy(() => import('../pages/TaxonomyIndexPage.jsx'))
const TaxonomyDetailPage = lazy(() => import('../pages/TaxonomyDetailPage.jsx'))
const TagsPage = lazy(() => import('../pages/TagsPage.jsx'))
const SearchPage = lazy(() => import('../pages/SearchPage.jsx'))
const SparkPage = lazy(() => import('../pages/SparkPage.jsx'))
const EmailRequestPage = lazy(() => import('../pages/EmailRequestPage.jsx'))
const AccountLinkPage = lazy(() => import('../pages/AccountLinkPage.jsx'))
const loadStudioPage = () => import('../pages/studio/StudioPage.jsx')
const StudioPage = lazy(loadStudioPage)

// 书签可能直达编辑器。并行取好返回列表所需的代码，首次存稿前断网也能找到本机稿。
function studioEditor(load) {
  return lazy(() => {
    void loadStudioPage().catch(() => {})
    return load()
  })
}

const loadStudioEditorPage = () => import('../pages/studio/StudioEditorPage.jsx')
const loadStudioNotePage = () => import('../pages/studio/StudioNotePage.jsx')
const loadStudioProfilePage = () => import('../pages/studio/StudioProfilePage.jsx')
const loadStudioTaxonomyPage = () => import('../pages/studio/StudioTaxonomyPage.jsx')
const StudioEditorPage = studioEditor(loadStudioEditorPage)
const StudioNotePage = studioEditor(loadStudioNotePage)
const StudioProfilePage = lazy(loadStudioProfilePage)
const StudioTaxonomyPage = lazy(loadStudioTaxonomyPage)

function studioPageLoader(pathname) {
  const path = pathname.replace(/\/+$/, '')
  if (path === '/studio' || path === '/studio/notes') return loadStudioPage
  if (path === '/studio/taxonomy') return loadStudioTaxonomyPage
  if (path === '/studio/profile') return loadStudioProfilePage
  return path.startsWith('/studio/notes/') ? loadStudioNotePage : loadStudioEditorPage
}

// 后台的外壳和要看的那一页同时取，不等外壳到了再去取第二趟（D-197）。
// 先请求外壳，它带的底层样式才会排在各页样式前面。
const StudioLayout = lazy(() => {
  const layout = import('../pages/studio/StudioLayout.jsx')
  void studioPageLoader(window.location.pathname)().catch(() => {})
  return layout
})
const accountPages = [
  { page: 'login', title: '登录', element: <LoginAccess><LoginPage /></LoginAccess> },
  { page: 'register', title: '注册', element: <EmailRequestPage key="register" registration /> },
  { page: 'verify-email', title: '完成注册', element: <MailLinkRoute key="verify" Page={AccountLinkPage} registration /> },
  { page: 'forgot-password', title: '找回密码', element: <EmailRequestPage key="forgot" /> },
  { page: 'reset-password', title: '设置新密码', element: <MailLinkRoute key="reset" Page={AccountLinkPage} /> },
]
const accountTitles = Object.fromEntries(accountPages.map(({ page, title }) => [sparkAccountPath(page), `${title} · 续火花`]))

// 在路由页面触发布局之前同步字体模式，避免进入后台或续火花时误触发旧的未下载子集（D-182）。
function SerifRouteMode({ pathname }) {
  useLayoutEffect(() => {
    syncSerifFontsForPath(pathname)
  }, [pathname])
  return null
}

// 空闲时依次取好常用页面的代码（D-113），读者停在文章或随记链接上时先取内容（D-114）。
function ReaderPrefetch() {
  useEffect(preloadReaderPages, [])
  useEffect(watchReaderLinks, [])
  return null
}

export function App() {
  const { pathname, key } = useLocation()
  useEffect(() => {
    const path = pathname.replace(/\/+$/, '') || '/'
    if (/^\/(?:posts|notes|categories|tags)\/[^/]+$/.test(path)) return
    let label = accountTitles[path] || '页面不存在'
    if (path === '/') label = ''
    if (path === '/posts') label = '文章'
    if (path === '/notes') label = '随记'
    if (path === '/album') label = '相册'
    if (path === '/archive') label = '归档'
    if (path === '/about') label = '关于'
    if (path === '/categories') label = '分类'
    if (path === '/tags') label = '标签'
    if (path === '/search') label = '搜索'
    if (path === SPARK_PATH) label = '续火花'
    if (/^\/studio(?:\/[^/]+|\/notes\/[^/]+)?$/.test(path)) label = '写作后台'
    if (DevKit && path === '/dev/kit') label = '组件预览'
    document.title = label ? `${label} · 映墨` : '映墨'
  }, [pathname])

  return (
    <AuthProvider>
      <PageBoundary locationKey={key}>
        <SerifRouteMode pathname={pathname} />
        <Routes>
          <Route path="/" element={<WelcomePage />} />
          <Route path="/posts" caseSensitive element={<PostsPage />} />
          <Route path="/posts/:slug" caseSensitive element={<PostPage />} />
          <Route path="/notes" caseSensitive element={<NotesPage />} />
          <Route path="/notes/:id" caseSensitive element={<NotePage />} />
          <Route path="/album" caseSensitive element={<AlbumPage />} />
          <Route path="/archive" caseSensitive element={<ArchivePage />} />
          <Route path="/about" caseSensitive element={<AboutPage />} />
          <Route path="/categories" caseSensitive element={<TaxonomyIndexPage key="categories" kind="categories" />} />
          <Route path="/categories/:slug" caseSensitive element={<TaxonomyDetailPage kind="categories" />} />
          <Route path="/tags" caseSensitive element={<TagsPage />} />
          <Route path="/tags/:slug" caseSensitive element={<TaxonomyDetailPage kind="tags" />} />
          <Route path="/search" caseSensitive element={<SearchPage />} />
          {accountPages.map(({ page, element }) => (
            <Route key={page} path={sparkAccountPath(page)} caseSensitive element={element} />
          ))}
          {accountPages.map(({ page }) => (
            <Route key={`old-${page}`} path={`/${page}`} caseSensitive element={<LegacyAccountAccess page={page} />} />
          ))}
          <Route element={<SparkAccess />}>
            <Route path={SPARK_PATH} caseSensitive element={<SparkPage />} />
          </Route>
          <Route path="/studio" caseSensitive element={<StudioAccess guest={<LoginPage studio />}><StudioLayout /></StudioAccess>}>
            <Route index element={<StudioPage />} />
            <Route path="notes" caseSensitive element={<StudioPage notes />} />
            <Route path="notes/:entry" caseSensitive element={<StudioNotePage />} />
            <Route path="taxonomy" caseSensitive element={<StudioTaxonomyPage />} />
            <Route path="profile" caseSensitive element={<StudioProfilePage />} />
            <Route path=":entry" caseSensitive element={<StudioEditorPage />} />
          </Route>
          {DevKit && <Route path="/dev/kit" caseSensitive element={<><Header navigation /><DevKit /></>} />}
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
        <SessionRecoveryFocus />
        {/* 后台断网时，阅读页预取失败会让 WebKit 记住共享模块的加载错误，重连后也打不开编辑器。 */}
        {!/^\/studio(?:\/|$)/.test(pathname) && <ReaderPrefetch />}
      </PageBoundary>
    </AuthProvider>
  )
}
