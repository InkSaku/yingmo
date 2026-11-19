import { forwardRef, useId } from 'react'

/*
 * 胶囊输入框：纸上的白色药丸（深色模式下是抬起的墨色），左边是标签，右边可以放「显示」小按钮或提交圆钮。
 * 来自 paper-story-ui 的胶囊表单；认证页（登录、注册、找回密码）共用。
 * 点胶囊的空白处也会把光标放进输入框；里面的按钮照常点。
 */
export const CapsuleField = forwardRef(function CapsuleField({ label, end, error, className = '', ...input }, ref) {
  const id = useId()
  const errorId = `${id}-error`

  function focusInput(event) {
    if (event.target.closest('button, input, label')) return
    event.preventDefault() // 否则 mousedown 的默认行为会把焦点又挪走
    event.currentTarget.querySelector('input')?.focus()
  }

  return (
    <div className={`capsule-field ${error ? 'is-invalid' : ''} ${className}`} onMouseDown={focusInput}>
      <label className="capsule-field__label" htmlFor={id}>{label}</label>
      <input
        ref={ref}
        id={id}
        className="capsule-field__input"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        {...input}
      />
      {end}
      {error && <span id={errorId} className="ps-sr-only">{error}</span>}
    </div>
  )
})
