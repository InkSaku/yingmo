import { useState } from 'react'
import { continuationGapLabel, continuationLabel } from '../data/continuations.js'
import { dateLabel } from '../data/feedFormat.js'
import { linkContinuation, unlinkContinuation, useContinuationCandidates } from '../data/useContinuations.js'
import { Dialog } from './ExtraControls.jsx'
import { State } from './Primitives.jsx'

function ContinuationLinkSession({ post, onUpdated, onClose }) {
  const source = post.continuation?.source ?? post.continues ?? null
  const isDraft = !post.published_at && post.status === 'draft'
  const [direction, setDirection] = useState(isDraft ? 'earlier' : (source ? 'later' : 'earlier'))
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [attempt, setAttempt] = useState(0)
  const [selected, setSelected] = useState(null)
  const [widen, setWiden] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const blocked = direction === 'earlier' && Boolean(source)

  const results = useContinuationCandidates({
    postId: post.id,
    enabled: !blocked,
    direction,
    query,
    page,
    attempt,
  })

  function switchDirection(next) {
    if (next === direction || busy) return
    setDirection(next)
    setQuery('')
    setPage(1)
    setSelected(null)
    setWiden(null)
    setError('')
    setNotice('')
  }

  function gapTo(item) {
    if (isDraft) return dateLabel(item.published_at)
    const gap = direction === 'earlier'
      ? continuationGapLabel(item.published_at, post.published_at)
      : continuationGapLabel(post.published_at, item.published_at)
    return gap || dateLabel(item.published_at)
  }

  async function submitLink() {
    if (!selected || busy) return
    setBusy(true)
    setError('')
    try {
      const { data } = await linkContinuation(post.id, selected.id, Boolean(widen))
      const name = continuationLabel(selected)
      const message = direction === 'earlier' ? `已接上：《${name}》作为前一篇。` : `已接上：《${name}》接着这篇写。`
      await onUpdated?.(data, message)
      onClose()
    } catch (failure) {
      if (failure.code === 'CONTINUATION_WIDEN_CONFIRM') {
        setWiden(failure.details?.posts ?? [])
      } else {
        setError(failure.message || '暂时无法接上，请重试。')
      }
      setBusy(false)
    }
  }

  async function removeLink() {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const { data } = await unlinkContinuation(post.id)
      await onUpdated?.(data, '已取消接续。')
      setNotice('已取消接续，可以另选一篇。')
      setAttempt((value) => value + 1)
    } catch (failure) {
      setError(failure.message || '暂时无法取消接续，请重试。')
    } finally {
      setBusy(false)
    }
  }

  const listStatus = results.loading
    ? '正在查找文章…'
    : results.error
      ? '候选文章暂时没有加载出来。'
      : results.rows.length > 0
        ? (query.trim() ? '匹配的文章' : direction === 'earlier' ? '选一篇之前写过的作为来源' : '选一篇之后写的接在这篇后面')
        : query.trim()
          ? '没有匹配的文章，换个关键词试试。'
          : direction === 'earlier'
            ? '之前没有可以接上的已发布文章。'
            : '之后没有可以接上的已发布文章。'

  return (
    <Dialog open dismissible={!busy} onClose={onClose} title="系列接续" className="studio-dialog continuation-link-dialog">
      <div className="continuation-dialog-body">
        <p className="studio-dialog-copy continuation-dialog-lead">
          {isDraft
            ? '给这篇草稿选一个前篇，发布后会自动串进同一系列。'
            : '每篇文章最多接一个前篇，同一系列保持一致的可见范围。'}
        </p>

        {!isDraft && (
          <div className="ps-tabs continuation-mode-tabs" role="tablist" aria-label="选择接续方向">
            <button type="button" className="ps-tab" role="tab" aria-selected={direction === 'earlier'}
              onClick={() => switchDirection('earlier')}>之前写的</button>
            <button type="button" className="ps-tab" role="tab" aria-selected={direction === 'later'}
              onClick={() => switchDirection('later')}>之后写的</button>
          </div>
        )}

        {notice && <p className="continuation-dialog-notice" role="status">{notice}</p>}

        {blocked ? (
          <div className="continuation-current-box">
            <p>
              {source.state === 'available'
                ? <>当前接着《<strong>{continuationLabel(source)}</strong>》写。</>
                : '当前接着的原文章已不在。'}
            </p>
            <small className="ps-muted">取消接续后两篇各自独立；已经公开的文章不会自动改回仅自己。</small>
            <div>
              <button type="button" className="ps-chip" disabled={busy} onClick={removeLink}>
                {busy ? '正在取消…' : '取消接续'}
              </button>
            </div>
          </div>
        ) : (
          <>
            <label className="studio-setting-field continuation-search-field">
              <span>查找文章</span>
              <input
                type="search"
                maxLength={100}
                value={query}
                placeholder="按标题或正文搜索"
                onChange={(event) => {
                  setQuery(event.target.value)
                  setPage(1)
                  setSelected(null)
                  setWiden(null)
                  setError('')
                }}
              />
            </label>

            <p className="continuation-list-status ps-muted" role="status">{listStatus}</p>

            {results.error && (
              <div className="continuation-load-error">
                <State kind="error">{results.error}</State>
                <button type="button" className="ps-chip" onClick={() => setAttempt((value) => value + 1)}>重试</button>
              </div>
            )}

            {results.rows.length > 0 && (
              <div className="continuation-results" aria-busy={results.loading}>
                {results.rows.map((item) => {
                  const taken = item.continues
                  const isSelected = selected?.id === item.id
                  const facts = [
                    dateLabel(item.published_at),
                    gapTo(item),
                    item.visibility === 'private' ? '仅自己' : '',
                  ].filter((part, idx, arr) => part && arr.indexOf(part) === idx).join(' · ')
                  return (
                    <button
                      type="button"
                      key={item.id}
                      className="continuation-result-item"
                      disabled={Boolean(taken) || busy}
                      aria-pressed={isSelected}
                      onClick={() => {
                        setSelected(item)
                        setWiden(null)
                        setError('')
                        setNotice('')
                      }}
                    >
                      <strong>{continuationLabel(item)}</strong>
                      <span>{facts}</span>
                      {taken && (
                        <small className="continuation-result-taken">
                          {taken.state === 'available'
                            ? `已接着《${continuationLabel(taken)}》写`
                            : '已接着别的文章写'}
                        </small>
                      )}
                    </button>
                  )
                })}
              </div>
            )}

            {results.pagination?.total_pages > 1 && (
              <nav className="continuation-pagination" aria-label="候选文章分页">
                <button type="button" className="ps-chip" disabled={!results.pagination.has_previous || busy}
                  onClick={() => setPage((value) => value - 1)}>上一页</button>
                <span className="ps-muted">{page} / {results.pagination.total_pages}</span>
                <button type="button" className="ps-chip" disabled={!results.pagination.has_next || busy}
                  onClick={() => setPage((value) => value + 1)}>下一页</button>
              </nav>
            )}

            {selected && (
              <p className="continuation-selection-summary">
                {direction === 'earlier'
                  ? <>这篇将接着《<strong>{continuationLabel(selected)}</strong>》写</>
                  : <>《<strong>{continuationLabel(selected)}</strong>》将接着这篇写</>}
              </p>
            )}

            {widen && (
              <div className="studio-chain-warning" role="alert">
                <p>接上后，下面这些仅自己可见的文章也会一并公开：</p>
                <ul>
                  {widen.map((item) => <li key={item.id}>《{continuationLabel(item)}》</li>)}
                </ul>
              </div>
            )}
          </>
        )}

        {error && <State kind="error">{error}</State>}

        <div className="studio-dialog-actions">
          <button type="button" className="ps-chip" disabled={busy} onClick={onClose}>
            {blocked ? '关闭' : '取消'}
          </button>
          {!blocked && (
            <button type="button" className="ps-pill" disabled={!selected || busy} onClick={submitLink}>
              {busy ? '正在接上…' : widen ? '确认公开并接上' : '接上'}
            </button>
          )}
        </div>
      </div>
    </Dialog>
  )
}

export function ContinuationLinkDialog({ open, post, onUpdated, onClose }) {
  if (!open || !post) return null
  return <ContinuationLinkSession key={post.id} post={post} onUpdated={onUpdated} onClose={onClose} />
}
