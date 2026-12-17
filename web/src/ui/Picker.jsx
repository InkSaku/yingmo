import { useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import '../styles/picker.css'

function PickerDialog({ label, hint, trigger, close, children }) {
  const ref = useRef(null)
  const title = useId()
  useLayoutEffect(() => {
    const dialog = ref.current
    const button = trigger.current
    dialog.showModal()
    dialog.querySelector('[data-initial]')?.focus({ preventScroll: true })
    return () => {
      dialog.close()
      button?.focus({ preventScroll: true })
    }
  }, [trigger])

  // 从发送计划等表单中打开时，输入、回车和 Esc 只交给最上层的选择器。
  return createPortal(
    <dialog ref={ref} className="picker-dialog" aria-labelledby={title}
      onKeyDown={event => {
        event.stopPropagation()
        if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') event.preventDefault()
      }}
      onCancel={event => {
        event.preventDefault()
        event.stopPropagation()
        close()
      }}
      onClick={event => {
        event.stopPropagation()
        if (event.target === event.currentTarget) close()
      }}>
      <div className="picker-sheet">
        <header>
          <h2 id={title}>{label}</h2>
          {hint && <span>{hint}</span>}
          <button type="button" onClick={close}>取消</button>
        </header>
        {children}
      </div>
    </dialog>,
    document.body,
  )
}

export function Picker({ label, hint, display, placeholder, disabled, children }) {
  const [open, setOpen] = useState(false)
  const trigger = useRef(null)
  const close = () => setOpen(false)
  return <>
    <button ref={trigger} type="button" className="picker-trigger" aria-haspopup="dialog"
      aria-expanded={open} disabled={disabled} aria-label={label + '，' + (display || placeholder)}
      onClick={() => setOpen(true)}
      onKeyDown={event => {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault()
          setOpen(true)
        }
      }}>
      <span data-empty={!display}>{display || placeholder}</span>
      <span className="picker-chevron" aria-hidden="true" />
    </button>
    {open && <PickerDialog label={label} hint={hint} trigger={trigger} close={close}>
      {children(close)}
    </PickerDialog>}
  </>
}

export function ChoicePicker({ label, options, value, onChange, disabled }) {
  const selected = options.find(([key]) => key === value)
  function move(event) {
    const rows = [...event.currentTarget.children]
    const index = rows.indexOf(event.target)
    const next = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: rows.length - 1 }[event.key]
    if (next === undefined) return
    event.preventDefault()
    rows[Math.max(0, Math.min(rows.length - 1, next))].focus()
  }
  return <Picker label={label} display={selected?.[1]} disabled={disabled}>
    {close => (
      <div className="picker-options" role="listbox" aria-label={label} onKeyDown={move}>
        {options.map(([key, name]) => (
          <button type="button" role="option" key={key} aria-selected={key === value}
            tabIndex={key === value ? 0 : -1} data-initial={key === value || undefined}
            onClick={() => {
              close()
              if (key !== value) onChange(key)
            }}>
            {name}
            {key === value && <span aria-hidden="true" className="picker-check" />}
          </button>
        ))}
      </div>
    )}
  </Picker>
}
