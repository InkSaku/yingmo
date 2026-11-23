import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { requestPasswordReset, requestRegistration } from '../api/account.js'
import { AuthError, AuthLayout, AuthReceipt, AuthSubmit } from '../app/auth/AuthLayout.jsx'
import { accountPage, readingDestination } from '../app/auth/reading-return.js'
import { fieldError, useAccountAction } from '../data/useAccountAction.js'
import { CapsuleField } from '../ui/CapsuleField.jsx'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const RESEND_COOLDOWN_SECONDS = 60

export default function EmailRequestPage({ registration = false }) {
  const { search } = useLocation()
  const emailField = useRef(null)
  const { busy, error, clear, run } = useAccountAction()
  const [sentTo, setSentTo] = useState('')
  const [cooldown, setCooldown] = useState(0)
  const next = readingDestination(search)
  const idleLabel = registration ? '发送验证邮件' : '发送重置邮件'

  useEffect(() => {
    if (cooldown <= 0) return
    const timer = window.setTimeout(() => setCooldown((seconds) => seconds - 1), 1000)
    return () => window.clearTimeout(timer)
  }, [cooldown])

  function handleEmailChange(event) {
    if (error) clear()
    const nextEmail = event.currentTarget.value.trim()
    if (cooldown > 0 && nextEmail !== sentTo) setCooldown(0)
  }

  function submit(event) {
    event.preventDefault()
    if (cooldown > 0) return
    const email = String(new FormData(event.currentTarget).get('email') || '').trim()
    void run(async () => {
      if (!EMAIL_RE.test(email) || email.length > 254) {
        emailField.current?.focus()
        throw fieldError('email', '请输入有效的邮箱地址。')
      }
      await (registration ? requestRegistration : requestPasswordReset)(email)
      setSentTo(email)
      setCooldown(RESEND_COOLDOWN_SECONDS)
    })
  }

  const submitLabel = cooldown > 0 ? `重新发送（${cooldown}s）` : sentTo ? '重新发送' : idleLabel

  return (
    <AuthLayout title={registration ? '注册映墨' : '找回密码'} first={registration ? '注册' : '找回'}
      last={registration ? '映墨' : '密码'}>
      <p className="auth-help">{registration ? '先验证邮箱，再设置用户名和密码。' : '填写注册时使用的邮箱，我们会发去重设密码的链接。'}</p>
      <form className="auth-form" onSubmit={submit} noValidate aria-busy={busy}>
        <CapsuleField
          ref={emailField}
          label="邮箱"
          name="email"
          type="email"
          placeholder="you@example.com"
          autoComplete="email"
          inputMode="email"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={254}
          onChange={handleEmailChange}
          error={error?.field === 'email' ? error.message : undefined}
          required
        />
        <AuthError error={error} />
        {sentTo && (
          <AuthReceipt>
            {registration
              ? <>邮箱可以注册时，验证链接已发往 <strong>{sentTo}</strong>。请检查收件箱和垃圾邮件。</>
              : <>邮箱关联了账号时，重置链接已发往 <strong>{sentTo}</strong>。请检查收件箱和垃圾邮件。</>}
          </AuthReceipt>
        )}
        <div className="auth-actions">
          <Link to={accountPage('/login', next)}>返回登录</Link>
          <AuthSubmit busy={busy} disabled={cooldown > 0} label={submitLabel} pending="正在发送…" />
        </div>
      </form>
    </AuthLayout>
  )
}
