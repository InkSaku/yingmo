import { useLayoutEffect, useRef } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'

const ORIGIN_LABELS = [
  ['/posts', '文章'],
  ['/notes', '随记'],
  ['/album', '相册'],
  ['/archive', '归档'],
  ['/search', '搜索'],
  ['/categories', '分类'],
  ['/tags', '标签'],
]

export function prefersReducedMotion() {
  return typeof window !== 'undefined'
    && (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false)
}

export function isPlainLinkClick(event) {
  return !event.defaultPrevented && event.button === 0
    && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey
}

export function saveReadingPosition(event, key, position) {
  if (!isPlainLinkClick(event)) return
  replaceReadingPosition(key, position)
}

// 只替换当前历史条目的定位信息，保留路由状态和同页其他位置，不额外压栈。
export function replaceReadingPosition(key, position) {
  window.history.replaceState({ ...window.history.state, [key]: position }, '')
}

export function clearReadingPosition(key) {
  if (!window.history.state || !(key in window.history.state)) return
  const nextState = { ...window.history.state }
  delete nextState[key]
  window.history.replaceState(nextState, '')
}

export function readingOriginLabel(path) {
  if (!path || typeof path !== 'string') return ''
  if (path === '/') return '首页'
  for (const [prefix, label] of ORIGIN_LABELS) {
    if (path === prefix || path.startsWith(`${prefix}/`)) return label
  }
  return ''
}

export function readingListLinkState(path, search = '', label = '') {
  return {
    readingList: {
      path,
      search: typeof search === 'string' ? search : '',
      label: label || readingOriginLabel(path),
      index: window.history.state?.idx,
    },
  }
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

export function useReadingReturn(fallbackPath, fallbackLabel) {
  const { state } = useLocation()
  const navigate = useNavigate()
  const origin = state?.readingList
  const currentIndex = window.history.state?.idx
  const canStepBack = Boolean(
    origin?.path
    && origin.path.startsWith('/')
    && Number.isInteger(origin.index)
    && Number.isInteger(currentIndex)
    && currentIndex > origin.index,
  )
  const originLabel = canStepBack ? (origin.label || readingOriginLabel(origin.path)) : ''
  const to = canStepBack ? `${origin.path}${origin.search || ''}` : fallbackPath
  const label = `返回${originLabel || fallbackLabel}`

  const onClick = (event) => {
    if (!canStepBack || !isPlainLinkClick(event)) return
    const liveIndex = window.history.state?.idx
    if (!Number.isInteger(liveIndex) || liveIndex <= origin.index) return

    event.preventDefault()
    void navigate(origin.index - liveIndex)
  }

  return { to, label, onClick }
}

export function scrollToTop(focusTarget) {
  focusTarget?.focus({ preventScroll: true })
  window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'instant' : 'smooth' })
}

export function scrollToTarget(element) {
  if (!element) return
  element.focus({ preventScroll: true })
  element.scrollIntoView({ block: 'start', behavior: prefersReducedMotion() ? 'instant' : 'smooth' })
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
