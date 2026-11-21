import { Suspense, useLayoutEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { ThemeToggle } from '../../app/Shell.jsx'
import { useAuth } from '../../app/auth/use-auth.js'
import { State } from '../../ui/Primitives.jsx'
import '../../styles/studio.css'

export default function StudioLayout() {
  const { logout } = useAuth()
  const { pathname, state } = useLocation()
  const [leaving, setLeaving] = useState(false)
  const [error, setError] = useState('')

  useLayoutEffect(() => {
    if (!state?.studioEditorKey) window.scrollTo({ top: 0, behavior: 'instant' })
  }, [pathname, state])

  async function signOut() {
    if (leaving) return
    setLeaving(true)
    setError('')
    try {
      await logout()
    } catch (failure) {
      setError(failure.message || '暂时无法退出，请稍后重试。')
      setLeaving(false)
    }
  }

  return (
    <div className="paper studio">
      <a className="skip-link" href="#main">跳到主要内容</a>
      <header className="ps-header studio-header">
        <span className="ps-logo studio-wordmark"><span>映墨</span><span lang="en">yingmo</span></span>
        <nav className="ps-nav studio-navigation" aria-label="写作后台">
          <NavLink className="ps-nav-link" to="/studio" end>文章</NavLink>
          <NavLink className="ps-nav-link" to="/studio/new" end>写新文章</NavLink>
        </nav>
        <div className="ps-nav studio-utilities">
          <ThemeToggle />
          <Link className="ps-nav-link" to="/">回到博客 <span aria-hidden="true">↗</span></Link>
          <button type="button" className="ps-nav-link" onClick={signOut} disabled={leaving}>
            {leaving ? '正在退出…' : '退出'}
          </button>
        </div>
      </header>
      {error && <div className="ps-container studio-notice"><State kind="error">{error}</State></div>}
      <Suspense fallback={<main id="main" className="ps-container studio-notice"><p role="status">正在打开写作后台…</p></main>}>
        <Outlet />
      </Suspense>
    </div>
  )
}
