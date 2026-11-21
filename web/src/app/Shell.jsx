import { useEffect, useRef, useState } from 'react'
import { Link, NavLink } from 'react-router-dom'
import { useHeaderChrome } from '../motion/usePaperMotion.js'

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

function HeaderContent({ story = false, navigation = false, headerRef, onLatest, children }) {
  const wordmark = <><span>映墨</span><span lang="en">yingmo</span><span>一个人的博客</span></>

  return (
    <header className="ps-header site-header" ref={headerRef} data-ps-header={story ? '' : undefined}>
      {story
        ? <a className="ps-logo" href="#top" aria-label="映墨首页">{wordmark}</a>
        : <Link className="ps-logo" to="/" aria-label="映墨首页">{wordmark}</Link>}
      <div className="ps-nav">
        {navigation && (
          <nav className="public-nav" aria-label="公开导航">
            <Link className="ps-nav-link" to="/#latest" onClick={onLatest}>文章</Link>
            <NavLink className="ps-nav-link" to="/album" end caseSensitive>相册</NavLink>
          </nav>
        )}
        <ThemeToggle />
        {children}
      </div>
    </header>
  )
}

export function Header({ children, navigation }) {
  const header = useRef(null)
  useHeaderChrome(header)
  return <HeaderContent headerRef={header} navigation={navigation}>{children}</HeaderContent>
}

// 首页交给叙事引擎收起页头，并在夜章切换颜色。
export function StoryHeader({ onLatest }) {
  return <HeaderContent story navigation onLatest={onLatest} />
}
