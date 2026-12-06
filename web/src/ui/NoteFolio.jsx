import { useId } from 'react'
import { FolioMark } from './FolioMark.jsx'

const FOLIO_STATES = {
  empty: { number: '0', message: '这里还没有随记。' },
  error: { number: '503', message: '这一页没加载出来。' },
  missing: { number: '404', message: '这条随记不存在或尚未公开。' },
}

export function NoteFolioState({ kind = 'empty', loading = false, heading: Heading = 'h2', onRetry, children }) {
  const { number, message } = FOLIO_STATES[kind]
  const messageId = useId()
  return (
    <section className="note-folio-state" data-error={kind === 'error' || undefined}>
      <span className="note-folio-code" aria-hidden="true">{number}</span>
      <Heading aria-labelledby={messageId}>
        <span id={messageId} role={kind === 'error' ? 'alert' : 'status'}>{message}</span>
      </Heading>
      {(onRetry || children) && (
        <div className="note-folio-actions">
          {onRetry && (
            <button className="note-solid-action" type="button" aria-disabled={loading} onClick={onRetry}>
              {loading ? '正在重试…' : '重试加载'}
            </button>
          )}
          {children}
        </div>
      )}
    </section>
  )
}

export function NoteColophon({ children }) {
  function backToTop() {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    window.scrollTo({ top: 0, behavior: reduce ? 'instant' : 'smooth' })
    document.querySelector('#main h1')?.focus({ preventScroll: true })
  }

  return (
    <footer className="note-colophon">
      <span>日期按北京时间</span>
      <div>
        {children || (
          <button type="button" className="note-text-action" onClick={backToTop}>
            <span aria-hidden="true">↑</span> 回到顶部
          </button>
        )}
        <FolioMark />
      </div>
    </footer>
  )
}
