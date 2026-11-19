import { useState } from 'react'
import { useLocation } from 'react-router-dom'
import { Header } from '../app/Shell.jsx'
import { useAuth } from '../app/auth/use-auth.js'
import { PhotoFrame, Pill, State, NotebookSticker, TextField } from '../ui/Primitives.jsx'
import fountain from '../assets/fountain.jpg'

export function LoginPage() {
  const { login } = useAuth()
  // 从游客首页的胶囊进来时，带着已经填好的用户名或邮箱
  const { state } = useLocation()
  const presetIdentifier = typeof state?.identifier === 'string' ? state.identifier : ''
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [showPassword, setShowPassword] = useState(false)

  async function submit(event) {
    event.preventDefault()
    if (busy) return
    const fields = new FormData(event.currentTarget)
    setBusy(true)
    setError('')
    try {
      await login(String(fields.get('identifier')).trim(), String(fields.get('password')))
    } catch (failure) {
      setError(failure.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <Header />
      <main className="wrap login-layout">
        <section className="login-copy settle" aria-labelledby="login-title">
          <h1 id="login-title">登录映墨</h1>
          <p className="login-intro">写字，也和朋友一起记录生活。</p>
          <form className="login-form" onSubmit={submit} aria-busy={busy}>
            <TextField label="用户名或邮箱" name="identifier" defaultValue={presetIdentifier} autoComplete="username" autoCapitalize="none" spellCheck={false} required />
            <TextField
              label="密码"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              autoFocus={Boolean(presetIdentifier)}
              required
              end={
                <button
                  type="button"
                  className="field__end"
                  aria-label={showPassword ? '隐藏密码' : '显示密码'}
                  onClick={() => setShowPassword(!showPassword)}
                >
                  {showPassword ? '隐藏' : '显示'}
                </button>
              }
            />
            {error && <State kind="error">{error}</State>}
            <Pill type="submit" disabled={busy}>{busy ? '正在登录…' : '登录'}</Pill>
          </form>
          <p className="login-note">映墨是一个邀请制的朋友记录空间。</p>
        </section>
        <figure className="login-visual settle">
          <PhotoFrame src={fountain} ratio="portrait" alt="" fetchPriority="high" />
          <div className="login-sticker"><NotebookSticker /></div>
        </figure>
      </main>
    </>
  )
}
