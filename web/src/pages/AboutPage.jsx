import { useLayoutEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { Header } from '../app/Shell.jsx'
import { useAuth } from '../app/auth/use-auth.js'
import { useReveal, useSettle } from '../motion/usePaperMotion.js'
import { NotebookSticker } from '../ui/Primitives.jsx'

const sections = [
  {
    title: '为什么存在',
    text: '想把写过的文字、拍过的照片和共同经历长久留下。',
  },
  {
    title: '记录什么',
    text: '技术文章、学习笔记、随笔、摄影、旅行、校园、成长经历和共同回忆，都可以成为映墨中的内容。',
  },
  {
    title: '谁能进入',
    text: '使用朋友给你的邀请码注册，登录后阅读向你开放的内容，以及你创建或加入的合集。',
  },
]

export function AboutPage() {
  const root = useRef(null)
  const { status } = useAuth()
  const signedIn = status === 'authenticated'

  useLayoutEffect(() => {
    if (!window.location.hash) window.scrollTo(0, 0)
  }, [])
  useSettle(root)
  useReveal(root)

  return (
    <div className="paper" ref={root}>
      <a className="skip-link" href="#main">跳到主要内容</a>
      <Header />
      <main id="main" className="ps-container about-page" tabIndex={-1}>
        <div className="ps-hero-top">
          <h1 className="ps-page-title">关于映墨</h1>
          <NotebookSticker />
        </div>
        <div className="about-page__intro">
          <p className="ps-serif-lead ps-fade-up">映墨是受邀朋友共同记录生活的地方。</p>
          <div className="about-page__actions">
            <Link className="ps-pill" to={signedIn ? '/home' : '/register'}>
              <span>{signedIn ? '回到近况' : '邀请码注册'}</span>
              <span className="ps-arrow" aria-hidden="true">→</span>
            </Link>
            {!signedIn && <Link className="ps-chip" to="/login">登录</Link>}
          </div>
        </div>
        {sections.map(({ title, text }) => (
          <section className="ps-rule-head about-page__row ps-reveal" key={title}>
            <h2 className="ps-h3">{title}</h2>
            <p className="ps-lede">{text}</p>
          </section>
        ))}
      </main>
    </div>
  )
}
