import { useEffect, useState, useSyncExternalStore } from 'react'
import { measureTextareaRange } from '../content/markdownEditing.js'
import { StudioEditorMark } from './StudioEditorMark.jsx'

const FINE_POINTER_QUERY = '(hover: hover) and (pointer: fine)'

function subscribeFinePointer(callback) {
  if (typeof window === 'undefined' || !window.matchMedia) return () => {}
  const media = window.matchMedia(FINE_POINTER_QUERY)
  media.addEventListener('change', callback)
  return () => media.removeEventListener('change', callback)
}

function getFinePointerSnapshot() {
  if (typeof window === 'undefined' || !window.matchMedia) return false
  return window.matchMedia(FINE_POINTER_QUERY).matches
}

const INLINE_ITEMS = [
  { action: 'bold', label: '加粗', title: '加粗 (⌘B)' },
  { action: 'italic', label: '斜体', title: '斜体 (⌘I)' },
  { action: 'link', label: '链接', title: '链接 (Shift ⌘ K)' },
]

const BLOCK_ITEMS = [
  { action: 'heading', label: '二级标题', title: '二级标题 (##)' },
  { action: 'quote', label: '引用', title: '引用 (>)' },
]

const SINGLE_LINE = [
  { action: 'inlineCode', label: '行内代码', title: '行内代码 (`…`)' },
  { action: 'inlineMath', label: '行内公式', title: '行内公式 ($…$)' },
]
const MULTI_LINE = [
  { action: 'code', label: '代码块', title: '代码块 (```)' },
  { action: 'math', label: '独立公式', title: '独立公式 ($$)' },
]

export function StudioSelectionBubble({ textareaRef, disabled, onFormat }) {
  const finePointer = useSyncExternalStore(subscribeFinePointer, getFinePointerSnapshot, () => false)
  const [coords, setCoords] = useState(null)

  useEffect(() => {
    if (disabled || !finePointer) return undefined
    const textarea = textareaRef.current
    if (!textarea) return undefined

    let frame = 0
    function hide() {
      if (frame) {
        cancelAnimationFrame(frame)
        frame = 0
      }
      setCoords(prev => (prev === null ? prev : null))
    }

    function compute() {
      frame = 0
      if (document.activeElement !== textarea) {
        hide()
        return
      }
      const { selectionStart, selectionEnd } = textarea
      if (selectionStart === selectionEnd) {
        hide()
        return
      }
      const measured = measureTextareaRange(textarea, selectionStart, selectionEnd)
      if (!measured) {
        hide()
        return
      }
      const viewportWidth = window.innerWidth || 1024
      const margin = Math.min(180, viewportWidth / 2 - 12)
      const left = Math.max(margin, Math.min(viewportWidth - margin, measured.centerX))
      const placement = measured.top < 120 ? 'bottom' : 'top'
      const top = placement === 'bottom'
        ? Math.min(window.innerHeight - 56, measured.bottom + 12)
        : Math.max(12, measured.top - 12)
      const nl = textarea.value.indexOf('\n', selectionStart)
      const multiline = nl !== -1 && nl < selectionEnd
      setCoords({ left, top, placement, multiline })
    }

    function scheduleCompute() {
      if (document.activeElement !== textarea || textarea.selectionStart === textarea.selectionEnd) {
        hide()
        return
      }
      if (frame) cancelAnimationFrame(frame)
      frame = requestAnimationFrame(compute)
    }

    function handleKeyDown(event) {
      if (event.key === 'Escape') hide()
    }

    textarea.addEventListener('mouseup', scheduleCompute)
    textarea.addEventListener('keyup', scheduleCompute)
    textarea.addEventListener('input', scheduleCompute)
    textarea.addEventListener('select', scheduleCompute)
    textarea.addEventListener('blur', hide)
    textarea.addEventListener('keydown', handleKeyDown)
    document.addEventListener('selectionchange', scheduleCompute)
    window.addEventListener('scroll', scheduleCompute, { passive: true })
    window.addEventListener('resize', scheduleCompute)

    return () => {
      if (frame) cancelAnimationFrame(frame)
      textarea.removeEventListener('mouseup', scheduleCompute)
      textarea.removeEventListener('keyup', scheduleCompute)
      textarea.removeEventListener('input', scheduleCompute)
      textarea.removeEventListener('select', scheduleCompute)
      textarea.removeEventListener('blur', hide)
      textarea.removeEventListener('keydown', handleKeyDown)
      document.removeEventListener('selectionchange', scheduleCompute)
      window.removeEventListener('scroll', scheduleCompute)
      window.removeEventListener('resize', scheduleCompute)
    }
  }, [textareaRef, disabled, finePointer])

  if (disabled || !finePointer || !coords) return null

  function renderButton({ action, label, title }, showLabel = false) {
    return (
      <button
        key={action}
        type="button"
        className="canvas-bubble-btn"
        aria-label={label}
        title={title}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => onFormat(action)}
      >
        {showLabel ? <span>{label}</span> : <StudioEditorMark name={action} />}
      </button>
    )
  }

  return (
    <div
      className="canvas-bubble"
      role="toolbar"
      aria-label="选中文本格式"
      data-placement={coords.placement}
      style={{ left: `${coords.left}px`, top: `${coords.top}px` }}
    >
      {INLINE_ITEMS.map(item => renderButton(item))}
      <span className="canvas-bubble-sep" aria-hidden="true" />
      {BLOCK_ITEMS.map(item => renderButton(item))}
      <span className="canvas-bubble-sep" aria-hidden="true" />
      {(coords.multiline ? MULTI_LINE : SINGLE_LINE).map(item => renderButton(item, true))}
    </div>
  )
}
