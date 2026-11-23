import { useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../app/auth/use-auth.js'
import { continuationLabel } from '../../data/continuations.js'
import { dateLabel } from '../../data/feedFormat.js'
import { NOTEBOOK_ACCEPT } from '../../data/notebookFile.js'
import { useContinuationDraftStarter } from '../../data/useContinuations.js'
import { useStudioPosts } from '../../data/useStudioPosts.js'
import { ContinuationLinkDialog } from '../../ui/ContinuationLinkDialog.jsx'
import { Dialog } from '../../ui/ExtraControls.jsx'
import { PaginationButton } from '../../ui/PaginationButton.jsx'
import { InkDropSticker, State } from '../../ui/Primitives.jsx'

const groups = {
  draft: { label: '草稿', empty: '还没有草稿。' },
  published: { label: '已发布', empty: '还没有公开发布的' },
  private: { label: '仅自己', empty: '还没有仅自己可见的' },
}

function entryTitle(post) {
  if (post?.title) return post.title
  if (post?.post_type === 'note') {
    const excerpt = post.content_excerpt?.split('\n')[0]?.trim()
    return excerpt ? `${excerpt.slice(0, 58)}${excerpt.length > 58 ? '…' : ''}` : '无标题随记'
  }
  return '无标题草稿'
}

function StudioPostList({ group, titleRef, notes, base, label }) {
  const { user } = useAuth()
  const navigate = useNavigate()
  const page = useStudioPosts(user.id, group, notes ? 'note' : 'article')
  const { items, loading, error } = page
  const starter = useContinuationDraftStarter()
  const areaRef = useRef(null)
  const [target, setTarget] = useState(null)
  const [linkTarget, setLinkTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState('')
  const [notice, setNotice] = useState('')

  function beginDelete(post) {
    setTarget(post)
    setNotice('')
    setDeleteError('')
    starter.clearError()
  }

  function openLinkDialog(post) {
    setNotice('')
    starter.clearError()
    setLinkTarget(post)
  }

  async function beginContinuation(post) {
    setNotice('')
    const draft = await starter.start(post.id)
    if (draft) void navigate(`/studio/${draft.id}`)
  }

  async function handleContinuationUpdated(updated, message) {
    setLinkTarget(updated)
    if (message) setNotice(message)
    await page.refresh()
  }

  async function confirmDelete() {
    if (deleting || !target) return
    setDeleting(true)
    setDeleteError('')
    try {
      await page.remove(target.id)
      setTarget(null)
      setNotice(`${label}已删除。`)
      requestAnimationFrame(() => titleRef.current?.focus({ preventScroll: true }))
    } catch (failure) {
      setDeleteError(failure.message || '暂时无法删除，请重试。')
    } finally {
      setDeleting(false)
    }
  }

  return (
    <section ref={areaRef} aria-label={groups[group].label} aria-busy={loading}>
      <p className="ps-sr-only" role="status">{notice}</p>
      {starter.error && <div className="studio-list-state"><State kind="error">{starter.error}</State></div>}
      {loading && !items.length && <p className="studio-list-state ps-muted" role="status">正在读取{label}…</p>}
      {error && <div className="studio-list-state"><State kind="error">{error.message}</State></div>}
      {!loading && !error && !items.length && (
        <div className="studio-list-state"><State>{group === 'draft' ? groups.draft.empty : `${groups[group].empty}${label}。`}</State></div>
      )}
      {items.length > 0 && (
        <ul className="studio-entries">
          {items.map((post) => {
            const title = entryTitle(post)
            return (
              <li key={post.id} className="studio-entry">
                <time dateTime={post.updated_at}>{dateLabel(post.updated_at)}</time>
                <div className="studio-entry-main">
                  <Link className="studio-entry-title" to={`${base}/${post.id}`}>
                    <span>{title}</span>
                    {post.status === 'archived' && <small>已归档</small>}
                    {post.in_continuation_chain && <small className="studio-entry-badge">串联</small>}
                  </Link>
                  {post.continues?.state === 'available' && (
                    <p className="studio-entry-source">↳ 接着《{continuationLabel(post.continues)}》写</p>
                  )}
                  {post.continues?.state === 'unavailable' && (
                    <p className="studio-entry-source is-unavailable">接着写的文章已不在</p>
                  )}
                </div>
                <div className="studio-entry-actions">
                  {!notes && group !== 'draft' && (
                    <button
                      type="button"
                      className="ps-chip"
                      disabled={starter.startingId === post.id}
                      onClick={() => void beginContinuation(post)}
                      aria-label={`接着「${title}」写`}
                    >
                      {starter.startingId === post.id ? '正在新建…' : '接着写'}
                    </button>
                  )}
                  {!notes && <button type="button" className="ps-chip" onClick={() => openLinkDialog(post)}
                    aria-label={`设置「${title}」的系列接续`}>接续</button>}
                  <button type="button" className="ps-chip" onClick={() => beginDelete(post)}
                    aria-label={`删除「${title}」`}>删除</button>
                </div>
              </li>
            )
          })}
        </ul>
      )}
      <PaginationButton page={page} count={items.length} areaRef={areaRef}
        entrySelector=".studio-entry-title" titleRef={titleRef} className="studio-more" />
      {!notes && <ContinuationLinkDialog
        open={Boolean(linkTarget)}
        post={linkTarget}
        onUpdated={handleContinuationUpdated}
        onClose={() => setLinkTarget(null)}
      />}
      <Dialog open={Boolean(target)} dismissible={!deleting} onClose={() => setTarget(null)} title={`删除${label}`} className="studio-dialog">
        <p className="studio-dialog-copy">确定删除「{entryTitle(target)}」？{target?.status === 'published' && target.visibility === 'public' && '公开网址和配图将同时失效。'}</p>
        {deleteError && <State kind="error">{deleteError}</State>}
        <div className="studio-dialog-actions">
          <button className="ps-chip" type="button" disabled={deleting} onClick={() => setTarget(null)}>取消</button>
          <button className="ps-pill studio-danger-pill" type="button" disabled={deleting} onClick={confirmDelete}>{deleting ? '正在删除…' : '确认删除'}</button>
        </div>
      </Dialog>
    </section>
  )
}

export default function StudioPage({ notes = false }) {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const selected = params.get('group')
  const group = Object.hasOwn(groups, selected) ? selected : 'draft'
  const titleRef = useRef(null)
  const notebookInput = useRef(null)
  const base = notes ? '/studio/notes' : '/studio'
  const label = notes ? '随记' : '文章'

  return (
    <main className="ps-container studio-page" id="main" tabIndex={-1}>
      <header className="studio-list-heading settle">
        <h1 ref={titleRef} tabIndex={-1}>{notes ? '随记' : '写作后台'}</h1>
        <InkDropSticker />
      </header>
      <div className="ps-rule-head studio-list-tools">
        <nav className="ps-tabs studio-group" aria-label={`按${label}状态筛选`}>
          {Object.entries(groups).map(([key, { label }]) => (
            <Link key={key} className="ps-tab" to={key === 'draft' ? base : `${base}?group=${key}`}
              aria-current={group === key ? 'page' : undefined}>{label}</Link>
          ))}
        </nav>
        {notes ? <Link className="ps-pill" to="/studio/notes/new">写随记 <span aria-hidden="true">→</span></Link> : (
          <div className="studio-list-actions">
            <button type="button" className="ps-chip studio-list-import" onClick={() => notebookInput.current.click()}>
              <span aria-hidden="true">↑</span> 导入 .ipynb
            </button>
            <Link className="ps-pill" to="/studio/new">写新文章 <span aria-hidden="true">→</span></Link>
            <input ref={notebookInput} type="file" hidden accept={NOTEBOOK_ACCEPT} onChange={(event) => {
              const chosen = event.currentTarget.files?.[0]
              event.currentTarget.value = ''
              if (chosen) void navigate('/studio/new', { state: { pendingNotebook: chosen } })
            }} />
          </div>
        )}
      </div>
      <StudioPostList key={`${base}:${group}`} group={group} titleRef={titleRef} notes={notes} base={base} label={label} />
    </main>
  )
}
