import { useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { requestPasswordReset, requestRegistration } from '../api/account.js'
import { AuthError, AuthLayout, AuthReceipt, AuthSubmit } from '../app/auth/AuthLayout.jsx'
import { SPARK_PATH, sparkAccountPath, sparkDestination } from '../app/auth/spark-account.js'
import { fieldError, useAccountAction } from '../data/useAccountAction.js'
import { recoverArt } from '../ui/authArt/recover.js'
import { registerArt } from '../ui/authArt/register.js'
import { CapsuleField } from '../ui/CapsuleField.jsx'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const RESEND_COOLDOWN_MS = 60_000

export default function EmailRequestPage({ registration = false }) {
  const { search } = useLocation()
  const emailField = useRef(null)
  const { busy, error, clear, run } = useAccountAction()
  const [emailValue, setEmailValue] = useState('')
  const [sentTo, setSentTo] = useState('')
  const [deadlines, setDeadlines] = useState(() => new Map())
  const [now, setNow] = useState(Date.now)
  const next = sparkDestination(search)
  const idleLabel = registration ? '发送验证邮件' : '发送重置邮件'
  const currentEmail = emailValue.trim().toLowerCase()
  const deadline = deadlines.get(currentEmail) ?? 0
  const cooldown = Math.max(0, Math.ceil((deadline - now) / 1000))

  useEffect(() => {
    if (deadline <= now) return
    const timer = window.setTimeout(() => setNow(Date.now()), Math.min(1000, deadline - now))
    return () => window.clearTimeout(timer)
  }, [deadline, now])

  function handleEmailChange(event) {
    if (error) clear()
    setEmailValue(event.currentTarget.value)
    setNow(Date.now())
  }

  function submit(event) {
    event.preventDefault()
    const email = String(new FormData(event.currentTarget).get('email') || '').trim()
    const normalizedEmail = email.toLowerCase()
    if ((deadlines.get(normalizedEmail) ?? 0) > Date.now()) return
    void run(async () => {
      if (!EMAIL_RE.test(email) || email.length > 254) {
        emailField.current?.focus()
        throw fieldError('email', '请输入有效的邮箱地址。')
      }
      await (registration ? requestRegistration : requestPasswordReset)(email, next === SPARK_PATH ? undefined : next)
      const sentAt = Date.now()
      setDeadlines((previous) => new Map(previous).set(normalizedEmail, sentAt + RESEND_COOLDOWN_MS))
      setNow(sentAt)
      setSentTo(email)
    })
  }

  const submitLabel = cooldown > 0 ? `重新发送（${cooldown}s）` : deadline ? '重新发送' : idleLabel

  return (
    <AuthLayout
      title={registration ? '注册续火花' : '找回密码'}
      subtitle={registration ? '先验证邮箱，再设置用户名和密码。' : '填注册时用的邮箱，会收到一封重设密码的邮件。'}
      art={registration ? registerArt : recoverArt}
    >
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
          value={emailValue}
          onChange={handleEmailChange}
          error={error?.field === 'email' ? error.message : undefined}
          required
        />
        <AuthError error={error?.field === 'email' ? null : error} />
        {sentTo && (
          <AuthReceipt>
            {registration
              ? <>如果这个邮箱可以注册，验证邮件已发到 <strong className="auth-literal" data-serif-skip="">{sentTo}</strong>。没收到的话看看垃圾邮件。</>
              : <>如果这个邮箱注册过，重设邮件已发到 <strong className="auth-literal" data-serif-skip="">{sentTo}</strong>。没收到的话看看垃圾邮件。</>}
          </AuthReceipt>
        )}
        <div className="auth-actions">
          <Link className="auth-text-link" to={sparkAccountPath('login', next)}>返回登录</Link>
          <AuthSubmit busy={busy} disabled={cooldown > 0} label={submitLabel} pending="正在发送…" />
        </div>
      </form>
    </AuthLayout>
  )
}
