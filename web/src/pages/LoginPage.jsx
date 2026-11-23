import { useRef } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { AuthError, AuthLayout, AuthReceipt, AuthSubmit } from '../app/auth/AuthLayout.jsx'
import { accountPage, readingDestination } from '../app/auth/reading-return.js'
import { useAuth } from '../app/auth/use-auth.js'
import { fieldError, useAccountAction } from '../data/useAccountAction.js'
import { CapsuleField } from '../ui/CapsuleField.jsx'
import { PasswordField } from '../ui/PasswordField.jsx'

export function LoginPage({ studio = false }) {
  const { login } = useAuth()
  const { search, state } = useLocation()
  const next = readingDestination(search)
  const presetIdentifier = typeof state?.identifier === 'string' ? state.identifier : ''
  const identifierField = useRef(null)
  const passwordField = useRef(null)
  const { busy, error, clear, run } = useAccountAction()
  const credentialsInvalid = error?.code === 'INVALID_CREDENTIALS'

  function submit(event) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const identifier = String(fields.get('identifier') || '').trim()
    const password = String(fields.get('password') || '')
    void run(async () => {
      if (!identifier) {
        identifierField.current?.focus()
        throw fieldError('identifier', '请输入用户名或邮箱。')
      }
      if (!password) {
        passwordField.current?.focus()
        throw fieldError('password', '请输入密码。')
      }
      try {
        await login(identifier, password)
      } catch (failure) {
        if (failure.code === 'INVALID_CREDENTIALS') {
          passwordField.current?.focus()
          passwordField.current?.select()
        }
        throw failure
      }
    })
  }

  return (
    <AuthLayout title="登录映墨" first="进入" last="映墨">
      {studio && <p className="auth-help">作者登录，进入写作后台。</p>}
      {state?.notice && <AuthReceipt>{state.notice}</AuthReceipt>}
      <form className="auth-form" onSubmit={submit} onChange={() => { if (error) clear() }} noValidate aria-busy={busy}>
        <CapsuleField
          ref={identifierField}
          label="账号"
          name="identifier"
          placeholder="用户名或邮箱"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          defaultValue={presetIdentifier}
          maxLength={254}
          required
          error={credentialsInvalid || error?.field === 'identifier' ? error.message : undefined}
        />
        <PasswordField
          ref={passwordField}
          label="密码"
          name="password"
          autoComplete="current-password"
          autoFocus={Boolean(presetIdentifier)}
          error={credentialsInvalid || error?.field === 'password' ? error.message : undefined}
        />
        <AuthError error={error} />
        <div className="auth-actions">
          <Link to={accountPage('/forgot-password', next)}>忘记密码</Link>
          <AuthSubmit busy={busy} label="登录" pending="正在登录…" />
        </div>
      </form>
      {!studio && <p className="auth-links">第一次来？<Link to={accountPage('/register', next)}>注册账号</Link></p>}
    </AuthLayout>
  )
}
