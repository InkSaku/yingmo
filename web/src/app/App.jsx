import { lazy, Suspense, useEffect } from 'react'
import { Route, Routes, useLocation } from 'react-router-dom'
import { AuthProvider } from './auth/AuthProvider.jsx'
import { MailLinkRoute } from './auth/MailLinkRoute.jsx'
import { loadAlbumPage, loadArchivePage, loadNotePage, loadNotesPage, loadPostPage, loadPostsPage, preloadReaderPages } from './pageLoaders.js'
import { useAuth } from './auth/use-auth.js'
import { watchReaderLinks } from './linkPrefetch.js'
import { LoginAccess, ReaderAccess, SessionRecoveryFocus, StudioAccess } from './auth/RouteGuards.jsx'
import { Header } from './Shell.jsx'
import { LoginPage } from '../pages/LoginPage.jsx'
import { NotFoundPage } from '../pages/NotFoundPage.jsx'

const DevKit = import.meta.env.DEV ? lazy(() => import('../pages/DevKit.jsx')) : null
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
const StudioLayout = lazy(() => import('../pages/studio/StudioLayout.jsx'))
const StudioPage = lazy(() => import('../pages/studio/StudioPage.jsx'))
const StudioEditorPage = lazy(() => import('../pages/studio/StudioEditorPage.jsx'))
const StudioNotePage = lazy(() => import('../pages/studio/StudioNotePage.jsx'))
const StudioProfilePage = lazy(() => import('../pages/studio/StudioProfilePage.jsx'))
const StudioTaxonomyPage = lazy(() => import('../pages/studio/StudioTaxonomyPage.jsx'))
const accountTitles = {
  '/login': '登录', '/register': '注册', '/verify-email': '完成注册',
  '/forgot-password': '找回密码', '/reset-password': '设置新密码',
}

// 读者登录后在后台依次取好常用页面的代码（D-113），并在读者停在文章或随记链接上时先取好内容（D-114）；退出登录就停下。
function ReaderPrefetch() {
  const { status } = useAuth()
  useEffect(() => (status === 'authenticated' ? preloadReaderPages() : undefined), [status])
  useEffect(() => (status === 'authenticated' ? watchReaderLinks() : undefined), [status])
  return null
}

export function App() {
  const { pathname } = useLocation()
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
    if (path === '/tools/spark') label = '续火花'
    if (/^\/studio(?:\/[^/]+|\/notes\/[^/]+)?$/.test(path)) label = '写作后台'
    if (DevKit && path === '/dev/kit') label = '组件预览'
    document.title = label ? `${label} · 映墨` : '映墨'
  }, [pathname])

  return (
    <AuthProvider>
      <Suspense fallback={null}>
        <Routes>
          <Route path="/" element={<WelcomePage />} />
          <Route path="/login" caseSensitive element={<LoginAccess><LoginPage /></LoginAccess>} />
          <Route path="/register" caseSensitive element={<EmailRequestPage key="register" registration />} />
          <Route path="/verify-email" caseSensitive element={<MailLinkRoute key="verify" Page={AccountLinkPage} registration />} />
          <Route path="/forgot-password" caseSensitive element={<EmailRequestPage key="forgot" />} />
          <Route path="/reset-password" caseSensitive element={<MailLinkRoute key="reset" Page={AccountLinkPage} />} />
          <Route element={<ReaderAccess />}>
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
            <Route path="/tools/spark" caseSensitive element={<SparkPage />} />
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
        <ReaderPrefetch />
      </Suspense>
    </AuthProvider>
  )
}
