import { Link } from 'react-router-dom'
import { Header } from '../app/Shell.jsx'

export function NotFoundPage() {
  return (
    <div className="paper">
      <Header />
      <main className="ps-container status-page">
        <h1 className="ps-h2">404</h1>
        <p className="ps-body ps-muted">这个页面不存在。</p>
        <Link className="ps-pill" to="/">
          返回首页 <span className="ps-arrow" aria-hidden="true">→</span>
        </Link>
      </main>
    </div>
  )
}
