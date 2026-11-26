import { useState } from 'react'
import { CapsuleField } from './CapsuleField.jsx'

export function PasswordField(props) {
  const [visible, setVisible] = useState(false)
  return (
    <CapsuleField {...props} type={visible ? 'text' : 'password'} spellCheck={false} autoCapitalize="none" required
      end={
        <button type="button" className="wood-mini-btn capsule-field__toggle" aria-pressed={visible}
          aria-label={visible ? '隐藏密码' : '显示密码'} onClick={() => setVisible((value) => !value)}>
          {visible ? '隐藏' : '显示'}
        </button>
      }
    />
  )
}
