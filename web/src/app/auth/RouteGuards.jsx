import { useLayoutEffect, useState } from 'react'
import { Link, Navigate, Outlet, useLocation } from 'react-router-dom'
import { LoadingReflection } from '../../ui/LoadingReflection.jsx'
import { StatusArt } from '../../ui/StatusArt.jsx'
import { blockedArt } from '../../ui/statusArt/blocked.js'
import { disconnectedArt } from '../../ui/statusArt/disconnected.js'
import { restoreFocusFrom } from '../readingPosition.js'
import { Header } from '../Shell.jsx'
import { legacyReadingDestination, SPARK_PATH, sparkAccountPath, sparkDestination } from './spark-account.js'
import { useAuth } from './use-auth.js'
import '../../styles/status-pages.css'

function SessionLoading() {
  return (
    <div className="paper status-shell is-ready">
      <Header />
      <main className="status-loading-main" id="main">
        <div className="status-loading" role="status" aria-live="polite">
          <LoadingReflection />
          <p className="status-loading-wordmark">映墨</p>
          <span className="status-loading-rule" aria-hidden="true" />
          <p className="status-loading-note">稍等…</p>
        </div>
      </main>
    </div>
  )
}

function StudioReaderBlocked() {
  return (
    <div className="paper status-shell">
      <Header navigation />
      <main className="status-spread-main" id="main" tabIndex={-1}>
        <section className="status-spread" aria-labelledby="studio-blocked-title">
          <div className="status-art-col">
            <StatusArt art={blockedArt} />
          </div>
          <div className="status-copy-col">
            <p className="status-kicker">/studio</p>
            <h1 id="studio-blocked-title" className="status-heading">后台只有作者能进</h1>
            <p className="status-desc">当前登录的是续火花账号。</p>
            <div className="status-actions">
              <Link className="status-btn-solid" to="/posts">
                <span>返回文章</span>
                <span className="status-btn-arrow" aria-hidden="true">→</span>
              </Link>
              <Link className="status-btn-hairline" to="/album">看相册</Link>
            </div>
          </div>
        </section>
      </main>
    </div>
  )
}

function SessionStatus({ failed }) {
  const { error, retry } = useAuth()

  if (!failed) {
    return <SessionLoading />
  }
  return (
    <div className="paper status-shell">
      <Header />
      <main className="status-spread-main" id="main" tabIndex={-1}>
        <section className="status-spread" aria-labelledby="session-error-title">
          <div className="status-art-col">
            <StatusArt art={disconnectedArt} />
          </div>
          <div className="status-copy-col">
            <p className="status-kicker status-kicker--error">连接中断</p>
            <h1 id="session-error-title" className="status-heading">连不上</h1>
            <p className="status-desc">网络好像断了，稍后再试。</p>
            <p className="status-hint">{error?.message || '服务器没有回应。'}</p>
            <div className="status-actions">
              <button type="button" className="status-btn-solid" data-session-retry onClick={retry}>
                <span>重试</span>
                <span className="status-btn-arrow" aria-hidden="true">→</span>
              </button>
              <Link className="status-link" to="/">返回首页</Link>
            </div>
          </div>
        </section>
      </main>
    </div>
  )
}

export function SessionRecoveryFocus() {
  const { status, retryTrigger } = useAuth()
  const { key } = useLocation()

  useLayoutEffect(() => {
    const trigger = retryTrigger.current
    if (!trigger) return
    if (trigger.historyIndex !== window.history.state?.idx) {
      retryTrigger.current = null
      return
    }
    if (status === 'loading') return
    // 重试后可能先重定向，等目标页面的主区挂载再交还焦点。
    const main = document.querySelector('main#main')
    if (!main) return
    const target = main.querySelector('[data-session-retry]') ?? main
    if (target === main && !main.hasAttribute('tabindex')) main.tabIndex = -1
    restoreFocusFrom(trigger.element, target)
    retryTrigger.current = null
  }, [key, status, retryTrigger])

  return null
}

export function StudioAccess({ guest, children }) {
  const { status, user } = useAuth()
  if (status === 'loading' || status === 'error') return <SessionStatus failed={status === 'error'} />
  if (status === 'guest') return guest
  if (user.role === 'system_admin') return children
  return <StudioReaderBlocked />
}

// 登录页直接排在原地址上，地址随后换成登录页自己的。
// 先转地址的话，登录页代码没到时这里什么都没有，整屏是空的（D-200）。
export function SparkAccess({ guest }) {
  const { status, user } = useAuth()
  const { search, hash } = useLocation()
  if (status === 'loading' || status === 'error') return <SessionStatus failed={status === 'error'} />
  if (status === 'guest') {
    return (
      <>
        <Navigate to={sparkAccountPath('login', SPARK_PATH + search + hash)} replace />
        {guest}
      </>
    )
  }
  return <Outlet key={user.id} />
}

export function LoginAccess({ children }) {
  const { status } = useAuth()
  const { search } = useLocation()
  const [asked, setAsked] = useState(false)
  if (status === 'guest' && !asked) setAsked(true)
  if (status === 'loading' || status === 'error') return <SessionStatus failed={status === 'error'} />
  const entered = status === 'authenticated'
  // 刚登录成功时表单留在原处，等续火花的代码到了再换上，中间不空屏（D-200）。
  return (
    <>
      {entered && <Navigate to={sparkDestination(search)} replace />}
      {entered && !asked ? <SessionLoading /> : children}
    </>
  )
}

export function LegacyAccountAccess({ page }) {
  const { search, hash, state } = useLocation()
  const reading = page === 'login' && legacyReadingDestination(search)
  return <Navigate to={reading || { pathname: sparkAccountPath(page), search, hash }} state={state} replace />
}
