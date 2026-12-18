import { useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { AuthError, AuthLayout, AuthReceipt, AuthSubmit } from '../app/auth/AuthLayout.jsx'
import { sparkAccountPath, sparkDestination } from '../app/auth/spark-account.js'
import { useAuth } from '../app/auth/use-auth.js'
import { fieldError, useAccountAction } from '../data/useAccountAction.js'
import { loginArt } from '../ui/authArt/login.js'
import { CapsuleField } from '../ui/CapsuleField.jsx'
import { PasswordField } from '../ui/PasswordField.jsx'

const endedNotices = {
  SESSION_ENDED: '登录已过期，请重新登录。',
  SESSION_REVOKED: '登录已失效，请重新登录。',
  LOGOUT_ELSEWHERE: '已在另一个标签页退出登录。',
}

export function LoginPage({ studio = false }) {
  const { login, ended } = useAuth()
  const { search, state } = useLocation()
  const next = sparkDestination(search)
  const presetIdentifier = typeof state?.identifier === 'string' ? state.identifier : ''
  const notice = state?.notice ?? endedNotices[ended]
  const identifierField = useRef(null)
  const passwordField = useRef(null)
  const { busy, error, clear, run } = useAccountAction()
  // 登录成功到下一页排出来之间，按钮一直写着「正在登录…」。
  const [entered, setEntered] = useState(false)
  const credentialsInvalid = error?.code === 'INVALID_CREDENTIALS'
  // 账号或密码错误时两栏都标红，那句话写在密码栏：焦点和选区都落在那里。
  const passwordError = credentialsInvalid || error?.field === 'password' ? error.message : undefined
  const identifierError = error?.field === 'identifier' ? error.message : undefined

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
        setEntered(true)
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
    <AuthLayout
      title={studio ? '写作后台' : '登录续火花'}
      subtitle={studio ? '只有作者能进。' : '登录后管理你的好友和发送计划。'}
      art={loginArt}
    >
      {notice && <AuthReceipt>{notice}</AuthReceipt>}
      <form className="auth-form" onSubmit={submit} onChange={() => { if (error) clear() }} noValidate aria-busy={busy || entered}>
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
          invalid={credentialsInvalid}
          error={identifierError}
        />
        <PasswordField
          ref={passwordField}
          label="密码"
          name="password"
          autoComplete="current-password"
          autoFocus={Boolean(presetIdentifier)}
          error={passwordError}
        />
        <AuthError error={identifierError || passwordError ? null : error} />
        <div className="auth-actions">
          {!studio && <Link className="auth-text-link" to={sparkAccountPath('forgot-password', next)}>忘记密码</Link>}
          <AuthSubmit busy={busy || entered} label="登录" pending="正在登录…" />
        </div>
      </form>
      {!studio && (
        <p className="auth-links">
          第一次使用？<Link className="auth-text-link" to={sparkAccountPath('register', next)}>注册账号</Link>
        </p>
      )}
    </AuthLayout>
  )
}
