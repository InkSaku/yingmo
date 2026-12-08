import { useLayoutEffect, useRef } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

export function isPlainLinkClick(event) {
  return !event.defaultPrevented && event.button === 0
    && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey
}

export function saveReadingPosition(event, key, position) {
  if (!isPlainLinkClick(event)) return
  // 历史条目只记录列表篇数和位置，内容由后端重新读取。
  window.history.replaceState({ ...window.history.state, [key]: position }, '')
}

export function readingListLinkState(path) {
  return { readingList: { path, index: window.history.state?.idx } }
}

export function useReadingListReturn(path) {
  const { state } = useLocation()
  const navigate = useNavigate()

  return (event) => {
    if (!isPlainLinkClick(event)) return
    const origin = state?.readingList
    const index = window.history.state?.idx
    if (origin?.path !== path || !Number.isInteger(origin.index) || !Number.isInteger(index) || index <= origin.index) return

    event.preventDefault()
    void navigate(origin.index - index)
  }
}

export function restoreReadingPosition(entry, offset) {
  const top = Math.min(offset, window.innerHeight - 40)
  window.scrollBy({ top: entry.getBoundingClientRect().top - top, behavior: 'instant' })
  entry.focus({ preventScroll: true })
}

export function restoreFocusFrom(trigger, target) {
  if (trigger && (document.activeElement === trigger || document.activeElement === document.body)) {
    target?.focus()
  }
}

export function useFocusAfterPending(loading, targetRef) {
  const pending = useRef(null)

  useLayoutEffect(() => {
    if (loading || !pending.current) return
    restoreFocusFrom(pending.current, targetRef.current ?? document.getElementById('main'))
    pending.current = null
  }, [loading, targetRef])

  return (event) => {
    if (isPlainLinkClick(event) && document.activeElement === event.currentTarget) {
      pending.current = event.currentTarget
    }
  }
}

export function findReadingAnchor(content, hash) {
  if (!content || !hash) return null
  let id
  try { id = decodeURIComponent(hash.slice(1)) } catch { return null }
  const target = Array.from(content.querySelectorAll('[id]')).find((element) => element.id === id)
  if (!target) return null

  return target.closest('h1, h2, h3, h4, h5, h6') || target
}

export function visitReadingAnchor(content, hash, behavior = 'instant') {
  const heading = findReadingAnchor(content, hash)
  if (!heading) return null
  heading.focus({ preventScroll: true })
  heading.scrollIntoView({ block: 'start', behavior })
  return heading
}
