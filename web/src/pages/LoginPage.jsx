import { useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { Header } from '../app/Shell.jsx'
import { useAuth } from '../app/auth/use-auth.js'
import { useSettle } from '../motion/usePaperMotion.js'
import { CapsuleField } from '../ui/CapsuleField.jsx'
import { NotebookSticker } from '../ui/Primitives.jsx'

/*
 * 登录 /login（三问见 ROADMAP S1 认证页）
 * 唯一任务：用已有账号进入映墨。
 * 构图与游客首页的巨字收尾相同：「进入」两枚胶囊「映墨」；从那里填的用户名会带过来。
 * 注册、忘记密码等页面做好后，入口放在底部那行小字里（D-028：没做好的页面不放入口）。
 */
export function LoginPage() {
  const { login } = useAuth()
  const { state } = useLocation()
  const presetIdentifier = typeof state?.identifier === 'string' ? state.identifier : ''
  const page = useRef(null)
  const password = useRef(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  useSettle(page)

  async function submit(event) {
    event.preventDefault()
    if (busy) return
    const fields = new FormData(event.currentTarget)
    const identifier = String(fields.get('identifier') || '').trim()
    const secret = String(fields.get('password') || '')
    if (!identifier || !secret) {
      setError(identifier ? '还差密码。' : '先写下你的用户名或邮箱。')
      return
    }
    setBusy(true)
    setError('')
    try {
      await login(identifier, secret) // 成功后由路由守卫带去 /home（或原来要去的页面）
    } catch (failure) {
      setError(failure.message || '暂时登录不了，请稍后再试。')
      password.current?.select()
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="paper login-page" ref={page}>
      <Header />
      <main className="ps-container login" id="main">
        <div className="login-monument">
          <div className="login-monument__top">
            <h1 className="ps-monument" aria-label="登录映墨">进入</h1>
            <NotebookSticker tilt="-6deg" />
          </div>

          <form className="login-form ps-fade-up" onSubmit={submit} noValidate aria-busy={busy}>
            <CapsuleField
              label="账号"
              name="identifier"
              placeholder="用户名或邮箱"
              defaultValue={presetIdentifier}
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              required
              error={error || undefined}
            />
            <CapsuleField
              ref={password}
              label="密码"
              name="password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              autoFocus={Boolean(presetIdentifier)}
              required
              error={error || undefined}
              end={
                <>
                  <button
                    type="button"
                    className="ps-chip capsule-field__toggle"
                    aria-pressed={showPassword}
                    onClick={() => setShowPassword((v) => !v)}
                  >
                    {showPassword ? '隐藏' : '显示'}
                  </button>
                  <button type="submit" className="ps-round" aria-label={busy ? '正在登录' : '登录'} disabled={busy}>
                    {busy ? '…' : '→'}
                  </button>
                </>
              }
            />
            <p className="login-error" role="alert">{error}</p>
          </form>

          <div className="ps-line-mask login-monument__end" aria-hidden="true">
            <span className="ps-monument ps-rise">映墨</span>
          </div>
        </div>

        <p className="ps-body ps-muted login-foot">映墨只接受邀请。还没有账号的话，向邀请你的朋友要一个邀请码。</p>
      </main>
    </div>
  )
}
