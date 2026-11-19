import { Link, useLocation } from 'react-router-dom'
import { AuthLayout } from '../app/auth/AuthLayout.jsx'
import { useAuth } from '../app/auth/use-auth.js'
import { useEmailConfirmation, useVerificationResend } from '../data/useAccountAction.js'

export function VerifyEmailPage({ token, discardToken }) {
  const { state } = useLocation()
  const { user, status, retry } = useAuth()
  const confirmation = useEmailConfirmation()
  const resend = useVerificationResend()
  const authenticated = status === 'authenticated'
  const confirmed = confirmation.result?.email_verified === true
  const canConfirm = token && !confirmed && confirmation.error?.code !== 'INVALID_OR_EXPIRED_TOKEN'
  const needsVerification = authenticated && !user.email_verified && !resend.result?.email_verified
  const error = resend.error || (!resend.result && confirmation.error)

  async function confirm() {
    if (await confirmation.run(token)) discardToken()
  }

  function resendMail() {
    discardToken()
    confirmation.clear()
    void resend.run()
  }

  let message
  let action
  if (confirmed) {
    message = '邮箱已验证。现在可以用它找回密码。'
  } else if (canConfirm) {
    message = '确认后，就可以用这个邮箱找回密码。'
    action = (
      <button className="ps-pill" type="button" onClick={confirm} disabled={confirmation.busy}>
        {confirmation.busy ? '正在验证…' : '确认邮箱'} <span className="ps-arrow" aria-hidden="true">→</span>
      </button>
    )
  } else if (status === 'loading') {
    message = '正在确认登录状态…'
  } else if (status === 'error') {
    message = '暂时无法确认登录状态。也可以直接打开验证邮件中的链接。'
    action = <button className="ps-chip" type="button" onClick={retry}>重试</button>
  } else if (needsVerification) {
    if (resend.result) message = '验证邮件重发请求已收到。请检查收件箱和垃圾邮件。'
    else if (state?.verificationEmailSent === false) message = '账号已创建。验证邮件暂未发出，可以在这里重发。'
    else if (state?.verificationEmailSent === true) message = '账号已创建。请打开验证邮件中的链接。'
    else message = '请打开验证邮件中的链接。没有收到邮件，可以在这里重发。'
    action = (
      <button className="ps-pill" type="button" onClick={resendMail} disabled={resend.busy}>
        {resend.busy ? '正在请求…' : '重发验证邮件'} <span className="ps-arrow" aria-hidden="true">→</span>
      </button>
    )
  } else if (authenticated) {
    message = '当前账号的邮箱已验证。'
  } else {
    message = '请打开邮件中的验证链接。需要重发时，请先登录。'
  }

  return (
    <AuthLayout
      title="验证邮箱"
      first="验证"
      last="邮箱"
      footer={authenticated
        ? <Link to="/home">返回首页</Link>
        : <Link to="/login" state={{ from: confirmed ? '/home' : '/verify-email' }}>{confirmed || canConfirm ? '返回登录' : '登录以重发邮件'}</Link>}
    >
      <div className="ps-auth-form ps-fade-up" aria-busy={confirmation.busy || resend.busy}>
        <p className="ps-body ps-auth-message" role="status">{message}</p>
        {action}
        {error && <p className="ps-auth-error" role="alert">{error.message}</p>}
      </div>
    </AuthLayout>
  )
}
