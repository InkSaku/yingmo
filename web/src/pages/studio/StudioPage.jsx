import { useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../app/auth/use-auth.js'
import { dateLabel } from '../../data/feedFormat.js'
import { useStudioPosts } from '../../data/useStudioPosts.js'
import { Dialog } from '../../ui/ExtraControls.jsx'
import { PaginationButton } from '../../ui/PaginationButton.jsx'
import { InkDropSticker, State } from '../../ui/Primitives.jsx'

const groups = {
  draft: { label: '草稿', empty: '还没有草稿。' },
  published: { label: '已发布', empty: '还没有公开发布的文章。' },
  private: { label: '仅自己', empty: '还没有仅自己可见的文章。' },
}

function StudioArticleList({ group, titleRef }) {
  const { user } = useAuth()
  const page = useStudioPosts(user.id, group)
  const { items, loading, error } = page
  const areaRef = useRef(null)
  const [target, setTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState('')
  const [notice, setNotice] = useState('')

  function beginDelete(post) {
    setTarget(post)
    setNotice('')
    setDeleteError('')
  }

  async function confirmDelete() {
    if (deleting || !target) return
    setDeleting(true)
    setDeleteError('')
    try {
      await page.remove(target.id)
      setTarget(null)
      setNotice('文章已删除。')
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
      {loading && !items.length && <p className="studio-list-state ps-muted" role="status">正在读取文章…</p>}
      {error && <div className="studio-list-state"><State kind="error">{error.message}</State></div>}
      {!loading && !error && !items.length && <div className="studio-list-state"><State>{groups[group].empty}</State></div>}
      {items.length > 0 && (
        <ul className="studio-entries">
          {items.map((post) => {
            const title = post.title || '无标题草稿'
            return (
              <li key={post.id} className="studio-entry">
                <time dateTime={post.updated_at}>{dateLabel(post.updated_at)}</time>
                <Link className="studio-entry-title" to={`/studio/${post.id}`}>
                  {title}{post.status === 'archived' && <small>已归档</small>}
                </Link>
                <button type="button" className="ps-chip" onClick={() => beginDelete(post)} aria-label={`删除「${title}」`}>删除</button>
              </li>
            )
          })}
        </ul>
      )}
      <PaginationButton page={page} count={items.length} areaRef={areaRef}
        entrySelector=".studio-entry-title" titleRef={titleRef} className="studio-more" />
      <Dialog open={Boolean(target)} onClose={() => { if (!deleting) setTarget(null) }} title="删除文章" className="studio-dialog">
        <p className="studio-dialog-copy">确定删除「{target?.title || '无标题草稿'}」？{target?.status === 'published' && target.visibility === 'public' && '公开网址和配图将同时失效。'}</p>
        {deleteError && <State kind="error">{deleteError}</State>}
        <div className="studio-dialog-actions">
          <button className="ps-chip" type="button" disabled={deleting} onClick={() => setTarget(null)}>取消</button>
          <button className="ps-pill" type="button" disabled={deleting} onClick={confirmDelete}>{deleting ? '正在删除…' : '确认删除'}</button>
        </div>
      </Dialog>
    </section>
  )
}

export default function StudioPage() {
  const [params] = useSearchParams()
  const selected = params.get('group')
  const group = Object.hasOwn(groups, selected) ? selected : 'draft'
  const titleRef = useRef(null)

  return (
    <main className="ps-container studio-page" id="main" tabIndex={-1}>
      <header className="studio-list-heading settle">
        <h1 ref={titleRef} tabIndex={-1}>写作后台</h1>
        <InkDropSticker />
      </header>
      <div className="ps-rule-head studio-list-tools">
        <nav className="ps-tabs studio-group" aria-label="按文章状态筛选">
          {Object.entries(groups).map(([key, { label }]) => (
            <Link key={key} className="ps-tab" to={key === 'draft' ? '/studio' : `/studio?group=${key}`}
              aria-current={group === key ? 'page' : undefined}>{label}</Link>
          ))}
        </nav>
      </div>
      <StudioArticleList key={group} group={group} titleRef={titleRef} />
    </main>
  )
}
