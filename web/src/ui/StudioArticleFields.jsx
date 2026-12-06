import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { StudioEditorMark } from './StudioEditorMark.jsx'

export function StudioArticlePicker({ labelId, options, value, onChange, prompt, status, disabled }) {
  const listId = useId()
  const valueId = useId()
  const rootRef = useRef(null)
  const triggerRef = useRef(null)
  const listRef = useRef(null)
  const [open, setOpen] = useState(false)
  const canChoose = options.length > 1
  const expanded = canChoose && open && !disabled
  const selected = options.find((item) => item.value === value)

  useLayoutEffect(() => {
    if (!expanded) return
    const list = listRef.current
    const option = list.querySelector('[aria-selected="true"]') || list.firstElementChild
    option?.focus()
  }, [expanded])

  useEffect(() => {
    if (!expanded) return undefined
    function dismiss(event) {
      if (!rootRef.current?.contains(event.target)) setOpen(false)
    }
    document.addEventListener('pointerdown', dismiss)
    return () => document.removeEventListener('pointerdown', dismiss)
  }, [expanded])

  function close() {
    triggerRef.current?.focus({ preventScroll: true })
    setOpen(false)
  }

  function handleKeyDown(event) {
    if (event.nativeEvent.isComposing) return
    if (event.key === 'Escape' && expanded) {
      event.preventDefault()
      event.stopPropagation()
      close()
      return
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
    if (!expanded) {
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
      event.preventDefault()
      setOpen(true)
      return
    }
    const rows = [...listRef.current.children]
    const current = rows.indexOf(event.target)
    let next = current + (event.key === 'ArrowDown' ? 1 : -1)
    if (event.key === 'Home') next = 0
    if (event.key === 'End') next = rows.length - 1
    event.preventDefault()
    rows[Math.max(0, Math.min(next, rows.length - 1))]?.focus()
  }

  if (!canChoose) return <span className="editor-setting-status">{status || selected?.label}</span>

  return (
    <div
      className="editor-setting-picker"
      ref={rootRef}
      onKeyDown={handleKeyDown}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
      }}
    >
      <button
        ref={triggerRef}
        className="editor-setting-trigger"
        type="button"
        disabled={disabled}
        aria-labelledby={`${labelId} ${valueId}`}
        aria-expanded={expanded}
        aria-haspopup="listbox"
        aria-controls={expanded ? listId : undefined}
        onClick={() => setOpen(!open)}
      >
        <span id={valueId} className="editor-setting-trigger-value">{(value === null && prompt) || selected?.label}</span>
        <StudioEditorMark name="chevron" size={14} />
      </button>
      {expanded && (
        <div ref={listRef} id={listId} className="editor-setting-options" role="listbox" aria-labelledby={labelId}>
          {options.map((item) => (
            <button
              key={item.value ?? 'empty'}
              className="editor-setting-option"
              type="button"
              tabIndex={-1}
              role="option"
              aria-selected={item.value === value}
              onClick={() => {
                close()
                if (item.value !== value) onChange(item.value)
              }}
            >
              <span>{item.label}</span>
              {item.value === value && <StudioEditorMark name="check" size={14} />}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

export function StudioArticleSwitch({ label, description, checked, onChange, disabled }) {
  const labelId = useId()
  const descriptionId = useId()
  return (
    <label className="studio-switch-row editor-setting-switch-row">
      <span className="studio-switch-copy">
        <span id={labelId}>{label}</span>
        <small id={descriptionId}>{description}</small>
      </span>
      <input
        className="studio-switch-input"
        type="checkbox"
        role="switch"
        aria-labelledby={labelId}
        aria-describedby={descriptionId}
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
    </label>
  )
}
