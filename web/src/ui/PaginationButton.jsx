import { useLayoutEffect, useRef } from 'react'
import { InkArrow } from './InkArrow.jsx'
import { State } from './Primitives.jsx'

export function PaginationButton({
  page, count, areaRef, entrySelector, titleRef, className = '', errorPrefix = '', errorClassName = '', variant,
}) {
  const { hasMore, loading, error, loadNextPage } = page
  const focusAfterLoad = useRef(null)

  function loadMore(event) {
    if (loading) return
    if (event.detail === 0) {
      focusAfterLoad.current = {
        button: event.currentTarget,
        index: areaRef.current.querySelectorAll(entrySelector).length,
      }
    }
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
    if (!target && buttonRemoved) target = entries[entries.length - 1] ?? titleRef.current
    target?.focus({ preventScroll: true })
    target?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
  }, [loading, error, count, areaRef, entrySelector, titleRef])

  if (!hasMore && !error) return null
  const initialError = Boolean(error) && count === 0
  const errorText = error && `${errorPrefix}${error.message}`
  const nextPageError = error && !initialError && <State kind="error">{errorText}</State>
  const label = error
    ? (loading ? '正在重试…' : '重试加载')
    : (loading ? '正在翻页…' : '更早的')

  if (variant === 'paper') {
    return (
      <div className={className}>
        {error && <p className="pager-paper-error" role="alert">{errorText}</p>}
        <button type="button" className="pager-paper-button" aria-disabled={loading} onClick={loadMore}>
          {label}{!error && !loading && <span aria-hidden="true"> ↓</span>}
        </button>
      </div>
    )
  }

  return (
    <>
      {nextPageError && (errorClassName ? <div className={errorClassName}>{nextPageError}</div> : nextPageError)}
      <div className={(initialError ? `state state--error pager-error ${errorClassName}` : `pager-bar ${className}`).trim()}>
        {initialError ? (
          <span role="alert">{errorText}</span>
        ) : (
          <span className="pager-bar-rule" aria-hidden="true" />
        )}
        <button type="button" className="wood-tool-btn wood-save-btn pager-wood-btn" aria-disabled={loading} onClick={loadMore}>
          <span>{label}</span>
          {!error && !loading && (
            <span className="pager-wood-arrow" aria-hidden="true">
              <InkArrow direction="down" size={14} />
            </span>
          )}
        </button>
        {!initialError && <span className="pager-bar-rule" aria-hidden="true" />}
      </div>
    </>
  )
}
