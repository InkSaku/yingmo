import { useState } from 'react'
import { Header } from '../../app/Shell.jsx'
import { useAuth } from '../../app/auth/use-auth.js'
import { State } from '../../ui/Primitives.jsx'

export function StudioPage() {
  const { logout } = useAuth()
  const [leaving, setLeaving] = useState(false)
  const [error, setError] = useState('')

  async function signOut() {
    if (leaving) return
    setLeaving(true)
    setError('')
    try {
      await logout()
    } catch (failure) {
      setError(failure.message || '暂时无法退出，请稍后重试。')
      setLeaving(false)
    }
  }

  return (
    <div className="paper">
      <a className="skip-link" href="#main">跳到主要内容</a>
      <Header>
        <button type="button" className="ps-nav-link" onClick={signOut} disabled={leaving}>
          {leaving ? '正在退出…' : '退出'}
        </button>
      </Header>
      <main id="main" tabIndex={-1} className="ps-container status-page studio-page">
        <h1 className="ps-h2">写作后台</h1>
        <p className="ps-body ps-muted">写作功能准备中。</p>
        {error && <State kind="error">{error}</State>}
      </main>
    </div>
  )
}
