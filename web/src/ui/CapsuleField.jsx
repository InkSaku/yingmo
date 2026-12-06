import { forwardRef, useId } from 'react'

/*
 * 极简底线信笺输入框：认证页（登录、注册、找回密码、邮件链接）共用。
 * 保留点击空白处落焦、aria-invalid 与无障碍错误关联。
 */
export const CapsuleField = forwardRef(function CapsuleField({ label, end, error, className = '', ...input }, ref) {
  const id = useId()
  const errorId = `${id}-error`

  function focusInput(event) {
    if (event.target.closest('button, input, label')) return
    event.preventDefault()
    event.currentTarget.querySelector('input')?.focus()
  }

  return (
    <div className={`auth-field ${error ? 'is-invalid' : ''} ${className}`.trim()} onMouseDown={focusInput}>
      <label className="auth-field__label" htmlFor={id}>{label}</label>
      <div className="auth-field__row">
        <input
          ref={ref}
          id={id}
          className="auth-field__input"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          {...input}
        />
        {end}
      </div>
      {error && <span id={errorId} className="ps-sr-only">{error}</span>}
    </div>
  )
})
