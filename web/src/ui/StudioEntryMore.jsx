import { useId, useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { StudioEditorMark } from './StudioEditorMark.jsx'

function availableItems(panel) {
  return [...panel.querySelectorAll('button:enabled, a')].filter(item => item.getClientRects().length)
}

export function StudioEntryMore({ title, livePath, actions, busy }) {
  const id = useId()
  const trigger = useRef(null)
  const menu = useRef(null)
  const [openAt, setOpenAt] = useState(null)
  const open = openAt !== null

  useLayoutEffect(() => {
    if (!open) return
    const panel = menu.current
    const button = trigger.current
    const place = () => {
      const rect = button.getBoundingClientRect()
      const below = window.innerHeight - rect.bottom
      panel.dataset.above = below < panel.offsetHeight + 12 && rect.top > below
    }
    place()
    const items = availableItems(panel)
    items[openAt === 'last' ? items.length - 1 : 0]?.focus({ preventScroll: true })

    const dismiss = (event) => {
      if (!button.contains(event.target) && !panel.contains(event.target)) setOpenAt(null)
    }
    const controller = new AbortController()
    const options = { signal: controller.signal }
    document.addEventListener('pointerdown', dismiss, options)
    document.addEventListener('focusin', dismiss, options)
    window.addEventListener('resize', place, options)
    window.addEventListener('scroll', place, { ...options, passive: true })
    return () => controller.abort()
  }, [open, openAt])

  function close() {
    setOpenAt(null)
    trigger.current.focus({ preventScroll: true })
  }

  function navigate(event) {
    const { key } = event
    if (key === 'Escape') {
      event.preventDefault()
      close()
      return
    }
    if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(key)) return
    event.preventDefault()
    const items = availableItems(menu.current)
    const step = key === 'ArrowUp' ? -1 : 1
    const next = (items.indexOf(event.target) + step + items.length) % items.length
    items[key === 'Home' ? 0 : key === 'End' ? items.length - 1 : next]?.focus()
  }

  return (
    <div className="studio-entry-tools">
      <button
        type="button"
        ref={trigger}
        className="lp-row-act studio-entry-more"
        aria-label={`「${title}」的更多操作`}
        aria-haspopup="menu"
        aria-controls={open ? id : undefined}
        aria-expanded={open}
        onClick={() => setOpenAt(open ? null : 'first')}
        onKeyDown={event => {
          if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
          event.preventDefault()
          setOpenAt(event.key === 'ArrowUp' ? 'last' : 'first')
        }}
      >
        <span className="lp-row-plate"><StudioEditorMark name="more" size={16} /></span>
        {busy && <span className="ps-sr-only" role="status">{busy}</span>}
      </button>
      {open && (
        <div className="studio-entry-menu" role="menu" aria-label={`管理「${title}」`} id={id} ref={menu} onKeyDown={navigate}>
          {livePath && (
            <Link to={livePath} role="menuitem" tabIndex={-1} target="_blank" rel="noopener" onClick={close}>
              <StudioEditorMark name="upRight" size={16} />
              查看公开页
            </Link>
          )}
          {actions.map(action => (
            <button
              key={action.label}
              type="button"
              role="menuitem"
              tabIndex={-1}
              className={action.danger ? 'is-danger' : undefined}
              disabled={action.disabled}
              onClick={() => {
                close()
                action.run(trigger.current)
              }}
            >
              <StudioEditorMark name={action.icon} size={16} />
              {action.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
