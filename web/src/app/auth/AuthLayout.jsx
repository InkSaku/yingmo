import { useLayoutEffect, useRef } from 'react'
import { Header } from '../Shell.jsx'
import { useSettle } from '../../motion/usePaperMotion.js'
import { InkArrow } from '../../ui/InkArrow.jsx'
import { InkDropSticker } from '../../ui/Primitives.jsx'

export function AuthLayout({ title, first, last, children }) {
  const page = useRef(null)
  const heading = useRef(null)
  useSettle(page)
  useLayoutEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' })
    if (!page.current?.contains(document.activeElement)) {
      heading.current?.focus({ preventScroll: true })
    }
  }, [title])

  return (
    <div className="paper" ref={page}>
      <Header />
      <main className="ps-container auth-page" id="main">
        <div className="auth-lockup">
          <div className="auth-lockup__top">
            <h1 ref={heading} className="ps-monument" aria-label={title} tabIndex={-1}>{first}</h1>
            <InkDropSticker tilt="7deg" />
          </div>
          <div className="auth-content ps-fade-up">{children}</div>
          <div className="ps-line-mask auth-lockup__end" aria-hidden="true">
            <span className="ps-monument ps-rise">{last}</span>
          </div>
        </div>
      </main>
    </div>
  )
}

export function AuthSubmit({ busy, disabled = false, label, pending }) {
  return (
    <button type="submit" className="wood-cta auth-submit" disabled={busy || disabled}>
      <span>{busy ? pending : label}</span>
      <span className="wood-cta-arrow" aria-hidden="true"><InkArrow size={16} /></span>
    </button>
  )
}

export function AuthError({ error }) {
  return <p className="auth-error" role="alert">{error?.message}</p>
}

export function AuthReceipt({ children, className = '' }) {
  return (
    <div className={`auth-receipt ${className}`} role="status">
      <span className="auth-receipt__mark" aria-hidden="true">
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3.5 8.5 6.6 11.5 12.8 4.8" />
        </svg>
      </span>
      <div className="auth-receipt__body">{children}</div>
    </div>
  )
}
