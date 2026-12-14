import { useLayoutEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { confirmPasswordReset, confirmRegistration } from '../api/client.js'
import { AuthError, AuthLayout, AuthReceipt, AuthSubmit } from '../app/auth/AuthLayout.jsx'
import { sparkAccountPath, sparkDestination } from '../app/auth/spark-account.js'
import { useAuth } from '../app/auth/use-auth.js'
import { restoreFocusFrom } from '../app/readingPosition.js'
import { fieldError, useAccountAction } from '../data/useAccountAction.js'
import { recoverArt } from '../ui/authArt/recover.js'
import { registerArt } from '../ui/authArt/register.js'
import { CapsuleField } from '../ui/CapsuleField.jsx'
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
  const restartLink = useRef(null)
  const invalidLinkTrigger = useRef(null)

  const next = sparkDestination(search)
  const validLink = /^[A-Za-z0-9_-]{43}$/.test(token) && error?.code !== 'INVALID_ACCOUNT_LINK'
  const restart = sparkAccountPath(registration ? 'register' : 'forgot-password', next)
  const restartLabel = registration ? '重新获取验证邮件' : '重新获取重置邮件'
  const charCount = [...passwordValue].length
  const lengthOk = charCount >= 8 && charCount <= 128
  const matchOk = Boolean(confirmValue) && passwordValue === confirmValue
  const usernameError = error?.field === 'username' || error?.code === 'USERNAME_TAKEN' ? error.message : undefined
  const passwordError = error?.field === 'password' ? error.message : undefined
  const confirmationError = error?.field === 'confirmation' ? error.message : undefined
  const fieldErrorShown = Boolean(usernameError || passwordError || confirmationError)

  useLayoutEffect(() => {
    if (validLink) return
    restoreFocusFrom(invalidLinkTrigger.current, restartLink.current)
    invalidLinkTrigger.current = null
  }, [validLink])

  function submit(event) {
    event.preventDefault()
    const form = event.currentTarget
    const originalFocus = document.activeElement
    const fields = new FormData(form)
    const username = String(fields.get('username') || '').trim()
    const password = String(fields.get('password') || '')
    const confirmation = String(fields.get('confirmation') || '')
    void run(async () => {
      if (registration && !USERNAME_RE.test(username)) {
        usernameField.current?.focus()
        throw fieldError('username', '需为 3–32 位字母、数字、_ 或 -。')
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
        // 浏览器里没有登录任何账号时，注册完直接登录进续火花；登录着别的账号就照旧让人自己选。
        account = registration
          ? await confirmRegistration(token, username, password, { signIn: status === 'guest' })
          : await confirmPasswordReset(token, password)
      } catch (failure) {
        if (failure?.code === 'INVALID_ACCOUNT_LINK') {
          const focused = document.activeElement
          if (form.contains(focused)) invalidLinkTrigger.current = focused
          else if (focused === document.body && form.contains(originalFocus)) invalidLinkTrigger.current = originalFocus
          discardToken?.()
        }
        if (failure?.code === 'USERNAME_TAKEN') {
          usernameField.current?.focus()
          usernameField.current?.select()
        }
        throw failure
      }
      discardToken?.()
      if (account.signedIn) {
        void navigate(next, { replace: true })
        return
      }
      const notice = registration ? '邮箱已验证。用刚设置的密码登录。' : '密码已更新。请用新密码登录。'
      const otherSignedIn = status === 'authenticated' && (registration || user?.id !== account.user_id)
      if (otherSignedIn) {
        setCompleted({ identifier: account.username, notice })
        return
      }
      void navigate(sparkAccountPath('login', next), {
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
      void navigate(sparkAccountPath('login', next), {
        replace: true,
        state: {
          identifier: completed.identifier,
          notice: completed.notice,
        },
      })
    })
  }

  const subtitle = !completed && validLink
    ? (registration ? '用这个邮箱注册，设置一个用户名和密码。' : '设置新密码后，请用新密码重新登录。')
    : undefined

  return (
    <AuthLayout
      title={registration ? '完成注册' : '设置新密码'}
      subtitle={subtitle}
      art={registration ? registerArt : recoverArt}
    >
      {completed ? (
        <div className="auth-stack">
          <AuthReceipt>
            {registration
              ? <>账号 <strong className="auth-literal" data-serif-skip="">{completed.identifier}</strong> 已完成注册。当前浏览器仍登录着 {user?.username ? <span className="auth-literal" data-serif-skip="">{user.username}</span> : '另一个账号'}。</>
              : <>账号 <strong className="auth-literal" data-serif-skip="">{completed.identifier}</strong> 的密码已更新。当前浏览器仍登录着 {user?.username ? <span className="auth-literal" data-serif-skip="">{user.username}</span> : '另一个账号'}。</>}
          </AuthReceipt>
          <AuthError error={error} />
          <div className="auth-actions">
            <Link className="auth-text-link" to={next}>用当前账号进入续火花</Link>
            <button type="button" className="auth-submit" onClick={switchAccount} disabled={busy}>
              <span>{busy ? '正在退出…' : '退出并登录该账号'}</span>
              <span className="auth-submit-arrow" aria-hidden="true">→</span>
            </button>
          </div>
        </div>
      ) : validLink ? (
        <form className="auth-form" onSubmit={submit} onChange={() => { if (error) clear() }} noValidate aria-busy={busy}>
          {registration && (
            <CapsuleField
              ref={usernameField}
              label="用户名"
              name="username"
              autoComplete="username"
              spellCheck={false}
              autoCapitalize="none"
              maxLength={32}
              placeholder="3–32 位 · 字母数字 _-"
              required
              error={usernameError}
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
            error={passwordError}
          />
          <PasswordField
            ref={confirmationField}
            label="确认密码"
            name="confirmation"
            autoComplete="new-password"
            placeholder="再输入一遍"
            value={confirmValue}
            onChange={(event) => setConfirmValue(event.currentTarget.value)}
            error={confirmationError}
          />
          <p className="auth-hints" aria-live="polite" aria-atomic="true">
            <span className={`auth-hint-item${lengthOk ? ' is-ok' : ''}`}>
              {lengthOk ? '长度已符合要求' : '8–128 个字符'}
            </span>
            <span className={`auth-hint-item${matchOk ? ' is-ok' : ''}`}>
              {matchOk ? '两次密码已一致' : '两次密码需一致'}
            </span>
          </p>
          <AuthError error={fieldErrorShown ? null : error} />
          <div className="auth-actions">
            <Link className="auth-text-link" to={restart}>{restartLabel}</Link>
            <AuthSubmit busy={busy} label={registration ? '创建账号' : '保存新密码'} pending={registration ? '正在创建…' : '正在保存…'} />
          </div>
        </form>
      ) : (
        <div className="auth-stack">
          <AuthError error={error || { message: '未找到有效链接，请从邮件中打开链接或重新申请。' }} />
          <div className="auth-actions">
            <Link className="auth-text-link" to={sparkAccountPath('login', next)}>返回登录</Link>
            <Link className="auth-submit" to={restart} ref={restartLink}>
              <span>{restartLabel}</span>
              <span className="auth-submit-arrow" aria-hidden="true">→</span>
            </Link>
          </div>
        </div>
      )}
    </AuthLayout>
  )
}
