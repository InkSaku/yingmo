import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet } from 'react-router-dom'
import { Button, State } from '../ui/Primitives.jsx'
import { useAuth } from './auth/use-auth.js'

const themeKey = 'yingmo-theme'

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

function ThemeSelect() {
  const [theme, setTheme] = useState(readTheme)

  useEffect(() => {
    function syncTheme(event) {
      if (event.key !== themeKey && event.key !== null) return
      const current = readTheme()
      applyTheme(current)
      setTheme(current)
    }
    window.addEventListener('storage', syncTheme)
    return () => window.removeEventListener('storage', syncTheme)
  }, [])

  function changeTheme(event) {
    const next = event.target.value
    setTheme(next)
    applyTheme(next)
    try { localStorage.setItem(themeKey, next) } catch { /* Apply for this tab. */ }
  }

  return (
    <label className="theme-select">
      <select aria-label="显示主题" value={theme} onChange={changeTheme}>
        <option value="system">跟随系统</option>
        <option value="light">浅色</option>
        <option value="dark">深色</option>
      </select>
    </label>
  )
}

export function Header({ member = false, children }) {
  const [tucked, setTucked] = useState(false)
  const [veil, setVeil] = useState(false)
  useEffect(() => {
    if (!member) return
    let previous = window.scrollY
    function update() {
      const top = Math.max(0, window.scrollY)
      setVeil(top > 4)
      if (top < 85 || Math.abs(top - previous) > 6) {
        setTucked(top > 85 && top > previous)
        previous = top
      }
    }
    update()
    window.addEventListener('scroll', update, { passive: true })
    return () => window.removeEventListener('scroll', update)
  }, [member])

  return (
    <header className={`site-header${member ? ' site-header--member' : ''}${tucked ? ' is-tucked' : ''}${veil ? ' has-veil' : ''}`}>
      <div className="wrap site-header__inside">
        <Link className="wordmark" to={member ? '/home' : '/login'} aria-label="映墨首页">
          <span>映墨</span><span lang="en">yingmo</span>
        </Link>
        {member && <nav className="desktop-nav" aria-label="主导航"><NavLink to="/home">首页</NavLink></nav>}
        <div className="site-header__actions"><ThemeSelect />{children}</div>
      </div>
    </header>
  )
}

export function MemberShell() {
  const { logout } = useAuth()
  const [leaving, setLeaving] = useState(false)
  const [error, setError] = useState('')

  async function signOut() {
    if (leaving) return
    setLeaving(true)
    setError('')
    try {
      await logout()
    } catch (failure) {
      setError(failure.message)
    } finally {
      setLeaving(false)
    }
  }

  return (
    <div className="member-shell">
      <a className="skip-link" href="#main">跳到主要内容</a>
      <Header member>
        <Button variant="quiet" onClick={signOut} disabled={leaving}>{leaving ? '正在退出…' : '退出登录'}</Button>
      </Header>
      {error && <div className="wrap"><State kind="error">{error}</State></div>}
      <Outlet />
      <nav className="mobile-nav" aria-label="主导航">
        <NavLink to="/home">
          <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" aria-hidden="true">
            <path d="M3 11 12 4l9 7v9h-6v-6H9v6H3z" />
          </svg>
          首页
        </NavLink>
      </nav>
    </div>
  )
}
