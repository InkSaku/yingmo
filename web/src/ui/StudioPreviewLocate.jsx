import { useEffect, useMemo, useRef, useState } from 'react'
import { createPreviewLocator } from '../content/previewSourceRange.js'
import { StudioEditorMark } from './StudioEditorMark.jsx'

function positionButton(root, range) {
  const pane = root.closest('.canvas-proof-col')
  if (!pane) return null
  const paneRect = pane.getBoundingClientRect()
  const header = pane.closest('.article-editor')?.querySelector('.canvas-bar')
  const viewport = window.visualViewport
  const left = Math.max(paneRect.left, viewport?.offsetLeft ?? 0)
  const top = Math.max(paneRect.top, header?.getBoundingClientRect().bottom ?? 0, viewport?.offsetTop ?? 0)
  const right = Math.min(paneRect.right, viewport ? viewport.offsetLeft + viewport.width : window.innerWidth)
  const bottom = Math.min(paneRect.bottom, viewport ? viewport.offsetTop + viewport.height : window.innerHeight)
  const rect = [...range.getClientRects()].find((item) => (
    item.width > 0 && item.height > 0
    && item.bottom > top && item.top < bottom && item.right > left && item.left < right
  ))
  if (!rect || right - left < 136 || bottom - top < 76) return null

  // Touch selection already has a system menu on some browsers. Use the space below when possible.
  const preferBelow = window.matchMedia('(pointer: coarse)').matches
  const placement = rect.top < top + 60 || (preferBelow && rect.bottom + 64 < bottom) ? 'bottom' : 'top'
  return {
    left: Math.max(left + 68, Math.min(right - 68, (rect.left + rect.right) / 2)),
    top: placement === 'top' ? rect.top - 8 : Math.min(rect.bottom + 8, bottom - 58),
    placement,
  }
}

export function StudioPreviewLocate({ rootRef, source, plain, html, onLocate }) {
  const locate = useMemo(() => createPreviewLocator(source, plain), [source, plain])
  const buttonRef = useRef(null)
  const [selection, setSelection] = useState(null)
  const current = selection?.locate === locate && selection.html === html ? selection : null

  useEffect(() => {
    const root = rootRef.current
    if (!root) return undefined
    const viewport = window.visualViewport
    let frame = 0
    let selecting = false
    let previous
    let target

    function compute() {
      frame = 0
      const selected = window.getSelection()
      if (selecting || selected?.rangeCount !== 1 || selected.isCollapsed) {
        previous = null
        setSelection(null)
        return
      }
      const range = selected.getRangeAt(0)
      if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) {
        previous = null
        setSelection(null)
        return
      }
      const boundary = [range.startContainer, range.startOffset, range.endContainer, range.endOffset]
      if (!previous || boundary.some((value, index) => value !== previous[index])) {
        previous = boundary
        target = locate(root, range)
      }
      const coords = target && positionButton(root, range)
      setSelection(coords ? { target, coords, locate, html } : null)
    }

    function schedule() {
      if (!frame) frame = requestAnimationFrame(compute)
    }

    function startSelecting(event) {
      if (buttonRef.current?.contains(event.target)) return
      selecting = event.pointerType !== 'touch' && root.contains(event.target)
      setSelection(null)
    }

    function endSelecting() {
      selecting = false
      schedule()
    }

    function dismiss(event) {
      if (event.key !== 'Escape' || !buttonRef.current) return
      if (document.activeElement === buttonRef.current) root.closest('.canvas-proof-col')?.focus({ preventScroll: true })
      window.getSelection()?.removeAllRanges()
      setSelection(null)
    }

    document.addEventListener('pointerdown', startSelecting)
    document.addEventListener('pointerup', endSelecting)
    document.addEventListener('pointercancel', endSelecting)
    document.addEventListener('selectionchange', schedule)
    document.addEventListener('keydown', dismiss)
    window.addEventListener('scroll', schedule, { capture: true, passive: true })
    window.addEventListener('resize', schedule)
    viewport?.addEventListener('scroll', schedule)
    viewport?.addEventListener('resize', schedule)
    return () => {
      cancelAnimationFrame(frame)
      document.removeEventListener('pointerdown', startSelecting)
      document.removeEventListener('pointerup', endSelecting)
      document.removeEventListener('pointercancel', endSelecting)
      document.removeEventListener('selectionchange', schedule)
      document.removeEventListener('keydown', dismiss)
      window.removeEventListener('scroll', schedule, true)
      window.removeEventListener('resize', schedule)
      viewport?.removeEventListener('scroll', schedule)
      viewport?.removeEventListener('resize', schedule)
    }
  }, [rootRef, locate, html])

  if (!current) return null
  const { coords, target } = current
  return (
    <div className="canvas-bubble canvas-preview-jump" data-placement={coords.placement}
      style={{ left: coords.left, top: coords.top }}>
      <button ref={buttonRef} type="button" className="canvas-bubble-btn"
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => {
          window.getSelection()?.removeAllRanges()
          setSelection(null)
          onLocate(target, source)
        }}>
        <StudioEditorMark name="left" />
        <span>定位到正文</span>
      </button>
    </div>
  )
}
