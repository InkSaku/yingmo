import '@fontsource/noto-serif-sc/300.css'
import { useLayoutEffect, useRef } from 'react'
import { Header } from '../Shell.jsx'
import { AuthArt } from '../../ui/AuthArt.jsx'
import { loginArt } from '../../ui/authArt/login.js'
import '../../styles/auth.css'

export function AuthLayout({ title, subtitle, art = loginArt, children }) {
  const page = useRef(null)
  const heading = useRef(null)

  useLayoutEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' })
    if (!page.current?.contains(document.activeElement)) {
      heading.current?.focus({ preventScroll: true })
    }
  }, [title])

  return (
    <div className="auth-shell" ref={page}>
      <Header navigation />
      <main className="auth-page" id="main">
        <section className="auth-stage" aria-label={title}>
          <div className="auth-art-col">
            <AuthArt art={art} />
          </div>
          <div className="auth-form-col">
            <header className="auth-head">
              <h1 ref={heading} className="auth-title" tabIndex={-1}>{title}</h1>
              {subtitle && <p className="auth-sub">{subtitle}</p>}
            </header>
            <div className="auth-content">{children}</div>
          </div>
        </section>
      </main>
    </div>
  )
}

export function AuthSubmit({ busy, disabled = false, label, pending }) {
  return (
    <button type="submit" className="auth-submit" disabled={busy || disabled}>
      <span>{busy ? pending : label}</span>
      <span className="auth-submit-arrow" aria-hidden="true">→</span>
    </button>
  )
}

export function AuthError({ error }) {
  if (!error?.message) return null
  return <p className="auth-error" role="alert">{error.message}</p>
}

export function AuthReceipt({ children, className = '' }) {
  return (
    <div className={`auth-receipt ${className}`.trim()} role="status">
      <div className="auth-receipt__body">{children}</div>
    </div>
  )
}
