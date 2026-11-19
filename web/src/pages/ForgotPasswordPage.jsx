import { Link } from 'react-router-dom'
import { AuthLayout, AuthSubmit } from '../app/auth/AuthLayout.jsx'
import { usePasswordResetRequest } from '../data/useAccountAction.js'
import { CapsuleField } from '../ui/CapsuleField.jsx'

export function ForgotPasswordPage() {
  const { busy, error, result, run, clear } = usePasswordResetRequest()

  function submit(event) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    void run(String(form.get('email')).trim())
  }

  return (
    <AuthLayout title="忘记密码" first="找回" last="密码" footer={<Link to="/login">返回登录</Link>}>
      <form className="ps-auth-form ps-fade-up" aria-busy={busy} onSubmit={submit} onChange={clear}>
        <CapsuleField
          label="注册邮箱"
          name="email"
          type="email"
          autoComplete="email"
          maxLength={254}
          required
          readOnly={busy}
          end={<AuthSubmit busy={busy} label="发送重置邮件" pending="正在发送重置邮件" />}
        />
        <p className="ps-body ps-auth-message" role="status">
          {result
            ? '如果这个邮箱可以用于找回密码，你会收到重置邮件。请检查收件箱和垃圾邮件。'
            : '收到邮件后，打开其中的链接设置新密码。'}
        </p>
        <p className="ps-auth-error" role="alert">{error?.message}</p>
      </form>
    </AuthLayout>
  )
}
