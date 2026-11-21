import { useCallback, useMemo, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../../app/auth/use-auth.js'
import { useStudioArticle } from '../../data/useStudioArticle.js'
import { useStudioUpload } from '../../data/useStudioUpload.js'
import { Dialog } from '../../ui/ExtraControls.jsx'
import { State } from '../../ui/Primitives.jsx'
import { StudioPreview } from '../../ui/StudioPreview.jsx'
import { StudioPublishSettings, validateArticle } from '../../ui/StudioPublishSettings.jsx'
import { StudioSource } from '../../ui/StudioSource.jsx'

function StudioConflict({ onClose, studio }) {
  async function choose(keepLocal) {
    if (await studio.resolveConflict(keepLocal)) onClose()
  }
  return (
    <Dialog open onClose={() => { if (!studio.saving) onClose() }} title="文章有新版本" className="studio-dialog">
      <p className="studio-dialog-copy">这篇文章已在另一处更新。使用服务器版本会清除这份本机修改。保留本机版本会以眼前的内容继续编辑。</p>
      {studio.saveError && <State kind="error">{studio.saveError.message}</State>}
      <div className="studio-dialog-actions">
        <button type="button" className="ps-chip" disabled={studio.saving} onClick={() => choose(false)}>使用服务器版本</button>
        <button type="button" className="ps-pill" disabled={studio.saving} onClick={() => choose(true)}>保留本机版本</button>
      </div>
    </Dialog>
  )
}

function saveLabel(studio) {
  if (studio.conflict) return '本机版本待处理'
  if (studio.saving) return '正在保存…'
  if (studio.dirty) {
    if (!studio.localAvailable) return '当前改动尚未保存'
    if (!studio.online) return '离线 · 已存到本机'
    if (studio.saveError) return '已存到本机'
    if (studio.recovered) return '已恢复本机版本'
    return '有待保存的修改'
  }
  if (!studio.post) return '新草稿'
  if (studio.post.status === 'draft') return '草稿已保存'
  if (studio.post.status === 'archived') return '已归档'
  return studio.post.visibility === 'private' ? '已保存 · 仅自己' : '已发布'
}

function EditorStatus({ message, retry }) {
  return (
    <main className="ps-container studio-workspace studio-notice" id="main" tabIndex={-1}>
      <h1 className="ps-h2">{message ? '文章暂时打不开' : '正在打开文章…'}</h1>
      {message && <State kind="error">{message}</State>}
      {retry && <button type="button" className="ps-chip" onClick={retry}>重试</button>}
      <Link className="ps-nav-link" to="/studio">← 回到文章</Link>
    </main>
  )
}

function StudioEditorSession({ postId, editorKey }) {
  const { user } = useAuth()
  const navigate = useNavigate()
  const assignPost = useCallback((id) => {
    void navigate(`/studio/${id}`, { replace: true, state: { studioEditorKey: editorKey } })
  }, [navigate, editorKey])
  const studio = useStudioArticle(user.id, postId, assignPost)
  const uploader = useStudioUpload()
  const { post, form, edit, uploads, loading, loadError, retryLoad, saving, dirty, online, conflict } = studio
  const [view, setView] = useState('source')
  const [dialog, setDialog] = useState(null)
  const [validation, setValidation] = useState('')
  const draft = !post || post.status === 'draft'
  const media = useMemo(() => {
    const result = new Map([...(post?.bound_media ?? []), ...uploads].map((photo) => [photo.id, photo]))
    if (post?.cover_media) result.set(post.cover_media.id, post.cover_media)
    return [...result.values()]
  }, [post, uploads])
  const cover = media.find((photo) => photo.id === form.cover_media_id) || null
  const uploadBusy = Boolean(uploader.progress)

  async function saveEdits() {
    const reason = draft ? '' : validateArticle(form, form.slug)
    if (reason) {
      setValidation(reason)
      return
    }
    setValidation('')
    await studio.save('manual')
  }

  if (loading || loadError) return <EditorStatus message={loadError} retry={loadError && retryLoad} />

  return (
    <main className="ps-container studio-workspace" id="main" tabIndex={-1}>
      <div className="studio-workspace-head settle">
        <h1>{postId || post ? '编辑文章' : '写新文章'}</h1>
        <div className="studio-save-panel">
          <p className="ps-muted" role="status">{saveLabel(studio)}</p>
          <div className="studio-workspace-actions">
            {post?.status === 'published' && post.visibility === 'public' && (
              <Link to={`/posts/${post.slug}`} className="ps-chip" target="_blank" rel="noopener">查看文章 <span aria-hidden="true">↗</span></Link>
            )}
            <button type="button" className={draft ? 'ps-chip' : 'ps-pill'} onClick={saveEdits}
              disabled={!dirty || !online || saving || conflict || uploadBusy}>{draft ? '保存草稿' : '保存修改'}</button>
            <button type="button" className={draft ? 'ps-pill' : 'ps-chip'} onClick={() => {
              setValidation('')
              uploader.clearError()
              setDialog('publish')
            }} disabled={uploadBusy}>
              发布设置 <span aria-hidden="true">→</span>
            </button>
          </div>
        </div>
      </div>
      {conflict && (
        <div className="studio-conflict-bar">
          <p role="status">文章已在另一处修改，本机内容仍在。</p>
          <button type="button" className="ps-chip" onClick={() => setDialog('conflict')}>处理冲突</button>
        </div>
      )}
      {(!studio.localAvailable && dirty) && <State kind="error">本机存储暂不可用。离开前请先保存或复制正文。</State>}
      {!dialog && (validation || studio.saveError) && <State kind="error">{validation || studio.saveError.message}</State>}
      {uploader.progress?.target === 'body' && (
        <p className="studio-upload-progress ps-muted" role="status">
          正在上传图片 {uploader.progress.current} / {uploader.progress.total}
        </p>
      )}
      {!dialog && uploader.error && <State kind="error">{uploader.error}</State>}
      <label className="studio-title-field">
        <span className="ps-sr-only">文章标题</span>
        <input maxLength={240} value={form.title} placeholder="文章标题" onChange={(event) => {
          setValidation('')
          edit({ title: event.target.value })
        }} />
      </label>
      <div className="ps-tabs studio-view-switch" role="group" aria-label="编辑器视图">
        <button className="ps-tab" type="button" aria-pressed={view === 'source'} onClick={() => setView('source')}>正文</button>
        <button className="ps-tab" type="button" aria-pressed={view === 'preview'} onClick={() => setView('preview')}>预览</button>
      </div>
      <div className="studio-panes" data-view={view}>
        <StudioSource form={form} edit={edit} uploader={uploader} />
        <StudioPreview form={form} post={post} media={media} cover={cover} online={online} />
      </div>
      {dialog === 'publish' && <StudioPublishSettings onClose={() => setDialog(null)} studio={studio} media={media} cover={cover} uploader={uploader} />}
      {dialog === 'conflict' && <StudioConflict onClose={() => setDialog(null)} studio={studio} />}
    </main>
  )
}

export default function StudioEditorPage() {
  const { entry } = useParams()
  const { key, state } = useLocation()
  const postId = Number(entry)
  const editorKey = state?.studioEditorKey || key
  if (entry !== 'new' && (!/^\d+$/.test(entry) || !Number.isSafeInteger(postId) || postId < 1)) {
    return <EditorStatus message="找不到这篇文章。" />
  }
  return <StudioEditorSession key={editorKey} editorKey={editorKey} postId={entry === 'new' ? null : postId} />
}
