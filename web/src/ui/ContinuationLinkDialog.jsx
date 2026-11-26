import { useId, useState } from 'react'
import { continuationGapLabel, continuationLabel } from '../data/continuations.js'
import { dateLabel } from '../data/feedFormat.js'
import { linkContinuation, unlinkContinuation, useContinuationCandidates } from '../data/useContinuations.js'
import { Dialog } from './ExtraControls.jsx'
import { InkArrow } from './InkArrow.jsx'
import { State } from './Primitives.jsx'
import { StudioInkMark } from './StudioInkMarks.jsx'

function ContinuationLinkSession({ post, onUpdated, onClose }) {
  const searchId = useId()
  const source = post.continuation?.source ?? post.continues ?? null
  const isDraft = !post.published_at && post.status === 'draft'
  const currentTitle = post.title?.trim() || (isDraft ? '当前草稿' : '当前文章')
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

  function updateQuery(next) {
    setQuery(next)
    setPage(1)
    setSelected(null)
    setWiden(null)
    setError('')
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
        ? (query.trim() ? `找到 ${results.rows.length} 篇匹配文章` : direction === 'earlier' ? '选一篇之前写过的作为前篇' : '选一篇之后写的接在本篇后面')
        : query.trim()
          ? '没有匹配的文章，换个关键词试试。'
          : direction === 'earlier'
            ? '之前没有可以接上的已发布文章。'
            : '之后没有可以接上的已发布文章。'

  return (
    <Dialog
      open
      dismissible={!busy}
      onClose={onClose}
      title="系列接续"
      icon={<span className="studio-dialog-plate"><StudioInkMark name="link" size={20} /></span>}
      className="studio-dialog continuation-link-dialog"
    >
      <div className="continuation-dialog-body">
        <p className="studio-dialog-copy continuation-dialog-lead">
          {isDraft
            ? '给这篇草稿选一个前篇，发布后会自动串进同一系列。'
            : '每篇文章最多接一个前篇，同一系列保持一致的可见范围。'}
        </p>

        {!isDraft && (
          <div className="wood-seg continuation-mode-tabs" role="tablist" aria-label="选择接续方向">
            <button
              type="button"
              className="wood-seg-btn"
              role="tab"
              aria-selected={direction === 'earlier'}
              onClick={() => switchDirection('earlier')}
            >
              之前写的
            </button>
            <button
              type="button"
              className="wood-seg-btn"
              role="tab"
              aria-selected={direction === 'later'}
              onClick={() => switchDirection('later')}
            >
              之后写的
            </button>
          </div>
        )}

        {notice && <p className="continuation-dialog-notice" role="status">{notice}</p>}

        {blocked ? (
          <div className="continuation-binding-card">
            <div className="continuation-binding-diagram">
              <div className="continuation-node">
                <span className="continuation-node-tag is-source">前篇</span>
                <strong className={source.state === 'available' ? 'continuation-node-title' : 'continuation-node-title is-unavailable'}>
                  {source.state === 'available' ? continuationLabel(source) : '原文章已不在'}
                </strong>
              </div>

              <div className="continuation-spine" aria-hidden="true">
                <span className="continuation-spine-line" />
                <span className="continuation-spine-rivet" />
                <span className="continuation-spine-arrow"><InkArrow direction="down" size={14} /></span>
              </div>

              <div className="continuation-node">
                <span className="continuation-node-tag is-current">本篇</span>
                <strong className="continuation-node-title">{currentTitle}</strong>
              </div>
            </div>

            <div className="continuation-binding-foot">
              <small className="continuation-binding-note">
                取消接续后两篇各自独立；已经公开的文章不会自动改回仅自己。
              </small>
              <button
                type="button"
                className="wood-tool-btn wood-tool-btn--danger"
                disabled={busy}
                onClick={removeLink}
              >
                <StudioInkMark name="unlink" size={18} />
                <span>{busy ? '正在取消…' : '取消接续'}</span>
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="continuation-search-box">
              <label htmlFor={searchId} className="ps-sr-only">查找文章</label>
              <span className="continuation-search-icon" aria-hidden="true">
                <StudioInkMark name="search" size={18} />
              </span>
              <input
                id={searchId}
                type="search"
                maxLength={100}
                value={query}
                placeholder="按标题或正文搜索文章…"
                onChange={(event) => updateQuery(event.target.value)}
              />
              {query && (
                <button
                  type="button"
                  className="continuation-search-clear"
                  aria-label="清空搜索"
                  onClick={() => updateQuery('')}
                >
                  ×
                </button>
              )}
            </div>

            <p className="continuation-list-status" role="status">{listStatus}</p>

            {results.error && (
              <div className="continuation-load-error">
                <State kind="error">{results.error}</State>
                <button type="button" className="wood-tool-btn wood-save-btn" onClick={() => setAttempt((value) => value + 1)}>
                  重试
                </button>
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
                      <span className="continuation-check" aria-hidden="true">
                        {isSelected ? '✓' : (taken ? '—' : '')}
                      </span>
                      <span className="continuation-result-body">
                        <span className="continuation-result-head">
                          <strong>{continuationLabel(item)}</strong>
                          {item.visibility === 'private' && (
                            <small className="continuation-private-tag">仅自己</small>
                          )}
                        </span>
                        <span className="continuation-result-facts">{facts}</span>
                        {taken && (
                          <small className="continuation-result-taken">
                            {taken.state === 'available'
                              ? `已接着《${continuationLabel(taken)}》写`
                              : '已接着别的文章写'}
                          </small>
                        )}
                      </span>
                    </button>
                  )
                })}
              </div>
            )}

            {results.pagination?.total_pages > 1 && (
              <nav className="continuation-pagination" aria-label="候选文章分页">
                <button
                  type="button"
                  className="wood-tool-btn wood-save-btn"
                  disabled={!results.pagination.has_previous || busy}
                  onClick={() => setPage((value) => value - 1)}
                >
                  <InkArrow direction="left" size={13} />
                  <span>上一页</span>
                </button>
                <span className="continuation-page-count">{page} / {results.pagination.total_pages}</span>
                <button
                  type="button"
                  className="wood-tool-btn wood-save-btn"
                  disabled={!results.pagination.has_next || busy}
                  onClick={() => setPage((value) => value + 1)}
                >
                  <span>下一页</span>
                  <InkArrow direction="right" size={13} />
                </button>
              </nav>
            )}

            {selected && (
              <div className="continuation-selection-summary">
                <span className="studio-row-plate" aria-hidden="true">
                  <StudioInkMark name="continue" size={16} />
                </span>
                <p>
                  {direction === 'earlier'
                    ? <><strong>前篇</strong>《{continuationLabel(selected)}》 → <strong>本篇</strong></>
                    : <><strong>本篇</strong> → <strong>后篇</strong>《{continuationLabel(selected)}》</>}
                </p>
              </div>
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
          <button type="button" className="wood-tool-btn wood-save-btn" disabled={busy} onClick={onClose}>
            {blocked ? '关闭' : '取消'}
          </button>
          {!blocked && (
            <button type="button" className="wood-cta" disabled={!selected || busy} onClick={submitLink}>
              <span>{busy ? '正在接上…' : widen ? '确认公开并接上' : '接上'}</span>
              <span className="wood-cta-arrow" aria-hidden="true"><InkArrow size={16} /></span>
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
