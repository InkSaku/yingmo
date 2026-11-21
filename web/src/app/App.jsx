import { lazy, Suspense, useEffect } from 'react'
import { Route, Routes, useLocation } from 'react-router-dom'
import { AuthProvider } from './auth/AuthProvider.jsx'
import { StudioAccess } from './auth/RouteGuards.jsx'
import { Header } from './Shell.jsx'
import { LoginPage } from '../pages/LoginPage.jsx'
import { NotFoundPage } from '../pages/NotFoundPage.jsx'

const DevKit = import.meta.env.DEV ? lazy(() => import('../pages/DevKit.jsx')) : null
const WelcomePage = lazy(() => import('../pages/WelcomePage.jsx'))
const PostPage = lazy(() => import('../pages/PostPage.jsx'))
const AlbumPage = lazy(() => import('../pages/AlbumPage.jsx'))
const StudioLayout = lazy(() => import('../pages/studio/StudioLayout.jsx'))
const StudioPage = lazy(() => import('../pages/studio/StudioPage.jsx'))
const StudioEditorPage = lazy(() => import('../pages/studio/StudioEditorPage.jsx'))

export function App() {
  const { pathname } = useLocation()
  useEffect(() => {
    const path = pathname.replace(/\/+$/, '') || '/'
    if (/^\/posts\/[^/]+$/.test(path)) return
    let label = '页面不存在'
    if (path === '/') label = ''
    if (path === '/album') label = '相册'
    if (/^\/studio(?:\/|$)/.test(path)) label = '写作后台'
    if (DevKit && path === '/dev/kit') label = '组件预览'
    document.title = label ? `${label} · 映墨` : '映墨'
  }, [pathname])

  return (
    <Routes>
      <Route path="/" element={<Suspense fallback={null}><WelcomePage /></Suspense>} />
      <Route path="/posts/:slug" caseSensitive element={<Suspense fallback={null}><PostPage /></Suspense>} />
      <Route path="/album" caseSensitive element={<Suspense fallback={null}><AlbumPage /></Suspense>} />
      <Route path="/studio" caseSensitive element={
        <AuthProvider>
          <StudioAccess guest={<LoginPage />}>
            <Suspense fallback={null}><StudioLayout /></Suspense>
          </StudioAccess>
        </AuthProvider>
      }>
        <Route index element={<StudioPage />} />
        <Route path=":entry" caseSensitive element={<StudioEditorPage />} />
      </Route>
      {DevKit && (
        <Route path="/dev/kit" caseSensitive element={
          <>
            <Header navigation />
            <Suspense fallback={<p className="wrap" role="status">正在打开组件预览…</p>}>
              <DevKit />
            </Suspense>
          </>
        } />
      )}
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  )
}
