import { useLayoutEffect, useRef } from 'react'
import { InkArrow } from './InkArrow.jsx'

export function PaginationButton({ page, count, areaRef, entrySelector, titleRef, className }) {
  const { hasMore, loading, error, loadNextPage } = page
  const focusAfterLoad = useRef(null)

  function loadMore(event) {
    if (loading) return
    if (event.detail === 0) focusAfterLoad.current = { button: event.currentTarget, index: count }
    loadNextPage()
  }

  useLayoutEffect(() => {
    if (loading || !focusAfterLoad.current) return
    const { button, index } = focusAfterLoad.current
    focusAfterLoad.current = null
    const buttonRemoved = !button.isConnected
    const stillAtButton = document.activeElement === button || (buttonRemoved && document.activeElement === document.body)
    if (error || !stillAtButton) return

    const entries = areaRef.current.querySelectorAll(entrySelector)
    let target = entries[index]
    if (!target && buttonRemoved) target = entries[index - 1] ?? titleRef.current
    target?.focus({ preventScroll: true })
    target?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
  }, [loading, error, count, areaRef, entrySelector, titleRef])

  if (!hasMore && !error) return null
  return (
    <button type="button" className={`wood-tool-btn wood-save-btn ${className}`} aria-disabled={loading} onClick={loadMore}>
      <span>{error ? '重试' : '再往前翻'}</span>
      {!error && <InkArrow direction="down" size={14} />}
    </button>
  )
}
