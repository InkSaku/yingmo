import { useEffect, useRef, useState } from 'react'
import { Link, NavLink } from 'react-router-dom'
import { useHeaderChrome } from '../motion/usePaperMotion.js'
import { State } from '../ui/Primitives.jsx'
import { StudioInkMark } from '../ui/StudioInkMarks.jsx'
import { useAuth } from './auth/use-auth.js'

const themeKey = 'yingmo-theme'
const themeOrder = ['system', 'light', 'dark']
const themeLabel = { system: '跟随系统', light: '浅色', dark: '深色' }
const SIGNOUT_CONFIRM_MS = 3500

function readTheme() {
  try {
    const saved = localStorage.getItem(themeKey)
    return saved === 'light' || saved === 'dark' ? saved : 'system'
  } catch {
    return 'system'
  }
}

function applyTheme(theme) {
  if (theme === 'system') delete document.documentElement.dataset.theme
  else document.documentElement.dataset.theme = theme
}

export function ThemeToggle() {
  const [theme, setTheme] = useState(readTheme)

  useEffect(() => {
    function sync(event) {
      if (event.key !== themeKey && event.key !== null) return
      const current = readTheme()
      applyTheme(current)
      setTheme(current)
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [])

  function next() {
    const value = themeOrder[(themeOrder.indexOf(theme) + 1) % themeOrder.length]
    setTheme(value)
    applyTheme(value)
    try {
      if (value === 'system') localStorage.removeItem(themeKey)
      else localStorage.setItem(themeKey, value)
    } catch { /* 只对这个标签页生效 */ }
  }

  return (
    <button type="button" className="ps-nav-link" onClick={next} aria-label={`显示主题：${themeLabel[theme]}。点按切换`}>
      {themeLabel[theme]}
    </button>
  )
}

export function SignOutButton({ onError }) {
  const { logout } = useAuth()
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [localError, setLocalError] = useState('')

  useEffect(() => {
    if (!confirming) return
    const timer = window.setTimeout(() => setConfirming(false), SIGNOUT_CONFIRM_MS)
    function handleWindowKeyDown(event) {
      if (event.key === 'Escape') {
        setConfirming(false)
      }
    }
    window.addEventListener('keydown', handleWindowKeyDown)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('keydown', handleWindowKeyDown)
    }
  }, [confirming])

  async function handleClick() {
    if (busy) return
    if (!confirming) {
      setLocalError('')
      onError?.('')
      setConfirming(true)
      return
    }
    setBusy(true)
    setConfirming(false)
    try {
      await logout()
    } catch (failure) {
      const message = failure.message || '暂时无法退出，请稍后再试。'
      if (onError) onError(message)
      else setLocalError(message)
      setBusy(false)
    }
  }

  return (
    <>
      <button
        type="button"
        className="ps-nav-link site-signout"
        data-confirming={confirming || undefined}
        aria-label={confirming ? '再次点击确认退出登录' : '退出登录'}
        onClick={handleClick}
        onBlur={() => { if (!busy) setConfirming(false) }}
        disabled={busy}
        aria-busy={busy}
      >
        {busy ? '正在退出…' : confirming ? '确认退出' : '退出'}
      </button>
      {!onError && localError && <div className="site-session-error"><State kind="error">{localError}</State></div>}
    </>
  )
}

function HeaderContent({ story = false, navigation = false, headerRef, children }) {
  const { status } = useAuth()
  const readerNav = navigation && status === 'authenticated'
  const wordmark = <><span>映墨</span><span lang="en">yingmo</span><span>一个人的博客</span></>

  return (
    <>
      <a className="skip-link" href={story ? '#top' : '#main'}>跳到主要内容</a>
      <header className="ps-header site-header" ref={headerRef} data-ps-header={story ? '' : undefined}>
        {story
          ? <a className="ps-logo" href="#top" aria-label="映墨首页">{wordmark}</a>
          : <Link className="ps-logo" to="/" aria-label="映墨首页">{wordmark}</Link>}
        <div className="ps-nav">
          {readerNav && (
            <nav className="public-nav" aria-label="阅读导航">
              <NavLink className="ps-nav-link public-nav-home" to="/" end>首页</NavLink>
              <NavLink className="ps-nav-link" to="/posts" caseSensitive>文章</NavLink>
              <NavLink className="ps-nav-link" to="/notes" caseSensitive>随记</NavLink>
              <NavLink className="ps-nav-link" to="/album" end caseSensitive>相册</NavLink>
              <NavLink className="ps-nav-link" to="/archive" end caseSensitive>归档</NavLink>
              <NavLink className="ps-nav-link" to="/about" end caseSensitive>关于</NavLink>
            </nav>
          )}
          <div className="site-header-utils" data-divided={readerNav || undefined}>
            {readerNav && (
              <NavLink className="site-search-link" to="/search" end caseSensitive aria-label="搜索" title="搜索">
                <StudioInkMark name="search" size={18} />
              </NavLink>
            )}
            <ThemeToggle />
            {readerNav && <SignOutButton />}
            {children}
          </div>
        </div>
      </header>
    </>
  )
}

export function Header({ children, navigation }) {
  const header = useRef(null)
  useHeaderChrome(header)
  return <HeaderContent headerRef={header} navigation={navigation}>{children}</HeaderContent>
}

// 首页交给首页动效控制器收起页头，并在炭黑夜章切换颜色。
export function StoryHeader({ children }) {
  return <HeaderContent story navigation>{children}</HeaderContent>
}
