import { useEffect, useState, useSyncExternalStore } from 'react'
import { measureTextareaRange } from '../content/markdownEditing.js'
import {
  BoldIcon,
  CodeIcon,
  HeadingIcon,
  ItalicIcon,
  LinkIcon,
  MathIcon,
  QuoteIcon,
} from './StudioIcons.jsx'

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
  { action: 'bold', label: '加粗', title: '加粗 (⌘B)', Icon: BoldIcon },
  { action: 'italic', label: '斜体', title: '斜体 (⌘I)', Icon: ItalicIcon },
  { action: 'link', label: '链接', title: '链接 (Shift ⌘ K)', Icon: LinkIcon },
]

const BLOCK_ITEMS = [
  { action: 'heading', label: '二级标题', title: '二级标题 (##)', Icon: HeadingIcon },
  { action: 'quote', label: '引用', title: '引用 (>)', Icon: QuoteIcon },
  { action: 'code', label: '代码块', title: '代码块', Icon: CodeIcon },
  { action: 'math', label: '数学公式', title: '数学公式 ($$)', Icon: MathIcon },
]

export function StudioSelectionBubble({ textareaRef, disabled, value, onFormat }) {
  const finePointer = useSyncExternalStore(subscribeFinePointer, getFinePointerSnapshot, () => false)
  const [coords, setCoords] = useState(null)

  useEffect(() => {
    if (disabled || !finePointer) return undefined
    const textarea = textareaRef.current
    if (!textarea) return undefined

    let frame = 0
    function compute() {
      frame = 0
      if (document.activeElement !== textarea) {
        setCoords(null)
        return
      }
      const { selectionStart, selectionEnd } = textarea
      if (selectionStart === selectionEnd) {
        setCoords(null)
        return
      }
      const measured = measureTextareaRange(textarea, selectionStart, selectionEnd)
      if (!measured) {
        setCoords(null)
        return
      }
      const viewportWidth = window.innerWidth || 1024
      const margin = Math.min(168, viewportWidth / 2 - 12)
      const left = Math.max(margin, Math.min(viewportWidth - margin, measured.centerX))
      const placement = measured.top < 78 ? 'bottom' : 'top'
      const top = placement === 'bottom'
        ? Math.min(window.innerHeight - 56, measured.bottom + 11)
        : Math.max(12, measured.top - 11)
      setCoords({ left, top, placement })
    }

    function scheduleCompute() {
      if (frame) cancelAnimationFrame(frame)
      frame = requestAnimationFrame(compute)
    }

    function hide() {
      if (frame) {
        cancelAnimationFrame(frame)
        frame = 0
      }
      setCoords(null)
    }

    function handleKeyDown(event) {
      if (event.key === 'Escape') hide()
    }

    textarea.addEventListener('mouseup', scheduleCompute)
    textarea.addEventListener('keyup', scheduleCompute)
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
      textarea.removeEventListener('select', scheduleCompute)
      textarea.removeEventListener('blur', hide)
      textarea.removeEventListener('keydown', handleKeyDown)
      document.removeEventListener('selectionchange', scheduleCompute)
      window.removeEventListener('scroll', scheduleCompute)
      window.removeEventListener('resize', scheduleCompute)
    }
  }, [textareaRef, disabled, finePointer, value])

  if (disabled || !finePointer || !coords) return null

  function renderButton({ action, label, title, Icon }) {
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
        <Icon size={15} />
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
      {INLINE_ITEMS.map(renderButton)}
      <span className="canvas-bubble-sep" aria-hidden="true" />
      {BLOCK_ITEMS.map(renderButton)}
    </div>
  )
}
