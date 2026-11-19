import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { State } from '../ui/Primitives.jsx'
import { useHeaderChrome } from '../motion/usePaperMotion.js'
import { useAuth } from './auth/use-auth.js'

/*
 * 外壳（S0）：Paper Story 的边角页头 + 常驻的「写一笔」胶囊。
 * 导航只放已经做好的页面：页面做好一个，就在 MEMBER_NAV 里加一项（ROADMAP S0）。
 * 手机上悬浮胶囊在底部；等导航里有两项以上，再加手机底栏（首页 / 发现 / 写作 / 我的）。
 */
const MEMBER_NAV = [
  { to: '/home', label: '首页' },
]

export const WRITE_EVENT = 'yingmo:write'

const themeKey = 'yingmo-theme'
const themeOrder = ['system', 'light', 'dark']
const themeLabel = { system: '跟随系统', light: '浅色', dark: '深色' }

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

// 主题：跟随系统 → 浅色 → 深色，点一下换一档；其他标签页改了也跟着变
function ThemeToggle() {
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

function Wordmark({ to }) {
  return (
    <Link className="ps-logo" to={to} aria-label="映墨首页">
      <span>映墨</span><span lang="en">yingmo</span><span>朋友记录</span>
    </Link>
  )
}

// 游客页（登录、出错）用的页头：字标 + 主题
export function Header() {
  const header = useRef(null)
  useHeaderChrome(header)
  return (
    <header className="ps-header" ref={header}>
      <Wordmark to="/" />
      <nav className="ps-nav" aria-label="主导航">
        <ThemeToggle />
      </nav>
    </header>
  )
}

export function MemberShell() {
  const { logout } = useAuth()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const header = useRef(null)
  const float = useRef(null)
  const [leaving, setLeaving] = useState(false)
  const [error, setError] = useState('')
  useHeaderChrome(header, float)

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

  // 「写一笔」：在首页就地打开随记胶囊，在别的页面先回首页
  function write() {
    if (pathname === '/home') window.dispatchEvent(new Event(WRITE_EVENT))
    else navigate('/home', { state: { write: true } })
  }

  return (
    <div className="paper member-shell">
      <a className="skip-link" href="#main">跳到主要内容</a>
      <header className="ps-header" ref={header}>
        <Wordmark to="/home" />
        <nav className="ps-nav" aria-label="主导航">
          {MEMBER_NAV.map((item) => (
            <NavLink key={item.to} className="ps-nav-link" to={item.to}>{item.label}</NavLink>
          ))}
          <ThemeToggle />
          <button type="button" className="ps-nav-link" onClick={signOut} disabled={leaving}>
            {leaving ? '正在退出…' : '退出'}
          </button>
        </nav>
      </header>

      <button type="button" className="ps-pill ps-float" ref={float} onClick={write}>
        <span>写一笔</span><span className="ps-arrow" aria-hidden="true">→</span>
      </button>

      {error && <div className="ps-container shell-error"><State kind="error">{error}</State></div>}
      <Outlet />
      <footer className="ps-container">
        <div className="ps-footer">
          <div>© 映墨 2026</div>
          <div>写给认识的人</div>
          <div>慢慢写，一起留着</div>
        </div>
      </footer>
    </div>
  )
}
