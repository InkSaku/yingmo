import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { warnBeforeLeaving } from '../../app/leaveGuard.js'
import { useReadingListReturn } from '../../app/readingPosition.js'
import { ThemeToggle } from '../../app/Shell.jsx'
import { useAuth } from '../../app/auth/use-auth.js'
import { measureTextareaRange } from '../../content/markdownEditing.js'
import { notePhotos, studioDraftStats } from '../../data/studioDraft.js'
import { studioListPath } from '../../data/studioListReturn.js'
import { audienceChange } from '../../data/studioPublished.js'
import { useStudioPost } from '../../data/useStudioPost.js'
import { useNoteUploads } from '../../data/useNoteUploads.js'
import { IMAGE_ACCEPT } from '../../data/useStudioUpload.js'
import { Dialog } from '../../ui/ExtraControls.jsx'
import { TimePicker } from '../../ui/TimePicker.jsx'
import { StudioNotePhotos } from '../../ui/StudioNotePhotos.jsx'
import { StudioNoteReview } from '../../ui/StudioNoteReview.jsx'
import { StudioConflict } from '../../ui/StudioConflict.jsx'
import { StudioEditorMark } from '../../ui/StudioEditorMark.jsx'
import { StudioEmptyState } from '../../ui/StudioEmptyState.jsx'
import { CanvasWaiting } from '../../ui/StudioWaiting.jsx'
import { StudioNotice } from '../../ui/StudioNotice.jsx'
import { StudioRevisionsDialog } from '../../ui/StudioRevisionsDialog.jsx'
import { StudioSaveStatus } from '../../ui/StudioSaveStatus.jsx'
import { useWritingPosition } from '../../ui/useWritingPosition.js'
import { followNoteCaret, noteInsets } from '../../ui/noteViewport.js'
import { revealWritingCaret } from '../../ui/writingCaret.js'
import { StudioTagPicker } from '../../ui/StudioTagPicker.jsx'

const noteStudio = '/studio/notes'
const UNDO_DELAY = 8000

function measureNoteCaret(input) {
  const tip = input.selectionDirection === 'backward' ? input.selectionStart : input.selectionEnd
  return measureTextareaRange(input, tip)
}

function EditorStatus({ error, retry }) {
  const [listPath] = useState(() => studioListPath(noteStudio))
  const returnToList = useReadingListReturn(noteStudio)
  return (
    <main className="studio-note-loading" id="main" tabIndex={-1}>
      <StudioEmptyState
        tone="error"
        title="随记没加载出来"
        description={error}
        actions={(
          <>
            <Link className="lp-btn" to={listPath} onClick={returnToList}>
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

function NoteEditor({ postId, editorKey, draftKey }) {
  const { user } = useAuth()
  const navigate = useNavigate()
  const { state } = useLocation()
  const noteForm = useRef(null)
  const [listPath] = useState(() => studioListPath(noteStudio))
  const returnToList = useReadingListReturn(noteStudio)
  const assignPost = useCallback((id) => {
    void navigate(`${noteStudio}/${id}`, { replace: true, state: { studioEditorKey: editorKey, readingList: state?.readingList } })
  }, [editorKey, navigate, state])
  const [scrollFloor, setScrollFloor] = useState(0)
  const [removed, setRemoved] = useState([])
  const [leaving, setLeaving] = useState(false)
  // 输入法的候选串参与排版，确认后才写入本机稿和自动保存队列。
  const [markedText, setMarkedText] = useState(null)
  const composing = markedText !== null
  const studio = useStudioPost(user.id, postId, assignPost, {
    postType: 'note', pauseAutosave: composing || removed.length > 0, draftKey,
  })
  const uploader = useNoteUploads(studio.addNoteImage, studio.conflict || !studio.online)
  const pending = uploader.queue.length
  const addButton = useRef(null)
  const files = useRef(null)
  const text = useRef(null)
  const caretFrame = useRef(0)
  const [validation, setValidation] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [review, setReview] = useState(null)
  const [notice, setNotice] = useState(null)
  const [showConflict, setShowConflict] = useState(false)
  const [showRevisions, setShowRevisions] = useState(false)
  const photoList = useRef(null)

  const { post, form, edit, save, loading, loadError, saving, conflict, online, dirty } = studio
  const displayedBody = markedText ?? form.body
  const photos = notePhotos(post, form, studio.uploads)
  const draft = !post || post.status === 'draft'
  const busy = submitting || composing || pending > 0
  const canSave = !busy && !saving && online && !conflict
  const readable = post?.status === 'published' && post.visibility === 'public'
  const stats = useMemo(() => studioDraftStats(form.body), [form.body])
  const verifyPublish = Boolean(studio.saveError?.pendingPublication)

  const lastRemoved = removed.at(-1)
  const leaveMessage = `还有 ${pending} 张照片未上传成功。离开后需要重新选择这些照片。`

  useEffect(() => {
    if (!lastRemoved) return
    const timer = setTimeout(() => setRemoved([]), UNDO_DELAY)
    return () => clearTimeout(timer)
  }, [lastRemoved])

  useEffect(() => {
    if (!pending) return
    return warnBeforeLeaving(leaveMessage)
  }, [pending, leaveMessage])

  const revealCaret = useCallback(() => {
    cancelAnimationFrame(caretFrame.current)
    caretFrame.current = requestAnimationFrame(() => {
      const input = text.current
      if (!input || document.activeElement !== input) return
      revealWritingCaret(input, measureNoteCaret(input))
    })
  }, [])

  useLayoutEffect(() => {
    const viewport = window.visualViewport
    const input = text.current
    const editor = input?.closest('.studio-note-canvas')
    if (!viewport || !editor) return
    const bar = editor.querySelector('.canvas-bar')
    let previous
    function update() {
      const { top, bottom, keyboard } = noteInsets(viewport, window.innerHeight)
      const next = { top, height: viewport.height, scale: viewport.scale }
      // 先记下这次的视口：下面滚动后会当场再对齐一次，不能拿旧高度重复补偿。
      const last = previous
      previous = next
      editor.style.setProperty('--note-top', top + 'px')
      editor.style.setProperty('--note-bottom', bottom + 'px')
      editor.style.setProperty('--note-keyboard', keyboard + 'px')
      editor.toggleAttribute('data-short-viewport', next.scale === 1 && next.height < 500)
      // 不追随主动翻阅，只在键盘盖住原本可见的行时补偿。
      if (last && next.height < last.height && document.activeElement === input) {
        const caret = measureNoteCaret(input)
        if (followNoteCaret(caret, last, next, bar.offsetHeight)) revealWritingCaret(input, caret)
      }
    }
    update()
    viewport.addEventListener('resize', update)
    viewport.addEventListener('scroll', update)
    window.addEventListener('pageshow', update)
    return () => {
      viewport.removeEventListener('resize', update)
      viewport.removeEventListener('scroll', update)
      window.removeEventListener('pageshow', update)
      cancelAnimationFrame(caretFrame.current)
    }
  }, [loading, loadError])

  useWritingPosition({ ownerId: user.id, studio, bodyRef: text })

  // 新随记打开就能写，光标接在已有文字后面；作者已经点进别处时不抢。
  const focusedNew = useRef(false)
  useEffect(() => {
    if (postId || loading || focusedNew.current) return
    focusedNew.current = true
    const textarea = text.current
    if (!textarea || (document.activeElement && document.activeElement !== document.body)) return
    textarea.focus({ preventScroll: true })
    textarea.setSelectionRange(textarea.value.length, textarea.value.length)
    if (textarea.value) revealCaret()
  }, [postId, loading, revealCaret])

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
  const specialStatusLabel = post?.status === 'archived' ? '已归档' : form.visibility === 'private' ? '仅自己' : '保存后公开'

  function change(field, value) {
    setValidation('')
    edit({ [field]: value })
  }

  // 整行消失时先保住当前视口，避免浏览器按新页高把照片推到底部。
  useEffect(() => {
    if (!scrollFloor) return
    const release = () => setScrollFloor(0)
    const scroll = () => { if (window.scrollY <= 0) release() }
    window.addEventListener('scroll', scroll)
    window.addEventListener('resize', release)
    return () => {
      window.removeEventListener('scroll', scroll)
      window.removeEventListener('resize', release)
    }
  }, [scrollFloor])

  function removePhoto(photo, index, slot) {
    setScrollFloor(photos.length > 1 && window.scrollY ? window.scrollY + window.innerHeight : 0)
    setValidation('')
    const body = form.body.includes(`[[ym-media:${photo.id}]]`) ? form.body : undefined
    setRemoved(items => [...items, { photo, index, slot, body }])
    uploader.replaceAnchor(photo.id, photos[index + 1]?.id ?? null)
    studio.removeNoteImage(photo.id)
  }

  function undoRemoval() {
    const { photo, index, body } = lastRemoved
    const afterRemoval = body?.replaceAll(`[[ym-media:${photo.id}]]`, '')
    studio.addNoteImage(photo, photos[index]?.id, form.body === afterRemoval ? body : undefined)
    setRemoved(items => items.slice(0, -1))
    setValidation('')
    requestAnimationFrame(() => {
      const card = photoList.current?.querySelector(`[data-photo-id="${photo.id}"]`)
      card?.querySelector('.studio-note-remove')?.focus({ preventScroll: true })
      card?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
    })
  }
  const undoFromKeyboard = useEffectEvent(undoRemoval)

  function choosePhotos() {
    const input = text.current
    const picker = files.current
    if (!window.matchMedia('(pointer: coarse)').matches) {
      const { selectionStart, selectionEnd, selectionDirection } = input
      const previousFocus = document.activeElement
      // 原生 cancel 不经过 React 的文件输入事件。选完即归还光标，上传结束时不抢焦点。
      function resumeWriting() {
        picker.removeEventListener('cancel', resumeWriting)
        picker.removeEventListener('change', resumeWriting)
        if (!input.isConnected || ![previousFocus, picker, document.body].includes(document.activeElement)) return
        input.focus({ preventScroll: true })
        input.setSelectionRange(selectionStart, selectionEnd, selectionDirection)
      }
      picker.addEventListener('cancel', resumeWriting)
      picker.addEventListener('change', resumeWriting)
    }
    picker.click()
  }

  function addPhotos(selected) {
    if (submitting || conflict || verifyPublish || !selected.length) return
    setValidation('')
    uploader.add(selected)
  }

  const verifyResult = useCallback(async () => {
    if (await save('verify')) setReview('published')
  }, [save])

  const openReview = useCallback(() => {
    if (busy || conflict) return
    if (verifyPublish) return void verifyResult()
    if (!noteForm.current.reportValidity()) return
    if (!form.body.trim() && !photos.length && !post?.external_video_url) {
      setValidation('请写一点正文，或添加一张照片。')
      text.current?.focus()
      return
    }
    setValidation('')
    setReview('preview')
  }, [busy, conflict, form.body, photos.length, post?.external_video_url, verifyPublish, verifyResult])

  async function confirmReview() {
    if (!canSave || review !== 'preview' || (!draft && !dirty)) return
    setSubmitting(true)
    const change = draft ? 'published' : audienceChange(post, form.visibility)
    try {
      const saved = await save(draft ? 'publish' : 'manual')
      if (saved) setRemoved([])
      setReview(saved && change !== 'closed' ? change : null)
      if (saved && change === 'closed') setNotice({ message: '已改为仅自己，读者看不到了。' })
    } finally {
      setSubmitting(false)
    }
  }

  function resumeEditing() {
    setReview(null)
    requestAnimationFrame(() => {
      text.current?.focus({ preventScroll: true })
      revealCaret()
    })
  }

  const saveEdits = useCallback(async () => {
    if (!canSave || !dirty || verifyPublish) return
    if (!draft) {
      const audienceChanged = post.visibility !== form.visibility || Boolean(post.show_location) !== form.show_location
        || (form.show_location && (post.location ?? '') !== form.location.trim())
      if (audienceChanged || (!form.body.trim() && !photos.length && !post.external_video_url)) return openReview()
      if (!noteForm.current.reportValidity()) return
    }
    if (await save('manual')) setRemoved(current => current.filter(item => !removed.includes(item)))
  }, [canSave, dirty, draft, post, form, photos.length, removed, save, openReview, verifyPublish])

  useEffect(() => {
    if (loading || loadError) return undefined
    function handleKeyDown(event) {
      if (event.isComposing || composing || event.altKey || event.shiftKey || !(event.metaKey || event.ctrlKey)) return
      if (review) {
        if (event.key.toLowerCase() === 's') event.preventDefault()
        return
      }
      if (lastRemoved && !submitting && !saving && !event.repeat && event.key.toLowerCase() === 'z'
        && (photoList.current?.contains(event.target) || event.target === addButton.current)) {
        event.preventDefault()
        undoFromKeyboard()
        return
      }
      if (event.key.toLowerCase() !== 's') return
      event.preventDefault()
      if (event.repeat || showConflict || showRevisions || leaving) return
      void saveEdits()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [loading, loadError, showConflict, showRevisions, leaving, review, composing, saveEdits, lastRemoved, submitting, saving])

  if (loadError) return <EditorStatus error={loadError} retry={studio.retryLoad} />
  if (loading) return <CanvasWaiting notes creating={!postId} />

  return (
    <main className="canvas-editor studio-note-canvas" id="main" tabIndex={-1}
      style={scrollFloor ? { minBlockSize: scrollFloor } : undefined}>
      <header className="canvas-bar">
        <div className="canvas-bar-inner">
          <div className="canvas-bar-left">
            <Link className="lp-btn note-back" to={listPath} aria-label="返回随记列表" title="返回随记列表"
              onClick={event => {
                if (!pending) return returnToList(event)
                if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
                event.preventDefault()
                setLeaving(true)
              }}>
              <StudioEditorMark name="back" />
              <span>随记</span>
            </Link>
            <StudioSaveStatus
              studio={studio}
              busy={busy}
              uploads={uploader}
              onPhotos={() => {
                const target = photoList.current?.querySelector('[data-upload="failed"] button:enabled')
                  ?? photoList.current?.querySelector('[data-upload] button:enabled')
                target?.focus()
                target?.closest('li')?.scrollIntoView({ block: 'nearest' })
              }}
              onSave={saveEdits}
              onVerify={verifyResult}
              onDialog={action => action === 'conflict' ? setShowConflict(true) : setShowRevisions(true)}
            />
          </div>

          <div className="canvas-bar-center">
            {statusSub && <span className="studio-status-sub">{statusSub}</span>}
          </div>

          <div className="canvas-bar-right">
            {post?.id && (
              <button
                type="button"
                className="lp-btn note-rev-btn"
                data-qa="note-revisions"
                aria-label="修订历史"
                disabled={!online || busy}
                onClick={() => setShowRevisions(true)}
              >
                <StudioEditorMark name="clock" size={14} />
                <span className="note-btn-label">修订</span>
              </button>
            )}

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
              <ThemeToggle className="lp-btn is-square note-theme-btn" iconVariant="editorial" />

              <div className="note-submit-slot">
                {draft || dirty || composing || verifyPublish ? (
                  <button type="button" onClick={openReview} className="lp-cta" aria-haspopup="dialog"
                    disabled={busy || conflict || (verifyPublish && !canSave)}>
                    {submitting ? '提交中…' : verifyPublish ? '核对结果' : draft ? '预览发布' : '预览修改'}
                  </button>
                ) : readable ? (
                  <Link className="lp-cta" to={`/notes/${post.id}`} target="_blank" rel="noopener">
                    <span>查看</span>
                    <StudioEditorMark name="upRight" size={14} />
                  </Link>
                ) : (
                  <button type="button" className="lp-cta" disabled={busy || conflict}
                    onClick={() => setReview('read')}>查看成稿</button>
                )}
              </div>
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
              disabled={submitting || conflict || verifyPublish}
              onClick={choosePhotos}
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
                addPhotos(selected)
              }}
            />
          </div>
        </div>

        {/* 补充字段的回车不能触发发布。提交操作仅绑定在顶栏按钮上。 */}
        <form ref={noteForm} className="studio-note-form" onSubmit={event => event.preventDefault()}>
          <fieldset disabled={submitting}>
            <label htmlFor="note-text" className="ps-sr-only">随记正文</label>
            <div className="studio-note-writing">
              <div className="canvas-body-mirror" aria-hidden="true">{`${displayedBody}\n\u200b`}</div>
              <textarea
                ref={text}
                id="note-text"
                className="studio-note-input"
                value={displayedBody}
                aria-invalid={Boolean(validation)}
                aria-describedby={validation ? 'note-validation' : undefined}
                placeholder="今天想记下什么？"
                onCompositionStart={event => setMarkedText(event.currentTarget.value)}
                onChange={event => {
                  const value = event.currentTarget.value
                  if (composing || event.nativeEvent.isComposing) setMarkedText(value)
                  else change('body', value)
                  revealCaret()
                }}
                onCompositionEnd={event => {
                  setMarkedText(null)
                  if (form.body !== event.currentTarget.value) change('body', event.currentTarget.value)
                  revealCaret()
                }}
                onKeyUp={event => {
                  if (composing || event.nativeEvent.isComposing) return
                  if (/^(Arrow(Up|Down|Left|Right)|Home|End|PageUp|PageDown)$/.test(event.key)) revealCaret()
                }}
                onPaste={(event) => {
                  const selected = [...event.clipboardData.files].filter((file) => file.type.startsWith('image/'))
                  if (!selected.length) return
                  event.preventDefault()
                  addPhotos(selected)
                }}
              />
            </div>
            <p className="studio-input-help ps-muted">
              {validation ? (
                <span id="note-validation" role="alert">{validation}</span>
              ) : (
                <>
                  <span className="note-save-hint">{verifyPublish ? '核对发布结果后可继续保存' : draft ? '停笔自动存稿' : '保存修改后生效'}</span>
                  <span className="note-key-hint">支持直接粘贴照片 · Ctrl/⌘ + S 保存</span>
                </>
              )}
            </p>

            <StudioNotePhotos photos={photos} uploader={uploader} studio={studio}
              list={photoList} addButton={addButton}
              onOrder={order => change('imageOrder', order)} onRemove={removePhoto} />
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
                      <TimePicker withDate label="记录时间" value={form.occurred_at}
                        onChange={value => change('occurred_at', value)} />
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
                      <small>{form.visibility === 'private' ? '仅自己可见。改为公开后，按此开关显示地点。' : '打开后，读者能在公开随记里看到地点。'}</small>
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

      <div className="studio-undo" aria-live="polite">
        {notice && <StudioNotice notice={notice} onClose={() => setNotice(null)} />}
        {lastRemoved && (
          <div className="studio-undo-row">
            <span>已移除第 {lastRemoved.slot + 1} 张照片</span>
            <button type="button" className="lp-btn" disabled={submitting || saving} onClick={undoRemoval}>撤销</button>
          </div>
        )}
      </div>
      {review && (
        <StudioNoteReview key={review} mode={review} studio={studio} photos={photos} submitting={submitting}
          onClose={() => setReview(null)} onEdit={resumeEditing} onRead={() => setReview('read')}
          onConfirm={confirmReview} canSave={canSave && (draft || dirty)}
          onNew={() => navigate(`${noteStudio}/new`, { state: { draftKey: crypto.randomUUID(), readingList: state?.readingList } })} />
      )}
      {leaving && (
        <Dialog open title={pending ? '离开随记编辑器？' : '照片已传完'} onClose={() => setLeaving(false)}
          closeIcon={<StudioEditorMark name="close" />} className="studio-dialog note-leave-dialog">
          <p className="studio-dialog-copy">{pending ? leaveMessage : '可以继续编辑，或返回随记列表。'}</p>
          <div className="studio-dialog-actions">
            <button type="button" className="lp-btn" onClick={() => navigate(listPath)}>
              {pending ? '仍然离开' : '返回列表'}
            </button>
            <button type="button" className="lp-cta" onClick={() => setLeaving(false)}>继续编辑</button>
          </div>
        </Dialog>
      )}
      {showConflict && <StudioConflict studio={studio} label="随记" onClose={() => setShowConflict(false)}
        onResolved={(keepLocal, message) => {
          setRemoved([])
          setNotice({ message })
          if (!keepLocal) uploader.clear()
        }} />}
      <StudioRevisionsDialog
        open={showRevisions}
        post={post}
        dirty={dirty}
        saving={saving || conflict}
        online={online}
        onRestored={(restoredPost, restored) => {
          setRemoved([])
          studio.replacePostFromServer(restoredPost)
          setNotice(restored)
        }}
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
  return <NoteEditor key={editorKey} editorKey={editorKey} draftKey={state?.draftKey} postId={entry === 'new' ? null : postId} />
}
