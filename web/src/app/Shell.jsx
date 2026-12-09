import { useEffect, useId, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { useHeaderChrome } from '../motion/usePaperMotion.js'
import { StudioInkMark } from '../ui/StudioInkMarks.jsx'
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
  { to: '/tools/spark', label: '续火花', path: '/spark', end: true },
]
const GUEST_SHEET_LINKS = [
  HOME_LINK,
  { to: '/login', label: '登录', end: true },
  { to: '/register', label: '用邮箱注册', end: true },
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
function crossFadeTheme(change) {
  const root = document.documentElement
  if (!document.startViewTransition || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    change()
    return
  }
  root.classList.add('theme-switching')
  const transition = document.startViewTransition(() => flushSync(change))
  transition.finished.finally(() => root.classList.remove('theme-switching'))
}

export function ThemeToggle({ className = 'ps-nav-link', iconVariant = 'wood', onThemeChange }) {
  const [theme, setTheme] = useState(readTheme)

  useEffect(() => {
    onThemeChange?.(theme)
  }, [theme, onThemeChange])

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

export function SignOutButton({ onError, className = 'ps-nav-link' }) {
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
        {busy ? '退出中…' : confirming ? '确认退出' : '退出'}
      </button>
      {confirming && <span className="ps-sr-only" role="status">再次按此按钮退出，按 Esc 取消。</span>}
      {!onError && localError && (
        <div className="site-session-error">
          <p role="alert">{localError}</p>
          <button
            type="button"
            className="wood-mini-btn site-session-error-close"
            ref={closeErrorButton}
            aria-label="关闭会话提示"
            aria-keyshortcuts="Escape"
            title="关闭（Esc）"
            onClick={() => {
              signOutButton.current?.focus({ preventScroll: true })
              setLocalError('')
            }}
          >
            <StudioInkMark name="close" size={20} />
          </button>
        </div>
      )}
    </>
  )
}

function HeaderContent({
  navigation = false,
  variant = 'paper',
  leftExtra = null,
  scrolled = false,
  pastCover = false,
  headerRef,
  children,
}) {
  const { status, user } = useAuth()
  const { pathname } = useLocation()
  const cinema = variant === 'cinema'
  const isHome = pathname === '/'
  const readerNav = navigation && status === 'authenticated'
  const isAuthor = status === 'authenticated' && user?.role === 'system_admin'
  const [sheetOpen, setSheetOpen] = useState(false)
  const [themePref, setThemePref] = useState(readTheme)
  const [sessionError, setSessionError] = useState('')
  const sheetId = useId()
  const indexWrapRef = useRef(null)
  const indexBtnRef = useRef(null)
  const closeErrorBtnRef = useRef(null)

  const context = `${pathname}:${readerNav}`
  const [previousContext, setPreviousContext] = useState(context)
  if (previousContext !== context) {
    setPreviousContext(context)
    if (sheetOpen) setSheetOpen(false)
    if (sessionError) setSessionError('')
  }

  useEffect(() => {
    if (!sheetOpen) return undefined
    function handlePointerDown(event) {
      if (!indexWrapRef.current?.contains(event.target)) {
        setSheetOpen(false)
      }
    }
    function handleKeyDown(event) {
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return
      setSheetOpen(false)
      indexBtnRef.current?.focus({ preventScroll: true })
    }
    document.addEventListener('pointerdown', handlePointerDown)
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [sheetOpen])

  useEffect(() => {
    if (!sessionError) return undefined
    function handleKeyDown(event) {
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return
      if (document.activeElement === closeErrorBtnRef.current) indexBtnRef.current?.focus({ preventScroll: true })
      setSessionError('')
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [sessionError])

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
        data-has-nav={readerNav || undefined}
        data-header-variant={variant}
        data-sheet-open={sheetOpen ? 'true' : undefined}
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
          {readerNav && (
            <nav className="public-nav" aria-label="阅读导航">
              <NavLink className="site-nav-link" to="/posts" caseSensitive>文章</NavLink>
              <NavLink className="site-nav-link" to="/notes" caseSensitive>随记</NavLink>
              <NavLink className="site-nav-link" to="/album" end caseSensitive>相册</NavLink>
              <NavLink className="site-nav-link" to="/archive" end caseSensitive>归档</NavLink>
            </nav>
          )}

          <div className="site-header-utils">
            {readerNav && (
              <NavLink className="site-tool-btn site-search-link" to="/search" end caseSensitive aria-label="搜索" title="搜索">
                <EditorialSearchIcon />
              </NavLink>
            )}
            <ThemeToggle
              className="site-tool-btn"
              iconVariant="editorial"
              onThemeChange={setThemePref}
            />
            {(readerNav || cinema) && (
              <>
                <span className="site-tool-sep" aria-hidden="true" />
                <div className="site-index-wrap" ref={indexWrapRef}>
                  <button
                    type="button"
                    ref={indexBtnRef}
                    className="site-tool-btn site-index-btn"
                    aria-expanded={sheetOpen}
                    aria-controls={sheetId}
                    onClick={() => setSheetOpen((open) => !open)}
                  >
                    <span>索引</span>
                    <span className="site-index-dots" aria-hidden="true"><i /><i /><i /></span>
                  </button>

                  <div className="site-index-sheet" id={sheetId} hidden={!sheetOpen}>
                    <div className="site-sheet-head">
                      <span>索引</span>
                      <span>{themeLabel[themePref]}</span>
                    </div>
                    <nav className="site-sheet-links" aria-label="全站索引">
                      {(readerNav ? SHEET_LINKS : GUEST_SHEET_LINKS).map((item) => (
                        <NavLink
                          key={item.to}
                          to={item.to}
                          end={item.end}
                          caseSensitive
                          className="site-sheet-link"
                          onClick={() => setSheetOpen(false)}
                        >
                          <span>{item.label}</span>
                          {item.path && <span className="site-sheet-path">{item.path}</span>}
                        </NavLink>
                      ))}
                    </nav>
                    {readerNav && (
                      <div className="site-sheet-foot">
                        {isAuthor && (
                          <Link
                            className="site-sheet-link site-sheet-studio"
                            to="/studio"
                            onClick={() => setSheetOpen(false)}
                          >
                            <span>写作后台</span>
                            <span aria-hidden="true">→</span>
                          </Link>
                        )}
                        <span className="site-sheet-user">
                          {isAuthor ? '作者已登录' : '读者已登录'}
                        </span>
                        <SignOutButton
                          className="site-sheet-signout"
                          onError={(msg) => {
                            setSessionError(msg)
                            if (msg) setSheetOpen(false)
                          }}
                        />
                      </div>
                    )}
                  </div>
                </div>
              </>
            )}
            {children}
          </div>
        </div>

        {sessionError && (
          <div className="site-session-error">
            <p role="alert">{sessionError}</p>
            <button
              type="button"
              className="site-session-error-close"
              ref={closeErrorBtnRef}
              aria-label="关闭会话提示"
              aria-keyshortcuts="Escape"
              title="关闭（Esc）"
              onClick={() => {
                indexBtnRef.current?.focus({ preventScroll: true })
                setSessionError('')
              }}
            >
              ×
            </button>
          </div>
        )}
      </header>
    </>
  )
}

export function Header({ children, navigation, variant = 'paper', leftExtra = null, scrolled = false, pastCover = false }) {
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
    >
      {children}
    </HeaderContent>
  )
}
