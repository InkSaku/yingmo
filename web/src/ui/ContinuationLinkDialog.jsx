import { useId, useState } from 'react'
import { continuationGapLabel, continuationLabel } from '../data/continuations.js'
import { dateLabel } from '../data/feedFormat.js'
import { linkContinuation, unlinkContinuation, useContinuationCandidates } from '../data/useContinuations.js'
import { Dialog } from './ExtraControls.jsx'
import { State } from './Primitives.jsx'
import { StudioEditorMark } from './StudioEditorMark.jsx'
import { WritingLines } from './StudioWaiting.jsx'

function ContinuationLinkSession({ post, onUpdated, onClose }) {
  const searchId = useId()
  const source = post.continuation?.source ?? post.continues ?? null
  const isDraft = !post.published_at && post.status === 'draft'
  const currentTitle = post.title?.trim() || (isDraft ? '当前草稿' : '当前文章')
  const [direction, setDirection] = useState(isDraft ? 'earlier' : (source ? 'later' : 'earlier'))
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const [attempt, setAttempt] = useState(0)
  const [selectedId, setSelectedId] = useState(null)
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
  const selected = results.rows.find((item) => item.id === selectedId && !item.continues)

  function clearSelection() {
    setSelectedId(null)
    setWiden(null)
    setError('')
  }

  function switchDirection(next) {
    if (next === direction || busy) return
    setDirection(next)
    setQuery('')
    setPage(1)
    clearSelection()
    setNotice('')
  }

  function handleDirectionKeyDown(event) {
    if (!busy && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
      event.preventDefault()
      event.currentTarget.querySelector('[role="tab"][aria-selected="false"]')?.focus()
      switchDirection(direction === 'earlier' ? 'later' : 'earlier')
    }
  }

  function updateQuery(next) {
    setQuery(next)
    setPage(1)
    clearSelection()
  }

  function changePage(next) {
    setPage(next)
    clearSelection()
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
      const linked = direction === 'earlier' ? `已接上，前一篇是《${name}》` : `已接上，后一篇是《${name}》`
      const message = `${linked}${widen?.length ? `，${widen.length} 篇一起改为公开` : ''}。`
      await onUpdated(data, message)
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
      await onUpdated(data)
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
      icon={<span className="studio-dialog-plate"><StudioEditorMark name="link" size={15} /></span>}
      closeIcon={<StudioEditorMark name="close" size={15} />}
      className="studio-dialog continuation-link-dialog"
    >
      <div className="continuation-dialog-body">
        <p className="studio-dialog-copy continuation-dialog-lead">
          {isDraft
            ? '给这篇草稿选一个前篇，发布后会自动串进同一系列。'
            : '每篇文章最多接一个前篇，同一系列保持一致的可见范围。'}
        </p>

        {!isDraft && (
          <div className="lp-seg continuation-mode-tabs" role="tablist" aria-label="选择接续方向" onKeyDown={handleDirectionKeyDown}>
            <button
              type="button"
              className="lp-seg-btn"
              role="tab"
              aria-selected={direction === 'earlier'}
              tabIndex={direction === 'earlier' ? 0 : -1}
              onClick={() => switchDirection('earlier')}
            >
              之前写的
            </button>
            <button
              type="button"
              className="lp-seg-btn"
              role="tab"
              aria-selected={direction === 'later'}
              tabIndex={direction === 'later' ? 0 : -1}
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
                <span className="lp-stamp continuation-node-tag is-source">前篇</span>
                <strong className={source.state === 'available' ? 'continuation-node-title' : 'continuation-node-title is-unavailable'}>
                  {source.state === 'available' ? continuationLabel(source) : '原文章已不在'}
                </strong>
              </div>

              <div className="continuation-spine" aria-hidden="true">
                <span className="continuation-spine-line" />
                <span className="continuation-spine-rivet" />
                <span className="continuation-spine-arrow"><StudioEditorMark name="chevron" size={13} /></span>
              </div>

              <div className="continuation-node">
                <span className="lp-stamp is-solid continuation-node-tag is-current">本篇</span>
                <strong className="continuation-node-title">{currentTitle}</strong>
              </div>
            </div>

            <div className="continuation-binding-foot">
              <small className="continuation-binding-note">
                取消接续后两篇各自独立；已经公开的文章不会自动改回仅自己。
              </small>
              <button
                type="button"
                className="lp-btn is-sm is-danger"
                disabled={busy}
                onClick={removeLink}
              >
                <StudioEditorMark name="unlink" size={14} />
                <span>{busy ? '正在取消…' : '取消接续'}</span>
              </button>
            </div>
          </div>
        ) : (
          <>
            <div className="lp-search-wrap continuation-search-wrap">
              <label htmlFor={searchId} className="ps-sr-only">查找文章</label>
              <StudioEditorMark name="search" size={14} />
              <input
                id={searchId}
                type="search"
                maxLength={100}
                value={query}
                disabled={busy}
                placeholder="按标题或正文搜索文章…"
                onChange={(event) => updateQuery(event.target.value)}
              />
              {query && (
                <button
                  type="button"
                  className="lp-search-clear"
                  aria-label="清空搜索"
                  disabled={busy}
                  onClick={() => updateQuery('')}
                >
                  <StudioEditorMark name="close" size={13} />
                </button>
              )}
            </div>

            <p className="continuation-list-status" role="status">{listStatus}</p>

            <div className="continuation-matches" aria-busy={results.loading}>
              {results.error && (
                <div className="continuation-load-error">
                  <State kind="error">{results.error}</State>
                  <button type="button" className="lp-btn is-sm" onClick={() => setAttempt((value) => value + 1)}>
                    重试
                  </button>
                </div>
              )}

              {results.loading && (
                <WritingLines local className="is-candidates" lines={[61, 78, 40, 64]} label="正在查找文章" />
              )}
              {results.rows.length > 0 && (
                <div className="continuation-results">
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
                          setSelectedId(item.id)
                          setWiden(null)
                          setError('')
                          setNotice('')
                        }}
                      >
                        <span
                          className="continuation-check"
                          data-state={isSelected ? 'selected' : (taken ? 'taken' : 'idle')}
                          aria-hidden="true"
                        />
                        <span className="continuation-result-body">
                          <span className="continuation-result-head">
                            <strong>{continuationLabel(item)}</strong>
                            {item.visibility === 'private' && (
                              <span className="lp-stamp">仅自己</span>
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
                    className="lp-btn is-sm"
                    disabled={!results.pagination.has_previous || busy}
                    onClick={() => changePage(page - 1)}
                  >
                    <StudioEditorMark name="left" size={13} />
                    <span>上一页</span>
                  </button>
                  <span className="continuation-page-count">{page} / {results.pagination.total_pages}</span>
                  <button
                    type="button"
                    className="lp-btn is-sm"
                    disabled={!results.pagination.has_next || busy}
                    onClick={() => changePage(page + 1)}
                  >
                    <span>下一页</span>
                    <StudioEditorMark name="right" size={13} />
                  </button>
                </nav>
              )}
            </div>

            {selected && (
              <div className="continuation-selection-summary">
                <span className="lp-row-plate" aria-hidden="true">
                  <StudioEditorMark name="continue" size={14} />
                </span>
                <p>
                  {direction === 'earlier'
                    ? <><strong>前篇</strong>《{continuationLabel(selected)}》 → <strong>本篇</strong></>
                    : <><strong>本篇</strong> → <strong>后篇</strong>《{continuationLabel(selected)}》</>}
                </p>
              </div>
            )}

            {selected && widen && (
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
          <button type="button" className="lp-btn" disabled={busy} onClick={onClose}>
            {blocked ? '关闭' : '取消'}
          </button>
          {!blocked && (
            <button type="button" className="lp-cta" disabled={!selected || busy} onClick={submitLink}>
              <span>{busy ? '正在接上…' : widen ? '确认公开并接上' : '接上'}</span>
              <StudioEditorMark name="right" size={14} />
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
