import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../../app/auth/use-auth.js'
import { studioSaveLabel } from '../../data/studioDraft.js'
import { useStudioPost } from '../../data/useStudioPost.js'
import { IMAGE_ACCEPT, useStudioUpload } from '../../data/useStudioUpload.js'
import { StudioImage } from '../../media/StudioImage.jsx'
import { State } from '../../ui/Primitives.jsx'
import { InkArrow } from '../../ui/InkArrow.jsx'
import { StudioConflict } from '../../ui/StudioConflict.jsx'
import { StudioInkMark } from '../../ui/StudioInkMarks.jsx'
import { StudioRevisionsDialog } from '../../ui/StudioRevisionsDialog.jsx'
import { StudioTagPicker } from '../../ui/StudioTagPicker.jsx'
import '../../styles/studio-manage.css'

const noteStudio = '/studio/notes'
const isPhoto = ({ kind }) => kind === 'image' || kind === 'live_photo_image'

function EditorStatus({ error, retry }) {
  return (
    <main className="ps-container studio-workspace studio-notice" id="main" tabIndex={-1}>
      <h1 className="ps-h2">{error ? '随记暂时打不开' : '正在打开随记…'}</h1>
      {error && <State kind="error">{error}</State>}
      {retry && <button type="button" className="wood-tool-btn wood-save-btn" onClick={retry}>重试</button>}
      <Link className="wood-bookmark-link studio-back" to={noteStudio}>
        <span className="wood-bookmark-plate" aria-hidden="true">
          <StudioInkMark name="back" size={18} />
        </span>
        <span>回到随记</span>
      </Link>
    </main>
  )
}

function NoteEditor({ postId, editorKey }) {
  const { user } = useAuth()
  const navigate = useNavigate()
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
  const { post, form, edit, save, loading, loadError, saving, conflict, online, dirty } = studio
  const removed = new Set(form.removedImageIds)
  const photos = [...(post?.bound_media ?? []), ...studio.uploads].filter((image) => isPhoto(image) && !removed.has(image.id))
  const draft = !post || post.status === 'draft'
  const busy = submitting || Boolean(uploader.progress)
  const canSave = !busy && !saving && online && !conflict
  const readable = post?.status === 'published' && post.visibility === 'public'

  function change(field, value) {
    setValidation('')
    edit({ [field]: value })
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
    if (loading || loadError) return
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
    <main className="ps-container studio-workspace studio-note" id="main" tabIndex={-1}>
      <header className="studio-note-heading settle">
        <Link className="wood-bookmark-link studio-back" to={noteStudio}>
          <span className="wood-bookmark-plate" aria-hidden="true">
            <StudioInkMark name="back" size={18} />
          </span>
          <span>回到随记</span>
        </Link>
        <h1 className="ps-h2">{draft ? '写随记' : '编辑随记'}</h1>
      </header>
      <form className="studio-note-form" onSubmit={submit}>
        <fieldset disabled={submitting}>
          <label htmlFor="note-text" className="studio-note-label">正文</label>
          <textarea ref={text} id="note-text" className="studio-note-input" value={form.body}
            placeholder="今天想记下什么？" onChange={(event) => change('body', event.currentTarget.value)}
            onPaste={(event) => {
              const selected = [...event.clipboardData.files].filter((file) => file.type.startsWith('image/'))
              if (!selected.length) return
              event.preventDefault()
              void addPhotos(selected)
            }} />
          <p className="studio-input-help ps-muted">支持粘贴照片，Ctrl/⌘ + S 保存</p>
          <div className="studio-note-photos">
            {photos.length > 0 && (
              <ul className="studio-note-thumbnails" aria-label="随记配图">
                {photos.map((photo, index) => (
                  <li key={photo.id}>
                    <StudioImage media={photo} thumbnail />
                    <button className="wood-mini-btn studio-note-remove" type="button" aria-label={`移除第 ${index + 1} 张照片`}
                      onClick={() => {
                        setValidation('')
                        studio.removeNoteImage(photo.id)
                        addButton.current?.focus()
                      }}>×</button>
                  </li>
                ))}
              </ul>
            )}
            <button ref={addButton} className="wood-tool-btn" type="button" disabled={!online || busy || conflict} onClick={() => files.current.click()}>
              <StudioInkMark name="image" size={20} />
              <span>添加照片</span>
            </button>
            <input ref={files} type="file" hidden multiple accept={IMAGE_ACCEPT} onChange={(event) => {
              const selected = [...event.currentTarget.files]
              event.currentTarget.value = ''
              void addPhotos(selected)
            }} />
          </div>
          {uploader.progress && (
            <p className="ps-muted" role="status">正在上传照片 {uploader.progress.current} / {uploader.progress.total}</p>
          )}
          {uploader.error && <State kind="error">{uploader.error}</State>}

          <fieldset className="studio-visibility">
            <legend>可见范围</legend>
            <div className="wood-seg studio-visibility-tabs">
              <label className="wood-seg-btn studio-visibility-option">
                <input type="radio" name="note-visibility" className="ps-sr-only" checked={form.visibility === 'public'}
                  onChange={() => change('visibility', 'public')} />
                <span>公开</span>
              </label>
              <label className="wood-seg-btn studio-visibility-option">
                <input type="radio" name="note-visibility" className="ps-sr-only" checked={form.visibility === 'private'}
                  onChange={() => change('visibility', 'private')} />
                <span>仅自己</span>
              </label>
            </div>
          </fieldset>
        </fieldset>
        {conflict && (
          <div className="studio-conflict-bar">
            <p role="status">随记已在另一处修改，本机内容仍在。</p>
            <button type="button" className="wood-mini-btn" onClick={() => setShowConflict(true)}>处理冲突</button>
          </div>
        )}
        {!studio.localAvailable && dirty && <State kind="error">离开前请先保存或复制正文。</State>}
        {(validation || studio.saveError) && <State kind="error">{validation || studio.saveError.message}</State>}
        <div className="ps-rule-head studio-note-actions">
          <p className="ps-muted" role="status">{studioSaveLabel(studio)}</p>
          <div className="studio-workspace-actions">
            {post?.published_at && (
              <button type="button" className="wood-tool-btn wood-save-btn" disabled={!online || busy} onClick={() => setShowRevisions(true)}>
                修订历史
              </button>
            )}
            {readable && <Link className="wood-tool-btn wood-save-btn" to={`/notes/${post.id}`} target="_blank" rel="noopener"><span>查看随记</span><InkArrow direction="up-right" size={14} /></Link>}
            {draft && <button type="button" className="wood-tool-btn wood-save-btn" disabled={!canSave || !dirty} onClick={() => void save('manual')}>
              保存草稿
            </button>}
            <button type="submit" className="wood-cta" disabled={!canSave || (!draft && !dirty)}>
              <span>{submitting ? '正在提交…' : draft ? '发布随记' : '保存修改'}</span>
              <span className="wood-cta-arrow" aria-hidden="true"><InkArrow size={16} /></span>
            </button>
          </div>
        </div>
        <fieldset className="studio-note-details" disabled={submitting}>
          <details>
            <summary>标签、时间、标题与地点</summary>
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
            <label className="studio-setting-field">
              <span>记录时间（北京时间）</span>
              <input type="datetime-local" value={form.occurred_at} onChange={(event) => change('occurred_at', event.currentTarget.value)} />
            </label>
            <label className="studio-setting-field">
              <span>标题（选填）</span>
              <input maxLength={240} value={form.title} onChange={(event) => change('title', event.currentTarget.value)} />
            </label>
            <label className="studio-setting-field">
              <span>地点（选填）</span>
              <input maxLength={255} value={form.location} onChange={(event) => change('location', event.currentTarget.value)} />
            </label>
            <label className="studio-setting-toggle">
              <input type="checkbox" checked={form.show_location} onChange={(event) => change('show_location', event.currentTarget.checked)} />
              <span>公开发布时显示地点</span>
            </label>
          </details>
        </fieldset>
      </form>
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
