import { useRef } from 'react'
import { Link } from 'react-router-dom'
import { Header } from '../app/Shell.jsx'
import { useAuth } from '../app/auth/use-auth.js'
import notFoundArt from '../assets/illustration/not-found.jpg'
import { useReveal, useSettle } from '../motion/usePaperMotion.js'
import { InkArrow } from '../ui/InkArrow.jsx'
import '../styles/not-found.css'

export function NotFoundPage() {
  const root = useRef(null)
  const { status } = useAuth()
  useSettle(root)
  useReveal(root)

  return (
    <div className="paper" ref={root}>
      <Header navigation />
      <main id="main" tabIndex={-1} className="ps-container status-page not-found-page">
        <div className="not-found-copy settle">
          <h1 className="ps-page-title">404</h1>
          <p className="ps-body">这一页出去走走了。</p>
          <p className="ps-body ps-muted not-found-hint">地址可能写错了，或者这篇内容还没有公开。</p>
          <div className="not-found-actions">
            <Link className="wood-cta" to="/">
              <span>返回首页</span>
              <span className="wood-cta-arrow" aria-hidden="true"><InkArrow size={16} /></span>
            </Link>
            {status === 'authenticated' && <Link className="status-link" to="/posts">去读文章</Link>}
          </div>
        </div>
        <figure className="not-found-art ps-reveal">
          <img src={notFoundArt} alt="一本摊开的书，撕下的一页变成背着小包走路的纸人"
            width="1600" height="900" decoding="async" />
        </figure>
      </main>
    </div>
  )
}
