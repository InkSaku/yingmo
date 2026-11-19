import { useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { AuthLayout, AuthSubmit } from '../app/auth/AuthLayout.jsx'
import { useAuth } from '../app/auth/use-auth.js'
import { CapsuleField } from '../ui/CapsuleField.jsx'

/*
 * 登录 /login（三问见 ROADMAP S1 认证页）
 * 唯一任务：用已有账号进入映墨。
 * 构图与游客首页的巨字收尾相同：「进入」两枚胶囊「映墨」；从那里填的用户名会带过来。
 */
export function LoginPage() {
  const { login } = useAuth()
  const { state } = useLocation()
  const presetIdentifier = typeof state?.identifier === 'string' ? state.identifier : ''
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
      await login(identifier, secret) // 成功后由路由守卫带去 /home（或原来要去的页面）
    } catch (failure) {
      setError(failure.message || '暂时登录不了，请稍后再试。')
      password.current?.select()
    } finally {
      setBusy(false)
    }
  }

  return (
    <AuthLayout
      title="登录映墨"
      first="进入"
      last="映墨"
      footer={<>映墨只接受邀请。 <Link to="/register">邀请码注册</Link> · <Link to="/forgot-password">忘记密码</Link> · <Link to="/verify-email">邮箱验证</Link></>}
    >
      <form className="ps-auth-form ps-fade-up" onSubmit={submit} noValidate aria-busy={busy}>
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
              <AuthSubmit busy={busy} label="登录" pending="正在登录" />
            </>
          }
        />
        <p className="ps-auth-error" role="alert">{error}</p>
      </form>
    </AuthLayout>
  )
}
