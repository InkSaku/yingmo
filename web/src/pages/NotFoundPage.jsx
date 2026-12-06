import '@fontsource/noto-serif-sc/300.css'
import { Link, useLocation } from 'react-router-dom'
import { Header } from '../app/Shell.jsx'
import { useAuth } from '../app/auth/use-auth.js'
import { StatusArt } from '../ui/StatusArt.jsx'
import { notFoundArt } from '../ui/statusArt/notFound.js'
import '../styles/status-pages.css'

export function NotFoundPage() {
  const { status } = useAuth()
  const { pathname } = useLocation()

  return (
    <div className="paper status-shell">
      <Header navigation />
      <main id="main" tabIndex={-1} className="status-spread-main">
        <section className="status-spread" aria-labelledby="not-found-heading">
          <div className="status-art-col">
            <StatusArt art={notFoundArt} />
          </div>
          <div className="status-copy-col">
            <p className="status-kicker">{pathname}</p>
            <p className="status-code">404</p>
            <h1 id="not-found-heading" className="status-heading status-heading--sub">没有这一页。</h1>
            <p className="status-desc">地址可能写错了，或者这篇还没公开。</p>
            <div className="status-actions">
              <Link className="status-btn-solid" to="/">
                <span>返回首页</span>
                <span className="status-btn-arrow" aria-hidden="true">→</span>
              </Link>
              {status === 'authenticated' && (
                <Link className="status-link" to="/posts">去读文章</Link>
              )}
            </div>
          </div>
        </section>
      </main>
    </div>
  )
}
