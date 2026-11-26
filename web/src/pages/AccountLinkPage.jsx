import { useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { confirmRegistration } from '../api/account.js'
import { confirmPasswordReset } from '../api/client.js'
import { AuthError, AuthLayout, AuthReceipt, AuthSubmit } from '../app/auth/AuthLayout.jsx'
import { accountPage, readingDestination } from '../app/auth/reading-return.js'
import { useAuth } from '../app/auth/use-auth.js'
import { fieldError, useAccountAction } from '../data/useAccountAction.js'
import { CapsuleField } from '../ui/CapsuleField.jsx'
import { InkArrow } from '../ui/InkArrow.jsx'
import { PasswordField } from '../ui/PasswordField.jsx'

const USERNAME_RE = /^[a-zA-Z0-9_-]{3,32}$/

export default function AccountLinkPage({ registration = false, token = '', discardToken }) {
  const { search } = useLocation()
  const navigate = useNavigate()
  const { status, user, logout } = useAuth()
  const { busy, error, clear, run } = useAccountAction()
  const [completed, setCompleted] = useState(null)
  const [passwordValue, setPasswordValue] = useState('')
  const [confirmValue, setConfirmValue] = useState('')
  const usernameField = useRef(null)
  const passwordField = useRef(null)
  const confirmationField = useRef(null)

  const next = readingDestination(search)
  const validLink = /^[A-Za-z0-9_-]{43}$/.test(token) && error?.code !== 'INVALID_ACCOUNT_LINK'
  const restart = accountPage(registration ? '/register' : '/forgot-password', next)
  const restartLabel = registration ? '重新获取验证邮件' : '重新获取重置邮件'
  const charCount = [...passwordValue].length
  const lengthOk = charCount >= 8 && charCount <= 128
  const matchOk = Boolean(confirmValue) && passwordValue === confirmValue

  function submit(event) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const username = String(fields.get('username') || '').trim()
    const password = String(fields.get('password') || '')
    const confirmation = String(fields.get('confirmation') || '')
    void run(async () => {
      if (registration && !USERNAME_RE.test(username)) {
        usernameField.current?.focus()
        throw fieldError('username', '用户名需为 3–32 位字母、数字、_ 或 -。')
      }
      const length = [...password].length
      if (length < 8 || length > 128) {
        passwordField.current?.focus()
        throw fieldError('password', '密码需为 8–128 个字符。')
      }
      if (password !== confirmation) {
        confirmationField.current?.focus()
        throw fieldError('confirmation', '两次输入的密码不一致。')
      }
      let account
      try {
        account = registration
          ? (await confirmRegistration(token, username, password)).data
          : await confirmPasswordReset(token, password)
      } catch (failure) {
        if (failure?.code === 'INVALID_ACCOUNT_LINK') discardToken?.()
        if (failure?.code === 'USERNAME_TAKEN') {
          usernameField.current?.focus()
          usernameField.current?.select()
        }
        throw failure
      }
      discardToken?.()
      const notice = registration ? '邮箱已验证。用刚设置的密码登录。' : '密码已更新。请用新密码登录。'
      const otherSignedIn = status === 'authenticated' && (registration || user?.id !== account.user_id)
      if (otherSignedIn) {
        setCompleted({ identifier: account.username, notice })
        return
      }
      void navigate(accountPage('/login', next), {
        replace: true,
        state: {
          identifier: account.username,
          notice,
        },
      })
    })
  }

  function switchAccount() {
    if (!completed) return
    void run(async () => {
      await logout()
      void navigate(accountPage('/login', next), {
        replace: true,
        state: {
          identifier: completed.identifier,
          notice: completed.notice,
        },
      })
    })
  }

  return (
    <AuthLayout title={registration ? '完成注册' : '设置新密码'} first={registration ? '完成' : '设置'}
      last={registration ? '注册' : '新密码'}>
      {completed ? (
        <>
          <AuthReceipt>
            {registration
              ? <>账号 <strong>{completed.identifier}</strong> 已完成注册。当前浏览器仍登录着 {user?.username || '另一个账号'}。</>
              : <>账号 <strong>{completed.identifier}</strong> 的密码已更新。当前浏览器仍登录着 {user?.username || '另一个账号'}。</>}
          </AuthReceipt>
          <AuthError error={error} />
          <div className="auth-actions">
            <Link to={next}>继续当前账号阅读</Link>
            <button type="button" className="wood-cta" onClick={switchAccount} disabled={busy}>
              <span>{busy ? '正在退出…' : '退出并登录该账号'}</span>
              <span className="wood-cta-arrow" aria-hidden="true"><InkArrow size={16} /></span>
            </button>
          </div>
        </>
      ) : validLink ? (
        <>
          <p className="auth-help">{registration ? '用这个邮箱注册，设置一个用户名和密码。' : '设置新密码后，用新密码重新登录。'}</p>
          <form className="auth-form auth-form--wide-labels" onSubmit={submit} onChange={() => { if (error) clear() }} noValidate aria-busy={busy}>
            {registration && (
              <CapsuleField
                ref={usernameField}
                label="用户名"
                name="username"
                autoComplete="username"
                spellCheck={false}
                autoCapitalize="none"
                maxLength={32}
                placeholder="3–32 位字母、数字、_ 或 -"
                required
                error={error?.field === 'username' || error?.code === 'USERNAME_TAKEN' ? error.message : undefined}
              />
            )}
            <PasswordField
              ref={passwordField}
              label={registration ? '密码' : '新密码'}
              name="password"
              autoComplete="new-password"
              placeholder="8–128 个字符"
              value={passwordValue}
              onChange={(event) => setPasswordValue(event.currentTarget.value)}
              error={error?.field === 'password' ? error.message : undefined}
            />
            <PasswordField
              ref={confirmationField}
              label="确认密码"
              name="confirmation"
              autoComplete="new-password"
              placeholder="再输入一遍"
              value={confirmValue}
              onChange={(event) => setConfirmValue(event.currentTarget.value)}
              error={error?.field === 'confirmation' ? error.message : undefined}
            />
            <p className="auth-hints" aria-live="polite">
              <span className={lengthOk ? 'is-ok' : undefined}>{lengthOk ? '✓ ' : ''}8–128 个字符</span>
              <span aria-hidden="true">·</span>
              <span className={matchOk ? 'is-ok' : undefined}>{matchOk ? '✓ ' : ''}两次密码一致</span>
            </p>
            <AuthError error={error} />
            <div className="auth-actions">
              <Link to={restart}>{restartLabel}</Link>
              <AuthSubmit busy={busy} label={registration ? '创建账号' : '保存新密码'} pending="正在保存…" />
            </div>
          </form>
        </>
      ) : (
        <>
          <AuthError error={error || { message: '未找到有效链接，请从邮件中打开链接或重新申请。' }} />
          <div className="auth-actions">
            <Link to={accountPage('/login', next)}>返回登录</Link>
            <Link className="wood-cta" to={restart}>
              <span>{restartLabel}</span>
              <span className="wood-cta-arrow" aria-hidden="true"><InkArrow size={16} /></span>
            </Link>
          </div>
        </>
      )}
    </AuthLayout>
  )
}
