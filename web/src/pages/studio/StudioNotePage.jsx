import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { ThemeToggle } from '../../app/Shell.jsx'
import { useAuth } from '../../app/auth/use-auth.js'
import { clockTime } from '../../data/feedFormat.js'
import { notePhotos, studioDraftStats, studioSaveLabel, studioSaveTone } from '../../data/studioDraft.js'
import { studioListPath } from '../../data/studioListReturn.js'
import { useStudioPost } from '../../data/useStudioPost.js'
import { IMAGE_ACCEPT, useStudioUpload } from '../../data/useStudioUpload.js'
import { StudioImage } from '../../media/StudioImage.jsx'
import { State } from '../../ui/Primitives.jsx'
import { StudioConflict } from '../../ui/StudioConflict.jsx'
import { StudioEditorMark } from '../../ui/StudioEditorMark.jsx'
import { StudioEmptyState } from '../../ui/StudioEmptyState.jsx'
import { StudioRevisionsDialog } from '../../ui/StudioRevisionsDialog.jsx'
import { StudioTagPicker } from '../../ui/StudioTagPicker.jsx'
import '../../styles/studio-manage.css'

const noteStudio = '/studio/notes'
const PHOTO_DRAG_TYPE = 'application/x-yingmo-note-photo'

function EditorStatus({ error, retry }) {
  const [listPath] = useState(() => studioListPath(noteStudio))
  return (
    <main className="studio-note-loading" id="main" tabIndex={-1}>
      <StudioEmptyState
        tone={error ? 'error' : 'empty'}
        title={error ? '随记没加载出来' : '正在加载…'}
        description={error || ''}
        actions={(
          <>
            <Link className="lp-btn" to={listPath}>
              <StudioEditorMark name="back" />
              <span>返回随记列表</span>
            </Link>
            {retry && <button type="button" className="lp-cta" onClick={retry}>重试</button>}
          </>
        )}
      />
    </main>
  )
}

function NoteEditor({ postId, editorKey }) {
  const { user } = useAuth()
  const navigate = useNavigate()
  const formId = useId()
  const [listPath] = useState(() => studioListPath(noteStudio))
  const assignPost = useCallback((id) => {
    void navigate(`${noteStudio}/${id}`, { replace: true, state: { studioEditorKey: editorKey } })
  }, [editorKey, navigate])
  const studio = useStudioPost(user.id, postId, assignPost, 'note')
  const uploader = useStudioUpload()
  const addButton = useRef(null)
  const files = useRef(null)
  const text = useRef(null)
  const [validation, setValidation] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [showConflict, setShowConflict] = useState(false)
  const [showRevisions, setShowRevisions] = useState(false)
  const [photoNotice, setPhotoNotice] = useState('')
  const [dragging, setDragging] = useState(null)
  const [dropTarget, setDropTarget] = useState(null)
  const photoList = useRef(null)

  const { post, form, edit, save, loading, loadError, saving, conflict, online, dirty } = studio
  const photos = notePhotos(post, form, studio.uploads)
  const draft = !post || post.status === 'draft'
  const busy = submitting || Boolean(uploader.progress)
  const canSave = !busy && !saving && online && !conflict
  const readable = post?.status === 'published' && post.visibility === 'public'
  const stats = useMemo(() => studioDraftStats(form.body), [form.body])
  const saveTone = studioSaveTone(studio)
  const savedAt = post?.updated_at ? clockTime(post.updated_at) : ''

  const isErrorTone = saveTone === 'error' || (saveTone === 'dirty' && !online)

  // 新随记打开就能写，光标接在已有文字后面；作者已经点进别处时不抢。
  const focusedNew = useRef(false)
  useEffect(() => {
    if (postId || loading || focusedNew.current) return
    focusedNew.current = true
    const textarea = text.current
    if (!textarea || (document.activeElement && document.activeElement !== document.body)) return
    textarea.focus({ preventScroll: true })
    textarea.setSelectionRange(textarea.value.length, textarea.value.length)
  }, [postId, loading])
  const statusTone = isErrorTone ? 'error' : saveTone

  let statusMain
  let compactStatus
  if (conflict) {
    statusMain = '版本冲突待处理'
    compactStatus = '冲突'
  } else if (saveTone === 'saving') {
    statusMain = '正在保存…'
    compactStatus = '保存中'
  } else if (saveTone === 'dirty') {
    if (!studio.localAvailable) { statusMain = '尚未保存'; compactStatus = '未保存' }
    else if (!online) { statusMain = '离线 · 已存本机'; compactStatus = '离线' }
    else if (studio.saveError) { statusMain = '已存本机'; compactStatus = '已存本机' }
    else if (studio.recovered) { statusMain = '已恢复本机草稿'; compactStatus = '本机稿' }
    else { statusMain = draft ? '随记有改动' : '有待保存的修改'; compactStatus = '待保存' }
  } else if (!post) {
    statusMain = '新随记'
    compactStatus = '新随记'
  } else if (savedAt) {
    statusMain = `已保存 ${savedAt}`
    compactStatus = '已保存'
  } else {
    statusMain = studioSaveLabel(studio)
    compactStatus = statusMain
  }

  const subParts = []
  if (stats.count > 0) subParts.push(`${stats.count.toLocaleString('zh-CN')} 字`)
  if (photos.length > 0) subParts.push(`${photos.length} 图`)
  const statusSub = subParts.length ? subParts.join(' · ') : (!post ? '停笔自动存稿' : '')

  const filledExtras = [
    form.tag_names.length > 0 ? `${form.tag_names.length} 个标签` : '',
    form.occurred_at ? '已设时间' : '',
    form.title.trim() ? '有标题' : '',
    form.location.trim() ? (form.show_location ? '公开地点' : '已记地点') : '',
  ].filter(Boolean)

  const hasSpecialStatus = !draft && (post?.visibility === 'private' || post?.status === 'archived')
  const specialStatusLabel = post?.status === 'archived' ? '已归档' : '仅自己'
  const canOpenStatusAction = Boolean(conflict || (post?.published_at && online && !busy))

  function change(field, value) {
    setValidation('')
    edit({ [field]: value })
  }

  // 把第 from 张挪到第 to 张的位置。按钮挪完后焦点跟着这张照片走。
  function movePhoto(from, to, focusButton) {
    if (from === to || to < 0 || to >= photos.length) return
    const order = photos.map(({ id }) => id)
    const [id] = order.splice(from, 1)
    order.splice(to, 0, id)
    setValidation('')
    edit({ imageOrder: order })
    setPhotoNotice(`第 ${from + 1} 张照片移到了第 ${to + 1} 张。`)
    if (!focusButton) return
    requestAnimationFrame(() => {
      const card = photoList.current?.querySelector(`[data-photo-id="${id}"]`)
      const preferred = card?.querySelector(`[data-move="${focusButton}"]`)
      const fallback = card?.querySelector(`[data-move="${focusButton === 'earlier' ? 'later' : 'earlier'}"]`)
      ;(preferred && !preferred.disabled ? preferred : fallback)?.focus()
    })
  }

  function dropPhoto(event, index) {
    const id = Number(event.dataTransfer.getData(PHOTO_DRAG_TYPE))
    setDragging(null)
    setDropTarget(null)
    const from = photos.findIndex((photo) => photo.id === id)
    if (from < 0) return
    event.preventDefault()
    movePhoto(from, index)
  }

  async function addPhotos(selected) {
    if (!online || submitting || conflict || !selected.length) return
    setValidation('')
    const images = await uploader.upload(selected, 'note')
    if (images.length) edit({}, images)
  }

  const saveOrPublish = useCallback(async () => {
    if (!canSave) return
    if (!form.body.trim() && !photos.length && !post?.external_video_url) {
      setValidation('请写一点正文，或添加一张照片。')
      text.current?.focus()
      return
    }
    setSubmitting(true)
    setValidation('')
    try {
      await save(draft ? 'publish' : 'manual')
    } finally {
      setSubmitting(false)
    }
  }, [canSave, draft, form.body, photos.length, post?.external_video_url, save])

  useEffect(() => {
    if (loading || loadError) return undefined
    function handleKeyDown(event) {
      if (event.isComposing || event.altKey || event.shiftKey || !(event.metaKey || event.ctrlKey)) return
      if (event.key.toLowerCase() !== 's') return
      event.preventDefault()
      if (event.repeat || showConflict || !canSave) return
      if (draft) {
        if (dirty) void save('manual')
        return
      }
      if (dirty) void saveOrPublish()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [loading, loadError, showConflict, canSave, draft, dirty, save, saveOrPublish])

  function submit(event) {
    event.preventDefault()
    void saveOrPublish()
  }

  if (loading || loadError) return <EditorStatus error={loadError} retry={loadError ? studio.retryLoad : undefined} />

  return (
    <main className="canvas-editor studio-note-canvas" id="main" tabIndex={-1}>
      <header className="canvas-bar">
        <div className="canvas-bar-inner">
          <div className="canvas-bar-left">
            <Link className="lp-btn is-square" to={listPath} aria-label="返回随记列表" title="返回随记列表">
              <StudioEditorMark name="back" />
            </Link>
            <span className="note-wordmark" aria-hidden="true">
              <span>映墨</span>
              <i lang="en">Yingmo.</i>
            </span>
            <span className="lp-stamp note-canvas-badge">随记画布</span>
          </div>

          <div className="canvas-bar-center">
            {canOpenStatusAction ? (
              <button
                type="button"
                className="studio-status-colophon is-interactive"
                data-tone={statusTone}
                role="status"
                title={conflict ? '点击处理版本冲突' : '点击查看修订历史'}
                onClick={() => (conflict ? setShowConflict(true) : setShowRevisions(true))}
              >
                <span className="editor-status-dot" aria-hidden="true" />
                <span className="studio-status-main" title={statusMain}>
                  <span className="editor-status-wide">{statusMain}</span>
                  <span className="editor-status-compact">{compactStatus}</span>
                </span>
                {statusSub && <span className="studio-status-sub">{statusSub}</span>}
              </button>
            ) : (
              <p className="studio-status-colophon" data-tone={statusTone} role="status">
                <span className="editor-status-dot" aria-hidden="true" />
                <span className="studio-status-main" title={statusMain}>
                  <span className="editor-status-wide">{statusMain}</span>
                  <span className="editor-status-compact">{compactStatus}</span>
                </span>
                {statusSub && <span className="studio-status-sub">{statusSub}</span>}
              </p>
            )}
          </div>

          <div className="canvas-bar-right">
            <div className="lp-seg studio-visibility-tabs" role="radiogroup" aria-label="可见范围">
              <label className="lp-seg-btn studio-visibility-option">
                <input
                  type="radio"
                  name="note-visibility"
                  className="ps-sr-only"
                  disabled={submitting}
                  checked={form.visibility === 'public'}
                  onChange={() => change('visibility', 'public')}
                />
                <span>公开</span>
              </label>
              <label className="lp-seg-btn studio-visibility-option">
                <input
                  type="radio"
                  name="note-visibility"
                  className="ps-sr-only"
                  disabled={submitting}
                  checked={form.visibility === 'private'}
                  onChange={() => change('visibility', 'private')}
                />
                <span>仅自己</span>
              </label>
            </div>

            <div className="canvas-bar-actions">
              {post?.published_at && (
                <button
                  type="button"
                  className="lp-btn note-rev-btn"
                  data-qa="note-revisions"
                  disabled={!online || busy}
                  onClick={() => setShowRevisions(true)}
                >
                  <StudioEditorMark name="clock" size={14} />
                  <span className="note-btn-label">修订</span>
                </button>
              )}

              <ThemeToggle className="lp-btn is-square note-theme-btn" iconVariant="editorial" />

              {draft && dirty && (
                <button
                  type="button"
                  className="lp-btn note-save-draft"
                  disabled={!canSave}
                  onClick={() => void save('manual')}
                >
                  保存草稿
                </button>
              )}

              {draft ? (
                <button type="submit" form={formId} className="lp-cta" disabled={!canSave}>
                  <span>{submitting ? '正在提交…' : '发布随记'}</span>
                  <StudioEditorMark name="upRight" size={14} />
                </button>
              ) : dirty ? (
                <button type="submit" form={formId} className="lp-cta" disabled={!canSave}>
                  <span>{submitting ? '正在提交…' : '保存修改'}</span>
                  <StudioEditorMark name="right" size={14} />
                </button>
              ) : (
                readable && (
                  <Link className="lp-cta" to={`/notes/${post.id}`} target="_blank" rel="noopener">
                    <span>查看</span>
                    <StudioEditorMark name="upRight" size={14} />
                  </Link>
                )
              )}
            </div>
          </div>
        </div>
      </header>

      <div className="canvas-stage studio-note-stage" data-proof="closed">
        <div className="canvas-alerts">
          {conflict && (
            <div className="studio-conflict-bar">
              <p role="status">随记已在另一处修改，本机内容仍在。</p>
              <button type="button" className="lp-btn is-sm is-danger" onClick={() => setShowConflict(true)}>处理冲突</button>
            </div>
          )}
          {!studio.localAvailable && dirty && <State kind="error">本机存储暂不可用。离开前请先保存或复制正文。</State>}
          {uploader.progress && (
            <p className="studio-upload-progress ps-muted" role="status">
              正在上传照片 {uploader.progress.current} / {uploader.progress.total}
            </p>
          )}
          {uploader.error && <State kind="error">{uploader.error}</State>}
          {(validation || studio.saveError) && <State kind="error">{validation || studio.saveError.message}</State>}
        </div>

        <div className="studio-note-kicker">
          <div className="studio-note-kicker-main">
            <h1 className="studio-note-kicker-title">{draft ? '写随记' : '编辑随记'}</h1>
            {hasSpecialStatus && <span className="lp-stamp is-dashed">{specialStatusLabel}</span>}
          </div>
          <div className="studio-note-kicker-actions">
            <button
              ref={addButton}
              type="button"
              className="lp-row-act"
              disabled={!online || busy || conflict}
              onClick={() => files.current?.click()}
            >
              <span className="lp-row-plate" aria-hidden="true">
                <StudioEditorMark name="image" size={14} />
              </span>
              <span>添加照片</span>
            </button>
            <input
              ref={files}
              type="file"
              hidden
              multiple
              accept={IMAGE_ACCEPT}
              onChange={(event) => {
                const selected = [...event.currentTarget.files]
                event.currentTarget.value = ''
                void addPhotos(selected)
              }}
            />
          </div>
        </div>

        <form id={formId} className="studio-note-form" onSubmit={submit}>
          <fieldset disabled={submitting}>
            <label htmlFor="note-text" className="ps-sr-only">随记正文</label>
            <textarea
              ref={text}
              id="note-text"
              className="studio-note-input"
              value={form.body}
              placeholder="今天想记下什么？"
              onChange={(event) => change('body', event.currentTarget.value)}
              onPaste={(event) => {
                const selected = [...event.clipboardData.files].filter((file) => file.type.startsWith('image/'))
                if (!selected.length) return
                event.preventDefault()
                void addPhotos(selected)
              }}
            />
            <p className="studio-input-help ps-muted">支持直接粘贴照片 · Ctrl/⌘ + S 保存</p>

            {photos.length > 0 && (
              <ul ref={photoList} className="studio-note-thumbnails" aria-label="随记配图">
                {photos.map((photo, index) => (
                  <li
                    key={photo.id}
                    className="lp-print-frame studio-note-photo-card"
                    data-photo-id={photo.id}
                    data-dragging={dragging === photo.id || undefined}
                    data-drop-target={(dropTarget === photo.id && dragging !== photo.id) || undefined}
                    draggable={photos.length > 1 && !submitting}
                    onDragStart={(event) => {
                      event.dataTransfer.effectAllowed = 'move'
                      event.dataTransfer.setData(PHOTO_DRAG_TYPE, String(photo.id))
                      setDragging(photo.id)
                    }}
                    onDragEnd={() => {
                      setDragging(null)
                      setDropTarget(null)
                    }}
                    onDragOver={(event) => {
                      if (!event.dataTransfer.types.includes(PHOTO_DRAG_TYPE)) return
                      event.preventDefault()
                      event.dataTransfer.dropEffect = 'move'
                      if (dropTarget !== photo.id) setDropTarget(photo.id)
                    }}
                    onDragLeave={(event) => {
                      if (!event.currentTarget.contains(event.relatedTarget)) setDropTarget(null)
                    }}
                    onDrop={(event) => dropPhoto(event, index)}
                  >
                    <StudioImage media={photo} thumbnail />
                    {photos.length > 1 && (
                      <span className="studio-note-move">
                        <button
                          type="button"
                          data-move="earlier"
                          disabled={index === 0}
                          aria-label={`把第 ${index + 1} 张照片往前移`}
                          onClick={() => movePhoto(index, index - 1, 'earlier')}
                        >
                          ←
                        </button>
                        <button
                          type="button"
                          data-move="later"
                          disabled={index === photos.length - 1}
                          aria-label={`把第 ${index + 1} 张照片往后移`}
                          onClick={() => movePhoto(index, index + 1, 'later')}
                        >
                          →
                        </button>
                      </span>
                    )}
                    <button
                      className="studio-note-remove"
                      type="button"
                      aria-label={`移除第 ${index + 1} 张照片`}
                      onClick={() => {
                        setValidation('')
                        studio.removeNoteImage(photo.id)
                        addButton.current?.focus()
                      }}
                    >
                      移除
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {photos.length > 1 && (
              <p className="studio-input-help ps-muted">拖动照片或点 ← → 调整顺序，第一张会出现在随记列表里。</p>
            )}
            <p className="ps-sr-only" role="status">{photoNotice}</p>
          </fieldset>

          <fieldset className="studio-note-details" disabled={submitting}>
            <details className="lp-details">
              <summary className="studio-note-details-summary">
                <span className="studio-note-details-label">
                  <strong>补充设置</strong>
                  <span className="studio-note-details-hint">
                    {filledExtras.length > 0 ? filledExtras.join(' · ') : '标签、记录时间、标题与地点'}
                  </span>
                </span>
                <span className="studio-note-details-chevron" aria-hidden="true">
                  <StudioEditorMark name="chevron" size={14} />
                </span>
              </summary>

              <div className="studio-note-details-body">
                <div className="studio-setting-group">
                  <div className="studio-setting-field">
                    <span>标签（选填）</span>
                    <StudioTagPicker
                      value={form.tag_names}
                      onChange={(nextTags) => change('tag_names', nextTags)}
                      disabled={submitting || !online}
                      initialTags={post?.tags ?? []}
                      active={online}
                    />
                  </div>
                </div>

                <div className="studio-setting-group">
                  <div className="studio-note-meta-grid">
                    <label className="studio-setting-field">
                      <span>记录时间（北京时间）</span>
                      <input
                        type="datetime-local"
                        className="studio-datetime-input"
                        value={form.occurred_at}
                        onChange={(event) => change('occurred_at', event.currentTarget.value)}
                      />
                    </label>
                    <label className="studio-setting-field">
                      <span>标题（选填）</span>
                      <input
                        maxLength={240}
                        placeholder="留空则按日期展示"
                        value={form.title}
                        onChange={(event) => change('title', event.currentTarget.value)}
                      />
                    </label>
                  </div>

                  <label className="studio-setting-field">
                    <span>地点（选填）</span>
                    <input
                      maxLength={255}
                      placeholder="例如：图书馆、操场"
                      value={form.location}
                      onChange={(event) => change('location', event.currentTarget.value)}
                    />
                  </label>

                  <label className="studio-switch-row">
                    <span className="studio-switch-copy">
                      <span>显示地点</span>
                      <small>打开后，读者能在公开随记里看到地点。</small>
                    </span>
                    <input
                      type="checkbox"
                      className="studio-switch-input"
                      checked={form.show_location}
                      onChange={(event) => change('show_location', event.currentTarget.checked)}
                    />
                  </label>
                </div>
              </div>
            </details>
          </fieldset>
        </form>
      </div>

      {showConflict && <StudioConflict studio={studio} label="随记" onClose={() => setShowConflict(false)} />}
      <StudioRevisionsDialog
        open={showRevisions}
        post={post}
        dirty={dirty}
        online={online}
        onRestored={(restoredPost) => studio.replacePostFromServer(restoredPost)}
        onClose={() => setShowRevisions(false)}
      />
    </main>
  )
}

export default function StudioNotePage() {
  const { entry } = useParams()
  const { key, state } = useLocation()
  const postId = Number(entry)
  const editorKey = state?.studioEditorKey || key
  if (entry !== 'new' && (!/^\d+$/.test(entry) || !Number.isSafeInteger(postId) || postId < 1)) {
    return <EditorStatus error="找不到这条随记。" />
  }
  return <NoteEditor key={editorKey} editorKey={editorKey} postId={entry === 'new' ? null : postId} />
}
