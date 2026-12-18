import { useEffect, useMemo, useRef, useState } from 'react'
import { getPostRevisionDetail, getPostRevisions, restorePostRevision } from '../api/studio.js'
import { renderMarkdown } from '../content/MarkdownContent.jsx'
import { clockTime, dateLabel } from '../data/feedFormat.js'
import { restoredNotice, restoreEffect, revisionChangedLabels, revisionReasonLabel } from '../data/revisions.js'
import { StudioImage } from '../media/StudioImage.jsx'
import { Dialog } from './ExtraControls.jsx'
import { State } from './Primitives.jsx'
import { StudioEditorMark } from './StudioEditorMark.jsx'
import { WritingLines } from './StudioWaiting.jsx'

function RevisionSnapshotBody({ snapshot }) {
  const plain = snapshot.content_format === 'plain'
  const isNote = snapshot.post_type === 'note'
  const { content } = useMemo(
    () => (plain
      ? { content: null }
      : renderMarkdown({
          html: snapshot.rendered_html || '',
          media: snapshot.bound_media || [],
          title: snapshot.title || '',
          imageComponent: StudioImage,
        })),
    [plain, snapshot.rendered_html, snapshot.bound_media, snapshot.title],
  )
  const notePhotos = useMemo(() => {
    if (!isNote || !snapshot.bound_media?.length) return []
    const body = snapshot.body || ''
    return snapshot.bound_media.filter(
      (item) => (item.kind === 'image' || item.kind === 'live_photo_image')
        && !body.includes(`[[ym-media:${item.id}]]`),
    )
  }, [isNote, snapshot.bound_media, snapshot.body])

  if (!snapshot.body?.trim() && !notePhotos.length) {
    return <p className="ps-muted">这一版没有正文或配图内容。</p>
  }
  return (
    <>
      {snapshot.body?.trim() && (
        plain
          ? <p className="studio-revision-plain">{snapshot.body}</p>
          : <div className="markdown-content studio-revision-prose">{content}</div>
      )}
      {notePhotos.length > 0 && (
        <ul className="studio-revision-photos" aria-label="该版本的随记配图">
          {notePhotos.map((photo) => (
            <li key={photo.id} className="lp-print-frame">
              <StudioImage media={photo} thumbnail />
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

export function StudioRevisionsDialog(props) {
  return props.open && props.post ? <RevisionSession key={props.post.id} {...props} /> : null
}

function RevisionSession({ open, post, dirty = false, saving = false, online = true, onRestored, onClose }) {
  const [page, setPage] = useState(1)
  const [listState, setListState] = useState({ items: [], pagination: null, loading: true, error: '' })
  const [selectedId, setSelectedId] = useState(null)
  const [detailResult, setDetailResult] = useState(null)
  const [detailAttempt, setDetailAttempt] = useState(0)
  const [confirming, setConfirming] = useState(false)
  const [restoring, setRestoring] = useState(false)
  const [restoreError, setRestoreError] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const previewRef = useRef(null)

  const postId = post?.id ?? null
  const detailRequest = useMemo(() => (open && postId && selectedId ? { postId, selectedId, detailAttempt } : null),
    [open, postId, selectedId, detailAttempt])
  const detail = detailResult?.request === detailRequest ? detailResult : null
  const blocked = saving || (dirty && (post?.status === 'draft' || detail?.data?.draft_body))
  const detailLoading = Boolean(detailRequest && !detail)

  useEffect(() => {
    if (!open || !postId) return undefined
    const controller = new AbortController()
    let active = true
    Promise.resolve().then(() => {
      if (!active) return
      setListState((prev) => ({ ...prev, loading: true, error: '' }))
      setRestoreError('')
    })
    getPostRevisions(postId, { page, pageSize: 20 }, controller.signal)
      .then(({ data, meta }) => {
        if (!active || controller.signal.aborted) return
        const items = data ?? []
        setListState({ items, pagination: meta?.pagination ?? null, loading: false, error: '' })
        setSelectedId((prev) => (items.some((item) => item.id === prev) ? prev : (items[0]?.id ?? null)))
      })
      .catch((error) => {
        if (!active || controller.signal.aborted || error.code === 'REQUEST_ABORTED') return
        setListState({ items: [], pagination: null, loading: false, error: error.message || '无法读取修订历史。' })
      })
    return () => {
      active = false
      controller.abort()
    }
  }, [open, postId, page, reloadKey, post?.edit_version])

  useEffect(() => {
    if (!detailRequest) return undefined
    const controller = new AbortController()
    let active = true
    Promise.resolve().then(() => {
      if (!active) return
      setConfirming(false)
      setRestoreError('')
    })
    getPostRevisionDetail(detailRequest.postId, detailRequest.selectedId, controller.signal)
      .then(({ data }) => {
        if (!active || controller.signal.aborted) return
        setDetailResult({ request: detailRequest, data, error: '' })
      })
      .catch((error) => {
        if (!active || controller.signal.aborted || error.code === 'REQUEST_ABORTED') return
        setDetailResult({ request: detailRequest, data: null, error: error.message || '无法读取该版本详情。' })
      })
    return () => {
      active = false
      controller.abort()
    }
  }, [detailRequest])

  function retryDetail() {
    previewRef.current?.focus({ preventScroll: true })
    setDetailAttempt((attempt) => attempt + 1)
  }

  function handleClose() {
    if (restoring) return
    setConfirming(false)
    setRestoreError('')
    setPage(1)
    onClose()
  }

  async function handleRestore() {
    if (!post || !detail?.data || blocked || restoring || !online) return
    setRestoring(true)
    setRestoreError('')
    try {
      const { data } = await restorePostRevision(post.id, selectedId, post.edit_version)
      onRestored(data.post, restoredNotice(post, data.post, detail.data, data.warnings))
      handleClose()
    } catch (error) {
      setRestoreError(error.message || '恢复失败，请刷新后重试。')
    } finally {
      setRestoring(false)
    }
  }

  const snapshot = detail?.data?.snapshot
  const firstLoad = listState.loading && !listState.items.length
  const pagination = listState.pagination
  const body = snapshot && (
    <div className="studio-revision-body" key={detail.data.id}>
      <RevisionSnapshotBody snapshot={snapshot} />
    </div>
  )

  return (
    <Dialog
      open={open}
      dismissible={!restoring}
      onClose={handleClose}
      title="修订历史"
      icon={<span className="studio-dialog-plate"><StudioEditorMark name="clock" size={15} /></span>}
      closeIcon={<StudioEditorMark name="close" size={15} />}
      className="studio-dialog studio-revisions-dialog"
    >
      {post && (
        <div className="studio-revisions-current">
          <span className="studio-revisions-current-title">
            当前稿：{post.title?.trim() || (post.post_type === 'note' ? '无标题随记' : '无标题文章')}
          </span>
          <span className="lp-stamp">编辑版本 #{post.edit_version}</span>
        </div>
      )}

      {listState.error && (
        <div className="studio-manage-status">
          <State kind="error">{listState.error}</State>
          <button type="button" className="lp-btn is-sm" onClick={() => setReloadKey((v) => v + 1)}>
            重试
          </button>
        </div>
      )}

      {!listState.loading && !listState.error && listState.items.length === 0 && (
        <State>{post?.status === 'draft' ? '还没有草稿快照。大段删减前会保留原正文，最多保留 10 份。' : '还没有历史修订。每次保存修改前会自动留存一份快照。'}</State>
      )}

      {(firstLoad || listState.items.length > 0) && (
        <div className="studio-revisions-layout">
          <div className="studio-revisions-sidebar">
            {firstLoad && <WritingLines local className="is-versions" label="正在读取修订记录" />}
            <ul className="studio-revisions-list" aria-label="历史版本列表" hidden={firstLoad} aria-busy={listState.loading}>
              {listState.items.map((item) => {
                const active = item.id === selectedId
                const labels = revisionChangedLabels(item.changed_fields)
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      className={`studio-revision-item${active ? ' is-active' : ''}`}
                      aria-current={active ? 'true' : undefined}
                      onClick={() => setSelectedId(item.id)}
                    >
                      <div className="studio-revision-item-head">
                        <strong>版本 #{item.source_edit_version}</strong>
                        <time dateTime={item.created_at}>
                          {dateLabel(item.created_at)} {clockTime(item.created_at)}
                        </time>
                      </div>
                      <span className="studio-revision-reason">{item.draft_body && item.reason !== 'restore' ? '草稿删减前' : revisionReasonLabel(item.reason)}</span>
                      {labels.length > 0 && (
                        <span className="studio-revision-fields">改了：{labels.join('、')}</span>
                      )}
                    </button>
                  </li>
                )
              })}
            </ul>

            {pagination && pagination.total_pages > 1 && (
              <nav className="studio-revisions-pager" aria-label="历史版本分页">
                <button
                  type="button"
                  className="lp-btn is-sm"
                  disabled={!pagination.has_previous || listState.loading}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  <StudioEditorMark name="left" size={13} />
                  <span>上一页</span>
                </button>
                <span className="studio-revisions-page-count">{pagination.page} / {pagination.total_pages}</span>
                <button
                  type="button"
                  className="lp-btn is-sm"
                  disabled={!pagination.has_next || listState.loading}
                  onClick={() => setPage((p) => p + 1)}
                >
                  <span>下一页</span>
                  <StudioEditorMark name="right" size={13} />
                </button>
              </nav>
            )}
          </div>

          <section ref={previewRef} tabIndex={-1} className="studio-revisions-preview" aria-label="历史快照预览">
            {(firstLoad || detailLoading) && (
              <WritingLines local className="is-snapshot" lines={[48, 33, 94, 86, 95, 60, 91, 44]} label="正在读取历史快照" />
            )}
            {detail?.error && (
              <div className="studio-manage-status">
                <State kind="error">{detail.error}</State>
                <button type="button" className="lp-btn is-sm" disabled={!online} onClick={retryDetail}>
                  重试读取快照
                </button>
              </div>
            )}
            {snapshot && (
              <>
                <header className="studio-revision-meta">
                  <h3>{snapshot.title || (snapshot.post_type === 'note' ? '无标题随记' : '无标题文章')}</h3>
                  {snapshot.draft_body ? (
                    <p className="ps-muted">
                      快照 {[...(snapshot.body || '')].length.toLocaleString('zh-CN')} 字符，当前已存正文 {[...(post.body || '')].length.toLocaleString('zh-CN')} 字符。
                      仅恢复正文和格式，保留当前设置。
                    </p>
                  ) : <dl className="studio-revision-meta-grid">
                    <div>
                      <dt>可见范围</dt>
                      <dd>{snapshot.visibility === 'public' ? '公开' : '仅自己'}</dd>
                    </div>
                    {snapshot.slug && (
                      <div>
                        <dt>网址</dt>
                        <dd lang="en">/posts/{snapshot.slug}</dd>
                      </div>
                    )}
                    {snapshot.category && (
                      <div>
                        <dt>分类</dt>
                        <dd>{snapshot.category.name}</dd>
                      </div>
                    )}
                    {snapshot.tags?.length > 0 && (
                      <div>
                        <dt>标签</dt>
                        <dd>{snapshot.tags.map((tag) => `#${tag.name}`).join(' ')}</dd>
                      </div>
                    )}
                    {snapshot.location && (
                      <div>
                        <dt>地点</dt>
                        <dd>{snapshot.location}{snapshot.show_location ? '（公开显示）' : '（不公开）'}</dd>
                      </div>
                    )}
                  </dl>}
                </header>

                {!snapshot.draft_body && body}

                {blocked && <p role="status" className="ps-muted">请先保存当前改动或处理冲突，再恢复快照。</p>}
                {restoreError && <State kind="error">{restoreError}</State>}

                <footer className={`studio-revision-actions${snapshot.draft_body ? ' is-draft' : ''}`}>
                  {!confirming ? (
                    <button
                      type="button"
                      className="lp-cta"
                      disabled={blocked || restoring || !online}
                      onClick={() => setConfirming(true)}
                    >
                      <span>{snapshot.draft_body ? '恢复这份正文' : `恢复到版本 #${detail.data.source_edit_version}`}</span>
                      <StudioEditorMark name="right" size={14} />
                    </button>
                  ) : (
                    <div className="studio-revision-confirm">
                      <p className="ps-muted">
                        恢复前系统会先备份当前内容。<span className="studio-revision-effect">{restoreEffect(post, snapshot)}</span>{dirty ? '注意：你编辑器里有未保存的本机改动，恢复后会覆盖。' : ''}
                      </p>
                      <div className="studio-revision-confirm-btns">
                        <button
                          type="button"
                          className="lp-btn"
                          disabled={restoring}
                          onClick={() => setConfirming(false)}
                        >
                          取消
                        </button>
                        <button
                          type="button"
                          className="lp-cta"
                          disabled={blocked || restoring || !online}
                          onClick={() => void handleRestore()}
                        >
                          <span>{restoring ? '正在恢复…' : '确认恢复'}</span>
                        </button>
                      </div>
                    </div>
                  )}
                </footer>
                {snapshot.draft_body && body}
              </>
            )}
          </section>
        </div>
      )}
    </Dialog>
  )
}
