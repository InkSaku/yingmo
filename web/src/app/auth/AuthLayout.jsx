import { useRef } from 'react'
import { Header } from '../Shell.jsx'
import { useSettle } from '../../motion/usePaperMotion.js'
import { NotebookSticker } from '../../ui/Primitives.jsx'

export function AuthLayout({ title, first, last, children, footer }) {
  const page = useRef(null)
  useSettle(page)

  return (
    <div className="paper" ref={page}>
      <Header />
      <main className="ps-container auth-page" id="main">
        <div className="auth-lockup">
          <div className="auth-lockup__top">
            <h1 className="ps-monument" aria-label={title}>{first}</h1>
            <NotebookSticker tilt="-6deg" />
          </div>
          {children}
          <div className="ps-line-mask auth-lockup__end" aria-hidden="true">
            <span className="ps-monument ps-rise">{last}</span>
          </div>
        </div>
        <p className="ps-body ps-muted auth-foot">{footer}</p>
      </main>
    </div>
  )
}

export function AuthSubmit({ busy, label, pending }) {
  return (
    <button type="submit" className="ps-round" aria-label={busy ? pending : label} disabled={busy}>
      <span aria-hidden="true">{busy ? '…' : '→'}</span>
    </button>
  )
}
