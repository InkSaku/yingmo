import { createContext, useContext, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { useHeaderChrome } from '../motion/usePaperMotion.js'
import { StudioInkMark } from '../ui/StudioInkMarks.jsx'
import { useDestination } from './AppRouter.jsx'
import { clearReadingPosition, isPlainLinkClick, scrollToTop } from './readingPosition.js'
import { useAuth } from './auth/use-auth.js'

const themeKey = 'yingmo-theme'
const themeOrder = ['system', 'light', 'dark']
const themeLabel = { system: '跟随系统', light: '浅色', dark: '深色' }
const themeIcon = { system: 'theme-system', light: 'sun', dark: 'moon' }
const SIGNOUT_CONFIRM_MS = 3500

const HOME_LINK = { to: '/', label: '首页', path: '/', end: true }
const SHEET_LINKS = [
  HOME_LINK,
  { to: '/posts', label: '文章', path: '/posts', end: false },
  { to: '/notes', label: '随记', path: '/notes', end: false },
  { to: '/album', label: '相册', path: '/album', end: true },
  { to: '/archive', label: '归档', path: '/archive', end: true },
  { to: '/about', label: '关于', path: '/about', end: true },
  { to: '/tools/spark', label: '续火花', path: '/tools/spark', end: true },
]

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

function EditorialThemeIcon({ theme }) {
  if (theme === 'light') {
    return (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
        <circle cx="12" cy="12" r="5.2" />
        <path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M18.7 5.3l-1.6 1.6M6.9 17.1l-1.6 1.6" />
      </svg>
    )
  }
  if (theme === 'dark') {
    return (
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M19.5 14.5A7.8 7.8 0 0 1 9.5 4.5a7.8 7.8 0 1 0 10 10Z" />
      </svg>
    )
  }
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
      <circle cx="12" cy="12" r="7.5" />
      <path d="M12 4.5a7.5 7.5 0 0 1 0 15Z" fill="currentColor" />
    </svg>
  )
}
function EditorialSearchIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
      <circle cx="10.8" cy="10.8" r="6.8" />
      <path d="M19.5 19.5l-4-4" />
    </svg>
  )
}

// 换主题时整页 0.32 秒淡入淡出，不再一下子翻过去（D-120）。浏览器不支持或减少动态时直接换。
// 换的那一刻关掉各元素自己的颜色过渡，免得有的先变、有的慢慢变。
// 淡变途中再点，新的一次从当前画面接手；只有最后一次淡完才撤掉这个标记。
let themeSwitch = 0

function crossFadeTheme(change) {
  const root = document.documentElement
  if (!document.startViewTransition || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    change()
    return
  }
  const token = ++themeSwitch
  root.classList.add('theme-switching')
  const transition = document.startViewTransition(() => flushSync(change))
  transition.finished.finally(() => {
    if (token === themeSwitch) root.classList.remove('theme-switching')
  })
}

export function ThemeToggle({ className = 'ps-nav-link', iconVariant = 'wood', onThemeChange }) {
  const [theme, setTheme] = useState(readTheme)
  // 淡变要等一帧才换上新主题，连点时按上一次点出的主题往下数，不按还没换上的画面。
  const intended = useRef(theme)

  useEffect(() => {
    onThemeChange?.(theme)
  }, [theme, onThemeChange])

  useEffect(() => {
    function sync(event) {
      if (event.key !== themeKey && event.key !== null) return
      const current = readTheme()
      applyTheme(current)
      intended.current = current
      setTheme(current)
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [])

  function next() {
    const value = themeOrder[(themeOrder.indexOf(intended.current) + 1) % themeOrder.length]
    intended.current = value
    crossFadeTheme(() => {
      setTheme(value)
      applyTheme(value)
    })
    try {
      if (value === 'system') localStorage.removeItem(themeKey)
      else localStorage.setItem(themeKey, value)
    } catch { /* 只对这个标签页生效 */ }
  }

  return (
    <button
      type="button"
      className={`site-theme-toggle ${className}`}
      onClick={next}
      aria-label={`显示主题：${themeLabel[theme]}。点按切换`}
      title={`显示主题：${themeLabel[theme]}`}
    >
      {iconVariant === 'editorial'
        ? <EditorialThemeIcon theme={theme} />
        : <StudioInkMark name={themeIcon[theme]} size={20} />}
    </button>
  )
}

export function SignOutButton({ onError, className = 'ps-nav-link', label = '退出' }) {
  const { logout } = useAuth()
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [localError, setLocalError] = useState('')
  const signOutButton = useRef(null)
  const closeErrorButton = useRef(null)

  useEffect(() => {
    if (!confirming && !localError) return
    const timer = confirming ? window.setTimeout(() => setConfirming(false), SIGNOUT_CONFIRM_MS) : undefined
    function handleWindowKeyDown(event) {
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return
      setConfirming(false)
      if (localError) {
        if (document.activeElement === closeErrorButton.current) signOutButton.current?.focus({ preventScroll: true })
        setLocalError('')
      }
    }
    window.addEventListener('keydown', handleWindowKeyDown)
    return () => {
      window.clearTimeout(timer)
      window.removeEventListener('keydown', handleWindowKeyDown)
    }
  }, [confirming, localError])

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
        className={`site-signout ${className}`}
        ref={signOutButton}
        data-confirming={confirming || undefined}
        aria-label={confirming ? '再次点击确认退出登录' : '退出登录'}
        onClick={handleClick}
        onBlur={() => { if (!busy) setConfirming(false) }}
        disabled={busy}
        aria-busy={busy}
      >
        {busy ? '退出中…' : confirming ? '确认退出' : label}
      </button>
      {confirming && <span className="ps-sr-only" role="status">再次按此按钮退出，按 Esc 取消。</span>}
      {!onError && localError && (
        <div className="site-session-error">
          <p role="alert">{localError}</p>
          <button
            type="button"
            className="site-session-error-close"
            ref={closeErrorButton}
            aria-label="关闭会话提示"
            aria-keyshortcuts="Escape"
            title="关闭（Esc）"
            onClick={() => {
              signOutButton.current?.focus({ preventScroll: true })
              setLocalError('')
            }}
          >
            ×
          </button>
        </div>
      )}
    </>
  )
}

// 点了链接、新页面的代码还在路上：书眉下沿描一条墨线，去的那一栏先点上圆点（D-200）。
export function NavInk() {
  return useDestination() ? <span className="nav-ink" aria-hidden="true" /> : null
}

export function isHeadingTo(destination, path, end = false) {
  const pathname = destination?.pathname
  return pathname === path || (!end && pathname?.startsWith(`${path}/`)) || undefined
}

const HeaderSheets = createContext(null)

// 索引和排版共用一个打开位置。Tab 出去时不抢回焦点，Esc 则回到自己的按钮。
export function HeaderSheet({ className, buttonClass, panelClass, label, children, scrollOrigin }) {
  const { activeId, setActiveId } = useContext(HeaderSheets)
  const id = useId()
  const open = activeId === id
  const wrap = useRef(null)
  const button = useRef(null)
  const panel = useRef(null)
  const keyboard = useRef(false)

  useLayoutEffect(() => {
    if (!open) return
    panel.current.scrollTop = 0
    if (scrollOrigin) scrollOrigin.current = window.scrollY
    if (keyboard.current) panel.current.querySelector('a[href], input:checked')?.focus({ preventScroll: true })
  }, [open, scrollOrigin])

  useEffect(() => {
    if (!open) return undefined
    function close() {
      setActiveId((current) => current === id ? null : current)
    }
    function dismissOutside(event) {
      if (!wrap.current?.contains(event.target)) close()
    }
    function escape(event) {
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return
      event.preventDefault()
      close()
      button.current?.focus({ preventScroll: true })
    }
    function dismissAfterPage() {
      if (Math.abs(window.scrollY - scrollOrigin.current) < window.innerHeight) return
      close()
      if (wrap.current?.contains(document.activeElement)) button.current?.focus({ preventScroll: true })
    }
    document.addEventListener('pointerdown', dismissOutside)
    document.addEventListener('focusin', dismissOutside)
    window.addEventListener('blur', close)
    window.addEventListener('keydown', escape)
    if (scrollOrigin) window.addEventListener('scroll', dismissAfterPage, { passive: true })
    return () => {
      document.removeEventListener('pointerdown', dismissOutside)
      document.removeEventListener('focusin', dismissOutside)
      window.removeEventListener('blur', close)
      window.removeEventListener('keydown', escape)
      if (scrollOrigin) window.removeEventListener('scroll', dismissAfterPage)
    }
  }, [open, id, setActiveId, scrollOrigin])

  return (
    <div className={className} ref={wrap}>
      <button
        type="button"
        ref={button}
        className={`site-tool-btn ${buttonClass}`}
        aria-expanded={open}
        aria-controls={id}
        onClick={(event) => {
          keyboard.current = event.detail === 0
          setActiveId(open ? null : id)
        }}
      >
        {label}
      </button>
      <div id={id} ref={panel} className={panelClass} hidden={!open}>{children}</div>
    </div>
  )
}

function HeaderContent({
  navigation = false,
  variant = 'paper',
  leftExtra = null,
  scrolled = false,
  pastCover = false,
  going = false,
  headerRef,
  children,
}) {
  const { status, user } = useAuth()
  const { pathname } = useLocation()
  const destination = useDestination()
  const cinema = variant === 'cinema'
  const isHome = pathname === '/'
  const isAuthor = navigation && status === 'authenticated' && user?.role === 'system_admin'
  const [activeId, setActiveId] = useState(null)
  const [themePref, setThemePref] = useState(readTheme)
  // 索引和排版一样，往下读满一屏就自己收起，不一直挡着右上角的正文（D-153）。
  const indexOpenedAt = useRef(null)
  const context = `${pathname}:${isAuthor}`
  const [previousContext, setPreviousContext] = useState(context)
  if (previousContext !== context) {
    setPreviousContext(context)
    setActiveId(null)
  }

  const brandMarkup = (
    <>
      <span className="site-brand-mark" aria-hidden="true" />
      <span className="site-brand-wordmark">
        <span className="site-brand-cn">映墨</span>
        <span className="site-brand-en" lang="en">Yingmo.</span>
      </span>
    </>
  )

  const headerClasses = [
    'ps-header',
    'site-header',
    variant === 'split' ? 'site-header--split' : 'site-header--paper',
    cinema ? 'site-header--cinema' : '',
    scrolled ? 'is-scrolled' : '',
    pastCover ? 'is-past-cover' : '',
  ].filter(Boolean).join(' ')

  return (
    <>
      <a className="skip-link" href={cinema && isHome ? '#top' : '#main'}>跳到主要内容</a>
      <header
        className={headerClasses}
        ref={headerRef}
        data-has-nav={navigation || undefined}
        data-header-variant={variant}
        data-sheet-open={activeId ? 'true' : undefined}
        data-going={destination || going ? 'true' : undefined}
      >
        <div className="site-header-lead">
          {cinema && isHome
            ? (
              <a
                className="site-brand"
                href="/"
                aria-label="映墨首页"
                onClick={(event) => {
                  if (!isPlainLinkClick(event)) return
                  event.preventDefault()
                  clearReadingPosition('yingmoHome')
                  scrollToTop(document.getElementById('top'))
                }}
              >
                {brandMarkup}
              </a>
            )
            : <Link className="site-brand" to="/" aria-label="映墨首页">{brandMarkup}</Link>}
          {leftExtra}
        </div>

        <div className="site-header-paper">
          {navigation && (
            <nav className="public-nav" aria-label="阅读导航">
              <NavLink className="site-nav-link" to="/posts" caseSensitive data-going={isHeadingTo(destination, '/posts')}>文章</NavLink>
              <NavLink className="site-nav-link" to="/notes" caseSensitive data-going={isHeadingTo(destination, '/notes')}>随记</NavLink>
              <NavLink className="site-nav-link" to="/album" end caseSensitive data-going={isHeadingTo(destination, '/album', true)}>相册</NavLink>
              <NavLink className="site-nav-link" to="/archive" end caseSensitive data-going={isHeadingTo(destination, '/archive', true)}>归档</NavLink>
            </nav>
          )}

          <HeaderSheets.Provider value={{ activeId, setActiveId }}>
            <div className="site-header-utils">
              {navigation && (
                <NavLink className="site-tool-btn site-search-link" to="/search" end caseSensitive aria-label="搜索" title="搜索"
                  data-going={isHeadingTo(destination, '/search', true)}>
                  <EditorialSearchIcon />
                </NavLink>
              )}
              <ThemeToggle
                className="site-tool-btn"
                iconVariant="editorial"
                onThemeChange={setThemePref}
              />
              {(navigation || cinema) && (
                <>
                  <span className="site-tool-sep" aria-hidden="true" />
                  <HeaderSheet
                    className="site-index-wrap"
                    buttonClass="site-index-btn"
                    panelClass="site-index-sheet"
                    scrollOrigin={indexOpenedAt}
                    label={<>
                      <span>索引</span>
                      <span className="site-index-dots" aria-hidden="true"><i /><i /><i /></span>
                    </>}
                  >
                    <div className="site-sheet-head">
                      <span>索引</span>
                      <span>{themeLabel[themePref]}</span>
                    </div>
                    <nav className="site-sheet-links" aria-label="全站索引">
                      {SHEET_LINKS.map((item) => (
                        <NavLink
                          key={item.to}
                          to={item.to}
                          end={item.end}
                          caseSensitive
                          className="site-sheet-link"
                          onClick={() => setActiveId(null)}
                        >
                          <span>{item.label}</span>
                          {item.path && <span className="site-sheet-path">{item.path}</span>}
                        </NavLink>
                      ))}
                    </nav>
                    {isAuthor && (
                      <Link
                        className="site-sheet-link site-sheet-studio"
                        to="/studio"
                        onClick={() => setActiveId(null)}
                      >
                        <span>写作后台</span>
                        <span aria-hidden="true">→</span>
                      </Link>
                    )}
                  </HeaderSheet>
                </>
              )}
              {children}
            </div>
          </HeaderSheets.Provider>
        </div>

        {/* going：换年份、换标签、换搜索词时，页面没走，新内容在路上（D-201）。 */}
        {destination || going ? <span className="nav-ink" data-late={!destination || undefined} aria-hidden="true" /> : null}
      </header>
    </>
  )
}

export function Header({ children, navigation, variant = 'paper', leftExtra = null, scrolled = false, pastCover = false, going = false }) {
  const header = useRef(null)
  const chromeRef = useRef(null)
  // 封面书眉固定停留，由页面状态控制纸纱。
  useHeaderChrome(variant === 'paper' ? header : chromeRef)
  return (
    <HeaderContent
      headerRef={header}
      navigation={navigation}
      variant={variant}
      leftExtra={leftExtra}
      scrolled={scrolled}
      pastCover={pastCover}
      going={going}
    >
      {children}
    </HeaderContent>
  )
}
