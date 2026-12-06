import { Link } from 'react-router-dom'
import { InkArrow } from './InkArrow.jsx'
import '../styles/browse.css'

function buildPageSlots(current, total) {
  if (total <= 7) {
    return Array.from({ length: total }, (_, index) => index + 1)
  }
  const pages = new Set([1, total, current, current - 1, current + 1])
  if (current <= 3) {
    pages.add(2)
    pages.add(3)
    pages.add(4)
  }
  if (current >= total - 2) {
    pages.add(total - 1)
    pages.add(total - 2)
    pages.add(total - 3)
  }
  const sorted = [...pages].filter((value) => value >= 1 && value <= total).sort((a, b) => a - b)
  const slots = []
  for (let i = 0; i < sorted.length; i += 1) {
    const value = sorted[i]
    if (i > 0 && value - sorted[i - 1] > 1) slots.push(`gap-${sorted[i - 1]}-${value}`)
    slots.push(value)
  }
  return slots
}

export function PageNavigator({
  page = 1,
  totalPages = 0,
  total = 0,
  hasNext = false,
  hasPrevious = page > 1,
  pageHref,
  linkState,
  onPageChange,
  disabled = false,
  label = '分页导航',
  className = '',
}) {
  if (totalPages <= 1 || page < 1 || page > totalPages) return null

  const slots = buildPageSlots(page, totalPages)
  const canPrev = !disabled && hasPrevious && page > 1
  const canNext = !disabled && hasNext && page < totalPages

  function renderNavControl(targetPage, content, isEnabled, extraClass = '', ariaLabel = undefined) {
    if (!isEnabled) {
      return (
        <span className={`wood-tool-btn page-nav-btn ${extraClass}`.trim()} aria-disabled="true" aria-label={ariaLabel}>
          {content}
        </span>
      )
    }
    if (pageHref) {
      return (
        <Link
          className={`wood-tool-btn page-nav-btn ${extraClass}`.trim()}
          to={pageHref(targetPage)}
          state={linkState}
          aria-label={ariaLabel}
          onClick={(event) => onPageChange?.(targetPage, event)}
        >
          {content}
        </Link>
      )
    }
    return (
      <button
        type="button"
        className={`wood-tool-btn page-nav-btn ${extraClass}`.trim()}
        aria-label={ariaLabel}
        onClick={(event) => onPageChange?.(targetPage, event)}
      >
        {content}
      </button>
    )
  }

  return (
    <nav className={`page-nav ${className}`.trim()} aria-label={label}>
      {renderNavControl(
        Math.max(1, page - 1),
        <>
          <InkArrow direction="left" size={14} />
          <span>上一页</span>
        </>,
        canPrev,
        'page-nav-prev',
      )}

      <div className="page-nav-center">
        <div className="page-nav-numbers" role="group" aria-label={`共 ${totalPages} 页，当前第 ${page} 页`}>
          {slots.map((slot) => {
            if (typeof slot === 'string') {
              return <span key={slot} className="page-nav-gap" aria-hidden="true">…</span>
            }
            const isCurrent = slot === page
            if (isCurrent) {
              return (
                <span key={slot} className="page-nav-num is-current" aria-current="page">
                  {slot}
                </span>
              )
            }
            if (pageHref && !disabled) {
              return (
                <Link
                  key={slot}
                  className="page-nav-num"
                  to={pageHref(slot)}
                  state={linkState}
                  aria-label={`第 ${slot} 页`}
                  onClick={(event) => onPageChange?.(slot, event)}
                >
                  {slot}
                </Link>
              )
            }
            return (
              <button
                key={slot}
                type="button"
                className="page-nav-num"
                disabled={disabled}
                aria-label={`第 ${slot} 页`}
                onClick={(event) => onPageChange?.(slot, event)}
              >
                {slot}
              </button>
            )
          })}
        </div>

        {total > 0 && (
          <span className="page-nav-total" aria-live="polite">共 {total} 条</span>
        )}
      </div>

      <span className="page-nav-compact" aria-live="polite">
        <span>{page} / {totalPages} 页</span>
        {total > 0 && <span className="page-nav-compact-total"> · {total} 条</span>}
      </span>

      {renderNavControl(
        page + 1,
        <>
          <span>下一页</span>
          <InkArrow direction="right" size={14} />
        </>,
        canNext,
        'page-nav-next',
      )}
    </nav>
  )
}
