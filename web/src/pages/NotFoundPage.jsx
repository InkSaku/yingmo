import { useRef } from 'react'
import { Link } from 'react-router-dom'
import { Header } from '../app/Shell.jsx'
import notFoundArt from '../assets/illustration/not-found.jpg'
import { useReveal } from '../motion/usePaperMotion.js'
import '../styles/not-found.css'

export function NotFoundPage() {
  const root = useRef(null)
  useReveal(root)

  return (
    <div className="paper" ref={root}>
      <Header navigation />
      <main className="ps-container status-page not-found-page">
        <div className="not-found-copy">
          <h1 className="ps-page-title">404</h1>
          <p className="ps-body ps-muted">这个页面不存在。</p>
          <Link className="ps-pill" to="/">
            返回首页 <span className="ps-arrow" aria-hidden="true">→</span>
          </Link>
        </div>
        <figure className="not-found-art ps-reveal">
          <img src={notFoundArt} alt="一本摊开的书，撕下的一页变成背着小包走路的纸人"
            width="1600" height="900" decoding="async" />
        </figure>
      </main>
    </div>
  )
}
