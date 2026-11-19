import { useRef, useState } from 'react'
import { AuthLayout, AuthSubmit } from '../app/auth/AuthLayout.jsx'
import { useAuth } from '../app/auth/use-auth.js'
import { CapsuleField } from '../ui/CapsuleField.jsx'

export function LoginPage() {
  const { login } = useAuth()
  const password = useRef(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [showPassword, setShowPassword] = useState(false)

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
      await login(identifier, secret)
    } catch (failure) {
      setError(failure.message || '暂时登录不了，请稍后再试。')
      password.current?.select()
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthLayout title="登录映墨" first="进入" last="映墨">
      <form className="auth-form ps-fade-up" onSubmit={submit} noValidate aria-busy={busy}>
        <CapsuleField
          label="账号"
          name="identifier"
          placeholder="用户名或邮箱"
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
              <AuthSubmit busy={busy} label="登录" pending="正在登录" />
            </>
          }
        />
        <p className="auth-error" role="alert">{error}</p>
      </form>
    </AuthLayout>
  )
}
