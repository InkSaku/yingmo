import { lazy, Suspense, useEffect } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { RequireSession, PublicOnly } from './auth/RouteGuards.jsx'
import { MailLinkRoute } from './auth/MailLinkRoute.jsx'
import { useAuth } from './auth/use-auth.js'
import { Header, MemberShell } from './Shell.jsx'
import { AboutPage } from '../pages/AboutPage.jsx'
import { HomePage } from '../pages/HomePage.jsx'
import { LoginPage } from '../pages/LoginPage.jsx'
import { RegisterPage } from '../pages/RegisterPage.jsx'
import { ForgotPasswordPage } from '../pages/ForgotPasswordPage.jsx'
import { ResetPasswordPage } from '../pages/ResetPasswordPage.jsx'
import { VerifyEmailPage } from '../pages/VerifyEmailPage.jsx'
import { Button, State } from '../ui/Primitives.jsx'

const DevKit = import.meta.env.DEV ? lazy(() => import('../pages/DevKit.jsx')) : null
const WelcomePage = lazy(() => import('../pages/WelcomePage.jsx'))
const pageTitles = {
  '/about': '关于',
  '/login': '登录',
  '/register': '邀请码注册',
  '/forgot-password': '忘记密码',
  '/reset-password': '重置密码',
  '/verify-email': '邮箱验证',
  '/home': '首页',
  '/dev/kit': '组件预览',
}

// 游客首页：已登录直接进 /home；确认登录状态前先留白，避免一闪而过的首页
function GuestLanding() {
  const { status } = useAuth()
  if (status === 'loading') return null
  if (status === 'authenticated') return <Navigate to="/home" replace />
  return <Suspense fallback={null}><WelcomePage /></Suspense>
}

function SessionStatus({ failed = false }) {
  const { error, retry } = useAuth()
  return (
    <>
      <Header />
      <main className="wrap session-status">
        <h1>{failed ? '暂时无法连接映墨' : '正在打开映墨'}</h1>
        {failed && <State kind="error">{error?.message || '请稍后再试。'}</State>}
        {failed && <Button onClick={retry}>重试</Button>}
      </main>
    </>
  )
}

export function App() {
  const { pathname } = useLocation()
  useEffect(() => {
    const label = pageTitles[pathname]
    document.title = label ? `${label} · 映墨` : '映墨'
  }, [pathname])
  const pending = <SessionStatus />
  const failed = <SessionStatus failed />

  return (
    <Routes>
      <Route path="/" element={<GuestLanding />} />
      <Route path="/about" element={<AboutPage />} />
      <Route element={<PublicOnly pending={pending} failed={failed} />}>
        <Route path="/login" element={<LoginPage />} />
      </Route>
      <Route path="/register" element={<RegisterPage pending={pending} failed={failed} />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<MailLinkRoute Page={ResetPasswordPage} />} />
      <Route path="/verify-email" element={<MailLinkRoute Page={VerifyEmailPage} />} />
      <Route element={<RequireSession pending={pending} failed={failed} />}>
        <Route element={<MemberShell />}>
          <Route path="/home" element={<HomePage />} />
          {DevKit && (
            <Route path="/dev/kit" element={<Suspense fallback={<p className="wrap" role="status">正在打开组件预览…</p>}><DevKit /></Suspense>} />
          )}
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
