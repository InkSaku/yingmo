import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../app/auth/use-auth.js'
import { useFocusAfterPending } from '../../app/readingPosition.js'
import { continuationLabel } from '../../data/continuations.js'
import { dateLabel } from '../../data/feedFormat.js'
import { NOTEBOOK_ACCEPT } from '../../data/notebookFile.js'
import { rememberStudioList } from '../../data/studioListReturn.js'
import { useArticlePins } from '../../data/useArticlePins.js'
import { useContinuationDraftStarter } from '../../data/useContinuations.js'
import { useStudioPosts } from '../../data/useStudioPosts.js'
import { StudioImage } from '../../media/StudioImage.jsx'
import { ContinuationLinkDialog } from '../../ui/ContinuationLinkDialog.jsx'
import { Dialog } from '../../ui/ExtraControls.jsx'
import { PaginationButton } from '../../ui/PaginationButton.jsx'
import { State } from '../../ui/Primitives.jsx'
import { StudioEditorMark } from '../../ui/StudioEditorMark.jsx'
import { StudioEmptyState } from '../../ui/StudioEmptyState.jsx'

const groups = {
  draft: { label: '草稿', empty: '没有草稿', desc: '没写完的会放在这里。' },
  published: { label: '已发布', empty: '还没有发布的', desc: '发布后会出现在这里和博客上。' },
  private: { label: '仅自己', empty: '还没有仅自己可见的', desc: '设为「仅自己」的会放在这里。' },
}

function StudioListSkeleton() {
  return (
    <div className="studio-list-skeleton" role="status" aria-label="正在读取列表">
      {[0, 1, 2, 3].map((idx) => (
        <div key={idx} className="studio-skeleton-row" aria-hidden="true">
          <span className="studio-skeleton-bar is-date" />
          <span className="studio-skeleton-bar is-thumb" />
          <div className="studio-skeleton-main">
            <span className="studio-skeleton-bar is-title" />
            <span className="studio-skeleton-bar is-sub" />
          </div>
          <span className="studio-skeleton-bar is-actions" />
        </div>
      ))}
    </div>
  )
}

function openingLine(post) {
  const excerpt = post?.content_excerpt?.split('\n')[0]?.trim()
  return excerpt ? `${excerpt.slice(0, 58)}${excerpt.length > 58 ? '…' : ''}` : ''
}

/** 没写标题时用正文开头认出这一篇，正文也空着才写「无标题」。 */
function entryTitle(post) {
  if (post?.title) return post.title
  return openingLine(post) || (post?.post_type === 'note' ? '无标题随记' : '无标题草稿')
}

/** 公开发布的稿件在博客上的地址；草稿和仅自己的没有。 */
function publicPath(post) {
  if (post?.status !== 'published' || post.visibility !== 'public') return null
  if (post.post_type === 'note') return `/notes/${post.id}`
  return post.slug ? `/posts/${post.slug}` : null
}

const hasManagedImage = (media) => Boolean(media?.manage_thumbnail_path || media?.manage_display_path)

/** 有题图用题图；随记没设题图时，后端带来第一张配图。 */
function pickThumbnail(post) {
  if (hasManagedImage(post?.cover_media)) return post.cover_media
  if (hasManagedImage(post?.thumbnail_media)) return post.thumbnail_media
  return null
}

function StudioArticlePins({ pins, onChange, headingRef }) {
  return (
    <section className="studio-pins" aria-labelledby="studio-pins-title">
      <h2 id="studio-pins-title" ref={headingRef} tabIndex={-1}>
        大屏置顶
        {pins.items && <span className="lp-seg-count">{pins.items.length} / 3</span>}
      </h2>
      {pins.error && (
        <div className="studio-list-state">
          <State kind="error">置顶名单没加载出来。</State>
          <button type="button" className="lp-btn" onClick={pins.reload}>重试</button>
        </div>
      )}
      {pins.items?.length > 0 && (
        <ol>
          {pins.items.map((post) => {
            const title = entryTitle(post)
            return (
              <li key={post.id}>
                <div className="studio-pin-row">
                  <Link to={`/studio/${post.id}`} title={title}>{title}</Link>
                  <button
                    type="button"
                    className="lp-row-act studio-pin-action"
                    aria-label={`取消置顶「${title}」`}
                    aria-disabled={pins.pendingId !== null}
                    onClick={(event) => void onChange(post.id, false, event.currentTarget)}
                  >
                    取消置顶
                  </button>
                </div>
              </li>
            )
          })}
        </ol>
      )}
      {pins.items?.length === 0 && <p>在文章旁点「置顶」，空位由最新文章补齐。</p>}
      {!pins.items && !pins.error && <p role="status">正在读取置顶名单…</p>}
      {pins.changeError && <State kind="error">{pins.changeError}</State>}
    </section>
  )
}

function StudioPageInner({ notes }) {
  const { user } = useAuth()
  const [params, setParams] = useSearchParams()
  const location = useLocation()
  const navigate = useNavigate()
  const selected = params.get('group')
  const urlQuery = (params.get('q') ?? '').trim().slice(0, 100)
  const group = Object.hasOwn(groups, selected) ? selected : 'draft'
  const titleRef = useRef(null)
  const notebookInput = useRef(null)
  const areaRef = useRef(null)
  const searchInputRef = useRef(null)
  const base = notes ? '/studio/notes' : '/studio'
  const label = notes ? '随记' : '文章'

  const [query, setQuery] = useState(urlQuery)
  const [debouncedQuery, setDebouncedQuery] = useState(urlQuery)

  // 搜索词写在网址里：刷新、从稿件返回时都还在。网址被前进后退换掉时，输入框跟着网址走。
  const [syncedQuery, setSyncedQuery] = useState(urlQuery)
  if (urlQuery !== syncedQuery) {
    setSyncedQuery(urlQuery)
    if (urlQuery !== debouncedQuery) {
      setQuery(urlQuery)
      setDebouncedQuery(urlQuery)
    }
  }

  useEffect(() => {
    const trimmed = query.trim()
    const timer = window.setTimeout(() => setDebouncedQuery(trimmed), trimmed ? 220 : 0)
    return () => window.clearTimeout(timer)
  }, [query])

  useEffect(() => {
    if (debouncedQuery === urlQuery) return
    setParams((current) => {
      const next = new URLSearchParams(current)
      if (debouncedQuery) next.set('q', debouncedQuery)
      else next.delete('q')
      return next
    }, { replace: true })
  }, [debouncedQuery, urlQuery, setParams])

  useEffect(() => {
    rememberStudioList(base, location.search)
  }, [base, location.search])

  const groupLink = (key) => `${base}?group=${key}${debouncedQuery ? `&q=${encodeURIComponent(debouncedQuery)}` : ''}`

  const page = useStudioPosts(user.id, group, notes ? 'note' : 'article', debouncedQuery)
  const { items, loading, error } = page
  const initialError = Boolean(error) && items.length === 0
  const rememberRetryFocus = useFocusAfterPending(loading || initialError, titleRef)
  const starter = useContinuationDraftStarter()
  const [target, setTarget] = useState(null)
  const [linkTarget, setLinkTarget] = useState(null)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState('')
  const [notice, setNotice] = useState('')
  const pinsHeadingRef = useRef(null)
  const showPins = !notes && group === 'published'
  const pins = useArticlePins(showPins)

  async function changePin(id, pinned, trigger) {
    setNotice('')
    if (!await pins.change(id, pinned)) return
    setNotice(pinned ? '文章已置顶。' : '已取消置顶。')
    requestAnimationFrame(() => {
      if (!trigger.isConnected && document.activeElement === document.body) {
        pinsHeadingRef.current?.focus({ preventScroll: true })
      }
    })
  }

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
      if (showPins) pins.reload()
      setTarget(null)
      setNotice(`${label}已删除。`)
      requestAnimationFrame(() => titleRef.current?.focus({ preventScroll: true }))
    } catch (failure) {
      setDeleteError(failure.message || '暂时无法删除，请重试。')
    } finally {
      setDeleting(false)
    }
  }

  // 网址没指定分组、又一篇草稿都没有时，默认看已发布，免得一进后台先撞上空列表。
  const noDraftsByDefault = !selected && group === 'draft' && !debouncedQuery
    && !loading && !error && items.length === 0
  useEffect(() => {
    if (noDraftsByDefault) void navigate(`${base}?group=published`, { replace: true })
  }, [noDraftsByDefault, base, navigate])

  // 三个分组的篇数随每次读取一起回来；换组时先留着上一次的，免得数字闪一下。
  const [groupTotals, setGroupTotals] = useState(null)
  const freshTotals = page.meta?.groupTotals
  if (freshTotals && freshTotals !== groupTotals) setGroupTotals(freshTotals)
  const isSearching = Boolean(debouncedQuery)
  const isEmpty = !loading && !error && items.length === 0 && !noDraftsByDefault

  return (
    <main className="ps-container studio-page" id="main" tabIndex={-1}>
      <header className="studio-masthead">
        <div className="studio-masthead-copy">
          <h1 ref={titleRef} tabIndex={-1} className="studio-masthead-title">
            <span>{notes ? '随记管理' : '文章管理'}</span>
            <span className="editorial-italic-accent" lang="en">{notes ? 'Field Notes' : 'Studio'}</span>
          </h1>
          <p className="studio-masthead-sub">
            {notes
              ? '随记都在这里。发布后会出现在博客的随记里。'
              : '文章按状态分开放，也可以直接导入 .ipynb。'}
          </p>
        </div>

        {notes ? (
          <div className="studio-list-actions">
            <Link className="lp-cta" to="/studio/notes/new">
              <span>写随记</span>
              <StudioEditorMark name="upRight" size={14} />
            </Link>
          </div>
        ) : (
          <div className="studio-list-actions">
            <button type="button" className="lp-btn studio-list-import" onClick={() => notebookInput.current?.click()}>
              <StudioEditorMark name="notebook" size={15} />
              <span>导入 .ipynb</span>
            </button>
            <Link className="lp-cta" to="/studio/new">
              <span>写新文章</span>
              <StudioEditorMark name="upRight" size={14} />
            </Link>
            <input ref={notebookInput} type="file" hidden accept={NOTEBOOK_ACCEPT} onChange={(event) => {
              const chosen = event.currentTarget.files?.[0]
              event.currentTarget.value = ''
              if (chosen) void navigate('/studio/new', { state: { pendingNotebook: chosen } })
            }} />
          </div>
        )}
      </header>

      <div className="ps-rule-head studio-list-tools">
        <nav className="lp-seg studio-group" aria-label={`按${label}状态筛选`}>
          {Object.entries(groups).map(([key, { label: groupLabel }]) => {
            const active = group === key
            return (
              <Link
                key={key}
                className="lp-seg-btn"
                to={groupLink(key)}
                aria-current={active ? 'page' : undefined}
              >
                <span>{groupLabel}</span>
                {typeof groupTotals?.[key] === 'number' && <span className="lp-seg-count">{groupTotals[key]}</span>}
              </Link>
            )
          })}
        </nav>

        <div className="lp-search-wrap studio-list-search">
          <StudioEditorMark name="search" size={14} />
          <input
            ref={searchInputRef}
            type="search"
            maxLength={100}
            aria-label={`搜索${label}`}
            placeholder={notes ? '筛选随记正文…' : '筛选文章标题或正文…'}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          {query && (
            <button
              type="button"
              className="lp-search-clear"
              aria-label="清空搜索"
              onClick={() => {
                setQuery('')
                setDebouncedQuery('')
                searchInputRef.current?.focus()
              }}
            >
              <StudioEditorMark name="close" size={13} />
            </button>
          )}
        </div>
      </div>

      {showPins && <StudioArticlePins pins={pins} onChange={changePin} headingRef={pinsHeadingRef} />}

      <section ref={areaRef} aria-label={groups[group].label} aria-busy={loading}>
        <p className="ps-sr-only" role="status">{notice}</p>
        {starter.error && <div className="studio-list-state"><State kind="error">{starter.error}</State></div>}
        {(loading || noDraftsByDefault) && !error && !items.length && <StudioListSkeleton />}
        {initialError && (
          <div className="studio-list-state">
            <StudioEmptyState
              tone="error"
              title={`${label}列表没加载出来`}
              description="网络好像断了，稍后再试。"
              hint={error.message}
              actions={(
                <button
                  type="button"
                  className="lp-btn"
                  aria-disabled={loading}
                  onClick={(event) => {
                    if (loading) return
                    rememberRetryFocus(event)
                    void page.refresh()
                  }}
                >
                  {loading ? '正在重试…' : '再试一次'}
                </button>
              )}
            />
          </div>
        )}
        {isEmpty && (
          <div className="studio-list-state">
            <StudioEmptyState
              title={isSearching
                ? `未找到包含「${debouncedQuery}」的${label}`
                : (group === 'draft' ? groups.draft.empty : `${groups[group].empty}${label}`)}
              description={isSearching
                ? '换个关键词试试。'
                : groups[group].desc}
              actions={isSearching ? (
                <button
                  type="button"
                  className="lp-btn"
                  onClick={() => {
                    setQuery('')
                    setDebouncedQuery('')
                    searchInputRef.current?.focus()
                  }}
                >
                  清空搜索
                </button>
              ) : (group !== 'published' ? (
                <Link className="lp-btn" to={`${base}?group=published`}>
                  <StudioEditorMark name="article" size={14} />
                  <span>看看已发布的{label}</span>
                </Link>
              ) : (
                <Link className="lp-btn" to={`${base}?group=draft`}>
                  <StudioEditorMark name="archive" size={14} />
                  <span>去草稿箱看看</span>
                </Link>
              ))}
            />
          </div>
        )}
        {items.length > 0 && (
          <ul className="studio-entries">
            {items.map((post) => {
              const title = entryTitle(post)
              const thumb = pickThumbnail(post)
              const livePath = publicPath(post)
              const pinned = pins.items?.some((item) => item.id === post.id) ?? false
              const metaParts = []
              if (post.category?.name) metaParts.push(post.category.name)
              if (post.slug) metaParts.push(`/${post.slug}`)
              return (
                <li key={post.id} className="studio-entry">
                  <time dateTime={post.updated_at}>{dateLabel(post.updated_at)}</time>
                  <Link className="studio-entry-thumb-link" to={`${base}/${post.id}`} tabIndex={-1} aria-hidden="true">
                    {thumb ? (
                      <span className="lp-print-frame studio-entry-thumb" data-illustration={thumb.is_illustration || undefined}>
                        <StudioImage media={thumb} thumbnail={Boolean(thumb.manage_thumbnail_path)} alt="" />
                      </span>
                    ) : (
                      <span className="studio-entry-thumb-empty">{notes ? '短注' : '纯字'}</span>
                    )}
                  </Link>
                  <div className="studio-entry-main">
                    <Link className="studio-entry-title" to={`${base}/${post.id}`}>
                      <span>{title}</span>
                      {!notes && !post.title && openingLine(post) && <span className="lp-stamp is-dashed">无标题</span>}
                      {post.status === 'archived' && <span className="lp-stamp is-dashed">已归档</span>}
                      {post.in_continuation_chain && <span className="lp-stamp">串联</span>}
                      {page.unsavedIds.has(post.id) && (
                        <span className="lp-stamp is-solid" title="这台电脑上还有没保存到线上的修改，打开后可以保存。">未保存</span>
                      )}
                    </Link>
                    {metaParts.length > 0 && (
                      <p className="studio-entry-meta">{metaParts.join(' · ')}</p>
                    )}
                    {post.continues?.state === 'available' && (
                      <p className="studio-entry-source">↳ 接着《{continuationLabel(post.continues)}》写</p>
                    )}
                    {post.continues?.state === 'unavailable' && (
                      <p className="studio-entry-source is-unavailable">接着写的文章已不在</p>
                    )}
                  </div>
                  <div className="studio-entry-actions">
                    {livePath && (
                      <Link
                        className="lp-row-act"
                        to={livePath}
                        target="_blank"
                        rel="noopener"
                        aria-label={`在新窗口查看「${title}」的公开页`}
                      >
                        <span className="lp-row-plate" aria-hidden="true">
                          <StudioEditorMark name="upRight" size={14} />
                        </span>
                        <span>查看</span>
                      </Link>
                    )}
                    {showPins && post.moderation_status === 'active' && (
                      <button
                        type="button"
                        className="lp-row-act studio-pin-action"
                        aria-label={pinned ? `取消置顶「${title}」` : `置顶「${title}」到文章大屏`}
                        aria-disabled={pins.items === null || pins.pendingId !== null}
                        onClick={(event) => void changePin(post.id, !pinned, event.currentTarget)}
                      >
                        <span className="lp-row-plate" aria-hidden="true">
                          <StudioEditorMark name={pinned ? 'check' : 'viewfinder'} size={14} />
                        </span>
                        <span>{pinned ? '取消置顶' : '置顶'}</span>
                      </button>
                    )}
                    {!notes && group !== 'draft' && (
                      <button
                        type="button"
                        className="lp-row-act"
                        disabled={starter.startingId === post.id}
                        onClick={() => void beginContinuation(post)}
                        aria-label={`为「${title}」写续篇`}
                        title="新建一篇草稿，接着这篇写"
                      >
                        <span className="lp-row-plate" aria-hidden="true">
                          <StudioEditorMark name="continue" size={14} />
                        </span>
                        <span>{starter.startingId === post.id ? '正在新建…' : '写续篇'}</span>
                      </button>
                    )}
                    {!notes && (
                      <button
                        type="button"
                        className="lp-row-act"
                        onClick={() => openLinkDialog(post)}
                        aria-label={`给「${title}」串前后篇`}
                        title="把已有的文章串成前后篇"
                      >
                        <span className="lp-row-plate" aria-hidden="true">
                          <StudioEditorMark name="link" size={14} />
                        </span>
                        <span>串前后篇</span>
                      </button>
                    )}
                    <button
                      type="button"
                      className="lp-row-act is-danger"
                      onClick={() => beginDelete(post)}
                      aria-label={`删除「${title}」`}
                    >
                      <span className="lp-row-plate" aria-hidden="true">
                        <StudioEditorMark name="trash" size={14} />
                      </span>
                      <span>删除</span>
                    </button>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
        {items.length > 0 && (
          <PaginationButton
            page={page}
            count={items.length}
            areaRef={areaRef}
            entrySelector=".studio-entry-title"
            titleRef={titleRef}
            className="studio-more"
            errorClassName="studio-list-state"
          />
        )}
        {!notes && (
          <ContinuationLinkDialog
            open={Boolean(linkTarget)}
            post={linkTarget}
            onUpdated={handleContinuationUpdated}
            onClose={() => setLinkTarget(null)}
          />
        )}
        <Dialog
          open={Boolean(target)}
          dismissible={!deleting}
          onClose={() => setTarget(null)}
          title={`删除${label}`}
          icon={<span className="studio-dialog-plate is-danger"><StudioEditorMark name="trash" size={15} /></span>}
          closeIcon={<StudioEditorMark name="close" size={15} />}
          className="studio-dialog"
        >
          <p className="studio-dialog-copy">
            确定删除「{entryTitle(target)}」？{target?.status === 'published' && target.visibility === 'public' && '公开网址和配图将同时失效。'}
          </p>
          {deleteError && <State kind="error">{deleteError}</State>}
          <div className="studio-dialog-actions">
            <button className="lp-btn" type="button" disabled={deleting} onClick={() => setTarget(null)}>取消</button>
            <button className="lp-cta is-danger" type="button" disabled={deleting} onClick={confirmDelete}>
              <span>{deleting ? '正在删除…' : '确认删除'}</span>
            </button>
          </div>
        </Dialog>
      </section>
    </main>
  )
}

export default function StudioPage({ notes = false }) {
  return <StudioPageInner key={notes ? 'notes' : 'articles'} notes={notes} />
}
