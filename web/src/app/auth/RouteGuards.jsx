import { useAuth } from './use-auth.js'
import { Header } from '../Shell.jsx'
import { State } from '../../ui/Primitives.jsx'

function SessionStatus({ failed }) {
  const { error, retry } = useAuth()
  return (
    <div className="paper">
      <Header />
      <main className="ps-container status-page">
        <h1 className="ps-h2">{failed ? '暂时无法连接映墨' : '正在打开映墨'}</h1>
        {failed && <State kind="error">{error?.message || '请稍后再试。'}</State>}
        {failed && <button type="button" className="ps-pill" onClick={retry}>重试</button>}
      </main>
    </div>
  )
}

export function StudioAccess({ guest, children }) {
  const { status } = useAuth()
  if (status === 'loading' || status === 'error') return <SessionStatus failed={status === 'error'} />
  return status === 'authenticated' ? children : guest
}
