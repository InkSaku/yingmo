import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { AuthLayout, AuthSubmit } from '../app/auth/AuthLayout.jsx'
import { usePasswordReset } from '../data/useAccountAction.js'
import { CapsuleField } from '../ui/CapsuleField.jsx'

export function ResetPasswordPage({ token, discardToken }) {
  const { busy, error, result, run, clear } = usePasswordReset()
  const [mismatch, setMismatch] = useState('')
  const confirmation = useRef(null)
  const completed = result?.password_reset === true
  const canReset = token && !completed && error?.code !== 'INVALID_OR_EXPIRED_TOKEN'

  async function submit(event) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const password = String(fields.get('password'))
    if (password !== fields.get('confirm_password')) {
      setMismatch('两次输入的密码不一致。')
      confirmation.current?.focus()
      return
    }
    if (await run(token, password)) discardToken()
  }

  function edit() {
    setMismatch('')
    clear()
  }

  return (
    <AuthLayout
      title="重置密码"
      first="重置"
      last="密码"
      footer={<>{!completed && <><Link to="/forgot-password">重新申请重置邮件</Link> · </>}<Link to="/login">返回登录</Link></>}
    >
      {canReset ? (
        <form className="ps-auth-form ps-fade-up" aria-busy={busy} onSubmit={submit} onChange={edit}>
          <CapsuleField
            label="新密码"
            name="password"
            type="password"
            placeholder="8–128 个字符"
            autoComplete="new-password"
            minLength={8}
            maxLength={128}
            required
          />
          <CapsuleField
            ref={confirmation}
            label="确认密码"
            name="confirm_password"
            type="password"
            autoComplete="new-password"
            maxLength={128}
            required
            error={mismatch || undefined}
            end={<AuthSubmit busy={busy} label="保存新密码" pending="正在保存新密码" />}
          />
          <p className="ps-auth-error" role="alert">{mismatch || error?.message}</p>
        </form>
      ) : (
        <div className="ps-auth-form ps-fade-up">
          {completed
            ? <p className="ps-body ps-auth-message" role="status">密码已更新。请使用新密码登录。</p>
            : <p className="ps-auth-error" role="alert">{error?.message || '缺少有效的重置链接，请重新申请。'}</p>}
        </div>
      )}
    </AuthLayout>
  )
}
