import { useId, useLayoutEffect, useRef } from 'react'
import { Button } from './Primitives.jsx'
import { StudioInkMark } from './StudioInkMarks.jsx'
import '../styles/extra-controls.css'

export function Capsule({ children, className = '', ...props }) {
  return (
    <Button variant="quiet" className={'ui-capsule ' + className} {...props}>
      <span>{children}</span>
      <span className="ui-capsule__arrow" aria-hidden="true">→</span>
    </Button>
  )
}

export function Select({ label, children, className = '', ...props }) {
  const control = <select className={'ui-select ' + className} {...props}>{children}</select>
  if (!label) return control

  return (
    <label className="ui-select-field">
      <span>{label}</span>
      {control}
    </label>
  )
}

export function Tabs({ items, value, onChange, label }) {
  const id = useId()
  const buttons = useRef(new Map())

  function moveFocus(event, index) {
    const lastIndex = items.length - 1
    let nextIndex
    switch (event.key) {
      case 'ArrowLeft':
        nextIndex = index === 0 ? lastIndex : index - 1
        break
      case 'ArrowRight':
        nextIndex = index === lastIndex ? 0 : index + 1
        break
      case 'Home':
        nextIndex = 0
        break
      case 'End':
        nextIndex = lastIndex
        break
      default:
        return
    }
    event.preventDefault()
    const nextValue = items[nextIndex].value
    onChange(nextValue)
    buttons.current.get(nextValue)?.focus()
  }

  if (!items.length) return null
  const selected = items.some((item) => item.value === value) ? value : items[0].value

  return (
    <div>
      <div className="ui-tabs" role="tablist" aria-label={label}>
        {items.map((item, index) => (
          <Button
            key={item.value}
            ref={(element) => {
              if (element) buttons.current.set(item.value, element)
              else buttons.current.delete(item.value)
            }}
            variant="quiet"
            className="ui-tab"
            id={id + '-tab-' + index}
            role="tab"
            aria-controls={id + '-panel-' + index}
            aria-selected={selected === item.value}
            tabIndex={selected === item.value ? 0 : -1}
            onClick={() => onChange(item.value)}
            onKeyDown={(event) => moveFocus(event, index)}
          >
            {item.label}
          </Button>
        ))}
      </div>
      {items.map((item, index) => (
        <section
          key={item.value}
          className="ui-tab-panel"
          id={id + '-panel-' + index}
          role="tabpanel"
          aria-labelledby={id + '-tab-' + index}
          tabIndex={0}
          hidden={selected !== item.value}
        >
          {item.content}
        </section>
      ))}
    </div>
  )
}

export function Dialog({ open, onClose, title, icon, closeIcon, children, className = '', dismissible = true }) {
  const dialog = useRef(null)
  const heading = useRef(null)
  const titleId = useId()

  useLayoutEffect(() => {
    const element = dialog.current
    if (!open) return
    element.showModal()
    heading.current?.focus({ preventScroll: true })
    return () => {
      if (element.open) element.close()
    }
  }, [open])

  function requestClose() {
    if (dismissible) onClose()
  }

  return (
    <dialog
      ref={dialog}
      className={'ui-dialog ' + className}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault()
        requestClose()
      }}
      onClose={(event) => {
        if (open && !event.currentTarget.open) requestClose()
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) requestClose()
      }}
    >
      <div className="ui-dialog__body">
        <header className="ui-dialog__header">
          <div className="ui-dialog__heading">
            {icon && <span className="ui-dialog__icon" aria-hidden="true">{icon}</span>}
            <h2 id={titleId} ref={heading} tabIndex={-1}>{title}</h2>
          </div>
          <Button variant="quiet" className="ui-dialog__close" aria-label="关闭" disabled={!dismissible} onClick={requestClose}>
            {closeIcon ?? <StudioInkMark name="close" size={18} />}
          </Button>
        </header>
        {children}
      </div>
    </dialog>
  )
}

export function Sheet({ className = '', ...props }) {
  return <Dialog className={'ui-dialog--sheet ' + className} {...props} />
}

export function Toast({ message, onDismiss }) {
  return (
    <div className={message ? 'ui-toast ui-toast--visible' : 'ui-toast'}>
      <p role="status">{message}</p>
      {message && onDismiss && (
        <Button variant="quiet" className="ui-toast__close" aria-label="关闭提示" onClick={() => onDismiss()}>
          <StudioInkMark name="close" size={16} />
        </Button>
      )}
    </div>
  )
}
