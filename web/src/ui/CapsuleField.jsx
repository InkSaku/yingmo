import { forwardRef, useId } from 'react'

/*
 * 极简底线信笺输入框：认证页（登录、注册、找回密码、邮件链接）共用。
 * 保留点击空白处落焦、aria-invalid 与无障碍错误关联。
 * 报错写在这一栏标签行的右端：紧挨着出错的输入框，又不另占一行，出现时不推动下面的字段和按钮。
 * invalid 只标红底线、不写字，用于同一句报错已经写在另一栏的情况（如账号或密码错误）。
 */
export const CapsuleField = forwardRef(function CapsuleField({ label, end, error, invalid = false, className = '', ...input }, ref) {
  const id = useId()
  const errorId = `${id}-error`
  const flagged = Boolean(error) || invalid

  function focusInput(event) {
    if (event.target.closest('button, input, label')) return
    event.preventDefault()
    event.currentTarget.querySelector('input')?.focus()
  }

  return (
    <div className={`auth-field ${flagged ? 'is-invalid' : ''} ${className}`.trim()} onMouseDown={focusInput}>
      <div className="auth-field__head">
        <label className="auth-field__label" htmlFor={id}>{label}</label>
        {error && <span id={errorId} className="auth-field__error" role="alert">{error}</span>}
      </div>
      <div className="auth-field__row">
        <input
          ref={ref}
          id={id}
          className="auth-field__input"
          aria-invalid={flagged ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          {...input}
        />
        {end}
      </div>
    </div>
  )
})
