import { Link, Navigate } from 'react-router-dom'
import { AuthLayout, AuthSubmit } from '../app/auth/AuthLayout.jsx'
import { useAuth } from '../app/auth/use-auth.js'
import { useRegistration } from '../data/useAccountAction.js'
import { CapsuleField } from '../ui/CapsuleField.jsx'

export function RegisterPage({ pending, failed }) {
  const { status } = useAuth()
  const { busy, error, result, run, clear } = useRegistration()
  const fieldErrors = Object.fromEntries((Array.isArray(error?.details) ? error.details : [])
    .filter((detail) => detail?.field && detail.message)
    .map(({ field, message }) => [field, message]))
  const validationMessage = Object.values(fieldErrors).join(' ')

  function submit(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    void run({
      invite_code: String(form.get('invite_code')).trim(),
      username: String(form.get('username')).trim(),
      nickname: String(form.get('nickname')).trim(),
      email: String(form.get('email')).trim(),
      password: String(form.get('password')),
    })
  }

  if (result) return <Navigate to="/verify-email" replace state={result} />
  // Registration itself establishes a session. Wait for its result before redirecting.
  if (!busy) {
    if (status === 'loading') return pending
    if (status === 'error') return failed
    if (status === 'authenticated') return <Navigate to="/home" replace />
  }

  return (
    <AuthLayout title="邀请码注册" first="加入" last="映墨" footer={<>已有账号？ <Link to="/login">返回登录</Link></>}>
      <form className="ps-auth-form ps-auth-form--registration ps-fade-up" aria-busy={busy} onSubmit={submit} onChange={clear}>
        <CapsuleField
          label="邀请码"
          name="invite_code"
          placeholder="朋友给你的邀请码"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          required
          error={fieldErrors.invite_code}
        />
        <CapsuleField
          label="用户名"
          name="username"
          placeholder="3–32 位，如 river_23"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          required
          minLength={3}
          maxLength={32}
          error={fieldErrors.username}
        />
        <CapsuleField label="昵称" name="nickname" autoComplete="nickname" required maxLength={50} error={fieldErrors.nickname} />
        <CapsuleField label="邮箱" name="email" type="email" autoComplete="email" required maxLength={254} error={fieldErrors.email} />
        <CapsuleField
          label="密码"
          name="password"
          type="password"
          placeholder="8–128 个字符"
          autoComplete="new-password"
          required
          minLength={8}
          maxLength={128}
          error={fieldErrors.password}
          end={<AuthSubmit busy={busy} label="创建账号" pending="正在创建账号" />}
        />
        <p className="ps-auth-error" role="alert">{validationMessage || error?.message}</p>
      </form>
    </AuthLayout>
  )
}
