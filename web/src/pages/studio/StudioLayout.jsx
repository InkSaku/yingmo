import '@fontsource/instrument-serif/latin-400-italic.css'
import '@fontsource/instrument-serif/latin-400.css'
import { Suspense, useLayoutEffect, useRef } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { enableWholeSerifSlices } from '../../app/serifFonts.js'
import { useDestination } from '../../app/AppRouter.jsx'
import { isHeadingTo, NavInk, SignOutButton, ThemeToggle } from '../../app/Shell.jsx'
import { StudioEditorMark } from '../../ui/StudioEditorMark.jsx'
import { StudioWaiting } from '../../ui/StudioWaiting.jsx'

const sections = [
  ['/studio', '文章'],
  ['/studio/notes', '随记'],
  ['/studio/taxonomy', '主题'],
  ['/studio/profile', '资料'],
]

function StudioHeader({ pathname }) {
  const menu = useRef(null)
  const destination = useDestination()
  const current = sections.find(([path]) => pathname === path)?.[1] ?? '文章'
  const navigation = (
    <nav className="studio-navigation" aria-label="写作后台">
      {sections.map(([path, label]) => (
        <NavLink key={path} to={path} end data-going={isHeadingTo(destination, path, true)}>{label}</NavLink>
      ))}
    </nav>
  )

  return (
    <header className="studio-header">
      <Link className="studio-brand" to="/studio" aria-label="映墨写作后台首页">
        <span className="site-brand-mark" aria-hidden="true" />
        <span className="studio-brand-cn">映墨</span>
        <i lang="en">Yingmo.</i>
        <span className="studio-brand-context">写作</span>
      </Link>
      {navigation}
      <ThemeToggle className="lp-btn is-square" iconVariant="editorial" />
      <button type="button" className="studio-index-trigger" popoverTarget="studio-index">
        <span>作者</span><span>{current}</span><span className="ps-sr-only">后台菜单</span>
        <StudioEditorMark name="more" size={18} />
      </button>
      <div id="studio-index" ref={menu} className="studio-index" popover="auto"
        onClick={event => {
          if (event.target.closest('a')) menu.current.hidePopover()
        }}
      >
        {navigation}
        <Link to="/">回到博客</Link>
        <SignOutButton className="studio-signout" label="退出登录" />
      </div>
      <NavInk />
    </header>
  )
}

export default function StudioLayout() {
  const { pathname, state } = useLocation()
  const isEditorCanvas = /^\/studio\/(?:new|\d+|notes\/(?:new|\d+))\/?$/.test(pathname)

  useLayoutEffect(() => {
    enableWholeSerifSlices()
  }, [])

  useLayoutEffect(() => {
    if (!state?.studioEditorKey) window.scrollTo({ top: 0, behavior: 'instant' })
  }, [pathname, state])

  return (
    <div className={isEditorCanvas ? 'paper studio studio--canvas' : 'paper studio'}>
      <a className="skip-link" href="#main">跳到主要内容</a>
      {!isEditorCanvas && <StudioHeader pathname={pathname} />}
      <Suspense fallback={<StudioWaiting />}>
        <Outlet />
      </Suspense>
    </div>
  )
}
