import { Suspense, useLayoutEffect, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { SignOutButton, ThemeToggle } from '../../app/Shell.jsx'
import { State } from '../../ui/Primitives.jsx'
import '../../styles/studio.css'

export default function StudioLayout() {
  const { pathname, state } = useLocation()
  const [error, setError] = useState('')
  const isArticleCanvas = /^\/studio\/(?:new|\d+)\/?$/.test(pathname)

  useLayoutEffect(() => {
    if (!state?.studioEditorKey) window.scrollTo({ top: 0, behavior: 'instant' })
  }, [pathname, state])

  return (
    <div className={isArticleCanvas ? 'paper studio studio--canvas' : 'paper studio'}>
      <a className="skip-link" href="#main">跳到主要内容</a>
      {!isArticleCanvas && (
        <>
          <header className="ps-header studio-header">
            <Link className="ps-logo studio-wordmark" to="/studio" aria-label="写作后台首页">
              <span>映墨</span><span lang="en">yingmo</span><span>写作后台</span>
            </Link>
            <nav className="ps-nav studio-navigation" aria-label="写作后台">
              <NavLink className="ps-nav-link" to="/studio" end>文章</NavLink>
              <NavLink className="ps-nav-link" to="/studio/new" end>写新文章</NavLink>
              <NavLink className="ps-nav-link" to="/studio/notes">随记</NavLink>
              <NavLink className="ps-nav-link" to="/studio/taxonomy" end>主题</NavLink>
              <NavLink className="ps-nav-link" to="/studio/profile" end>资料</NavLink>
            </nav>
            <div className="ps-nav studio-utilities">
              <ThemeToggle />
              <Link className="ps-nav-link" to="/">回到博客 <span aria-hidden="true">↗</span></Link>
              <SignOutButton onError={setError} />
            </div>
          </header>
          {error && <div className="ps-container studio-notice"><State kind="error">{error}</State></div>}
        </>
      )}
      <Suspense fallback={<main id="main" className="ps-container studio-notice"><p role="status">正在打开写作后台…</p></main>}>
        <Outlet />
      </Suspense>
    </div>
  )
}
