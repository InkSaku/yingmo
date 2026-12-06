import '@fontsource/instrument-serif/latin-400-italic.css'
import '@fontsource/noto-serif-sc/300.css'
import { Suspense, useLayoutEffect } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { SignOutButton, ThemeToggle } from '../../app/Shell.jsx'
import { StudioEditorMark } from '../../ui/StudioEditorMark.jsx'
import '../../styles/studio.css'
import '../../styles/studio-letterpress.css'

export default function StudioLayout() {
  const { pathname, state } = useLocation()
  const isEditorCanvas = /^\/studio\/(?:new|\d+|notes\/(?:new|\d+))\/?$/.test(pathname)

  useLayoutEffect(() => {
    if (!state?.studioEditorKey) window.scrollTo({ top: 0, behavior: 'instant' })
  }, [pathname, state])

  return (
    <div className={isEditorCanvas ? 'paper studio studio--canvas' : 'paper studio'}>
      <a className="skip-link" href="#main">跳到主要内容</a>
      {!isEditorCanvas && (
        <header className="studio-header">
          <Link className="studio-brand" to="/studio" aria-label="写作后台首页">
            <span className="studio-brand-cn">映墨</span>
            <span className="studio-brand-en" lang="en">Yingmo.</span>
            <span className="lp-stamp">STUDIO</span>
          </Link>
          <nav className="studio-navigation" aria-label="写作后台">
            <NavLink className="studio-nav-link" to="/studio" end>文章</NavLink>
            <NavLink className="studio-nav-link" to="/studio/notes">随记</NavLink>
            <NavLink className="studio-nav-link" to="/studio/taxonomy" end>主题</NavLink>
            <NavLink className="studio-nav-link" to="/studio/profile" end>资料</NavLink>
          </nav>
          <div className="studio-utilities">
            <Link className="lp-btn studio-blog-link" to="/" aria-label="回到博客">
              <span><span className="studio-blog-prefix">回到</span>博客</span>
              <StudioEditorMark name="upRight" size={14} />
            </Link>
            <ThemeToggle className="lp-btn is-square" iconVariant="editorial" />
            <SignOutButton className="lp-btn" />
          </div>
        </header>
      )}
      <Suspense fallback={<main id="main" className="ps-container studio-notice"><p role="status">正在打开写作后台…</p></main>}>
        <Outlet />
      </Suspense>
    </div>
  )
}
