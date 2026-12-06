import { Link } from 'react-router-dom'
import { useAuth } from '../app/auth/use-auth.js'
import { InkArrow } from './InkArrow.jsx'
import { InkWaveCanvas } from './InkWaveCanvas.jsx'

function scrollBackToTop() {
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  const main = document.getElementById('main') ?? document.getElementById('top')
  main?.focus({ preventScroll: true })
  window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' })
}

export function SiteFooter({ extra, horizon = true }) {
  const { status } = useAuth()
  return (
    <footer className="site-footer-wrap">
      {horizon && <InkWaveCanvas />}
      <div className="site-footer-colophon">
        <div className="site-footer-brand">
          <Link to="/" className="site-footer-mark" aria-label="映墨首页">
            <span className="site-footer-mark-zh">映墨</span>
            <span className="site-footer-mark-en" lang="en">Yingmo.</span>
          </Link>
          <span className="site-footer-tagline">随便看看</span>
        </div>

        <nav className="site-footer-links" aria-label="页脚导航">
          {extra && <div className="site-footer-extra">{extra}</div>}
          <Link to="/">首页</Link>
          {status === 'authenticated' && (
            <>
              <Link to="/posts">文章</Link>
              <Link to="/notes">随记</Link>
              <Link to="/album">相册</Link>
              <Link to="/archive">归档</Link>
              <Link to="/categories">分类</Link>
              <Link to="/tags">标签</Link>
              <Link to="/search">搜索</Link>
              <Link to="/about">关于</Link>
              <Link to="/tools/spark">续火花</Link>
            </>
          )}
        </nav>

        <div className="site-footer-end">
          <span className="site-footer-year">© 2026</span>
          <button type="button" className="wood-mini-btn site-footer-top-stamp" onClick={scrollBackToTop}>
            <InkArrow direction="up" size={18} />
            <span>回顶部</span>
          </button>
        </div>
      </div>
    </footer>
  )
}
