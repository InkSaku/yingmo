import { useRef } from 'react'
import { Link, Navigate, Outlet, useLocation } from 'react-router-dom'
import { useSettle } from '../../motion/usePaperMotion.js'
import { useAuth } from './use-auth.js'
import { accountPage, readingDestination } from './reading-return.js'
import { InkArrow } from '../../ui/InkArrow.jsx'
import { Header } from '../Shell.jsx'

function PaperStatus({ eyebrow, title, body, actions, navigation = false, immediate = false }) {
  const root = useRef(null)
  useSettle(root)
  return (
    <div className={`paper${immediate ? ' is-ready' : ''}`} ref={root}>
      <Header navigation={navigation} />
      <main className="ps-container status-page status-page--centered" id="main">
        <div className={`status-card${immediate ? '' : ' ps-fade-up'}`}>
          {eyebrow && <p className="ps-eyebrow status-card__eyebrow">{eyebrow}</p>}
          <h1 className="status-card__title">{title}</h1>
          {body && <p className="ps-body ps-muted status-card__body">{body}</p>}
          {actions && <div className="status-card__actions">{actions}</div>}
        </div>
      </main>
    </div>
  )
}

function SessionStatus({ failed }) {
  const { error, retry } = useAuth()
  if (!failed) {
    return <PaperStatus immediate eyebrow="映墨" title="正在打开映墨…" body="正在确认你的登录状态。" />
  }
  return (
    <PaperStatus
      eyebrow="连接状态"
      title="暂时无法连接映墨"
      body={error?.message || '服务器暂时没有回应，请稍后再试一次。'}
      actions={(
        <>
          <button type="button" className="wood-cta" onClick={retry}>
            <span>重试</span>
            <span className="wood-cta-arrow" aria-hidden="true"><InkArrow size={16} /></span>
          </button>
          <Link className="status-link" to="/">返回首页</Link>
        </>
      )}
    />
  )
}

export function StudioAccess({ guest, children }) {
  const { status, user } = useAuth()
  if (status === 'loading' || status === 'error') return <SessionStatus failed={status === 'error'} />
  if (status === 'guest') return guest
  if (user.role === 'system_admin') return children
  return (
    <PaperStatus
      navigation
      eyebrow="访问说明"
      title="写作后台仅对作者开放"
      body="你现在登录的是读者账号，可以阅读公开文章、随记与相册。"
      actions={(
        <>
          <Link className="wood-cta" to="/posts">
            <span>返回文章</span>
            <span className="wood-cta-arrow" aria-hidden="true"><InkArrow size={16} /></span>
          </Link>
          <Link className="status-link" to="/album">逛逛相册</Link>
        </>
      )}
    />
  )
}

export function ReaderAccess() {
  const { status, user } = useAuth()
  const { pathname, search, hash } = useLocation()
  if (status === 'loading' || status === 'error') return <SessionStatus failed={status === 'error'} />
  if (status === 'guest') return <Navigate to={accountPage('/login', pathname + search + hash)} replace />
  return <Outlet key={user.id} />
}

export function LoginAccess({ children }) {
  const { status } = useAuth()
  const { search } = useLocation()
  if (status === 'loading' || status === 'error') return <SessionStatus failed={status === 'error'} />
  if (status === 'authenticated') return <Navigate to={readingDestination(search)} replace />
  return children
}
