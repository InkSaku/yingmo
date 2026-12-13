import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../app/auth/use-auth.js'
import { readingListLinkState, restoreReadingPosition, saveReadingPosition, useFocusAfterPending } from '../../app/readingPosition.js'
import { continuationLabel } from '../../data/continuations.js'
import { clockTime, dotDateLabel } from '../../data/feedFormat.js'
import { NOTEBOOK_ACCEPT } from '../../data/notebookFile.js'
import { rememberStudioList } from '../../data/studioListReturn.js'
import { useArticlePins } from '../../data/useArticlePins.js'
import { useContinuationDraftStarter } from '../../data/useContinuations.js'
import { useDeletionScope, useStudioPosts } from '../../data/useStudioPosts.js'
import { StudioImage } from '../../media/StudioImage.jsx'
import { ContinuationLinkDialog } from '../../ui/ContinuationLinkDialog.jsx'
import { Dialog } from '../../ui/ExtraControls.jsx'
import { PaginationButton } from '../../ui/PaginationButton.jsx'
import { State } from '../../ui/Primitives.jsx'
import { StudioEditorMark } from '../../ui/StudioEditorMark.jsx'
import { StudioEntryMore } from '../../ui/StudioEntryMore.jsx'
import { StudioEmptyState } from '../../ui/StudioEmptyState.jsx'

const groups = {
  draft: { label: '草稿', empty: '没有草稿', desc: '没写完的会放在这里。' },
  published: { label: '已发布', empty: '还没有发布的', desc: '发布后会出现在这里和博客上。' },
  private: { label: '仅自己', empty: '还没有仅自己可见的', desc: '设为「仅自己」的会放在这里。' },
}

function localLabel(post) {
  if (post.received) return '待确认保存'
  if (post.needsReview) return '需核对版本'
  return post.id ? '本机有修改' : '仅存本机'
}

function StudioListSkeleton() {
  return (
    <div className="studio-list-skeleton" role="status" aria-label="正在读取列表">
      {[0, 1, 2, 3].map((idx) => (
        <div key={idx} className="studio-skeleton-row" aria-hidden="true">
          <span className="studio-skeleton-bar is-number" />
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
  if (!excerpt) return ''
  const chars = Array.from(excerpt)
  return chars.length > 58 ? chars.slice(0, 58).join('') + '…' : excerpt
}

/** 没写标题时用正文开头认出这一篇，正文也空着才写「无标题」。 */
function entryTitle(post) {
  if (post?.title) return post.title
  const opening = openingLine(post)
  if (opening) return opening
  if (post?.post_type !== 'note') return '无标题草稿'
  return post.visual_count ? '照片随记' : '无标题随记'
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

function StudioArticlePins({ pins, onChange, headingRef, toggleRef }) {
  const [expanded, setExpanded] = useState(false)
  return (
    <section className="studio-pins" aria-label="大屏置顶">
      <h2 id="studio-pins-title" ref={headingRef} tabIndex={-1}>
        大屏置顶
        {pins.items && <span className="lp-seg-count">{pins.items.length} / 3</span>}
      </h2>
      <button type="button" ref={toggleRef} className="studio-pins-toggle" aria-expanded={expanded}
        aria-controls="studio-pin-list" onClick={() => setExpanded(!expanded)}>
        置顶 {pins.error ? '！' : pins.items?.length}
        <StudioEditorMark name="chevron" size={13} />
      </button>
      <div id="studio-pin-list">
        {pins.error && (
          <div className="studio-list-state">
            <State kind="error">置顶名单没加载出来。</State>
            <button type="button" className="lp-btn" onClick={pins.reload}>重试</button>
          </div>
        )}
        {pins.items?.length > 0 && (
          <ol>
            {pins.items.map((post, index) => {
              const thumb = pickThumbnail(post)
              const title = entryTitle(post)
              return (
                <li key={post.id}>
                  {thumb && (
                    <Link to={`/studio/${post.id}`} className="studio-pin-photo" tabIndex={-1} aria-hidden="true">
                      <StudioImage media={thumb} thumbnail={Boolean(thumb.manage_thumbnail_path)} alt="" />
                    </Link>
                  )}
                  <div className="studio-pin-row">
                    <EntryNumber index={index} />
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
        {pins.items?.length === 0 && <p>在文章的「更多」里选择「置顶」，空位由最新文章补齐。</p>}
        {!pins.items && !pins.error && <p role="status">正在读取置顶名单…</p>}
      </div>
      {pins.changeError && <State kind="error">{pins.changeError}</State>}
    </section>
  )
}

function EntryNumber({ index }) {
  return <span className="studio-entry-number" aria-hidden="true">{String(index + 1).padStart(2, '0')}<span>/</span></span>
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

  const [newKey] = useState(() => crypto.randomUUID())
  const [position] = useState(() => window.history.state?.studioRow)
  const returning = position?.owner === user.id && position.path === base + location.search
  const pendingReturn = useRef(returning ? position : null)
  const page = useStudioPosts(user.id, group, notes ? 'note' : 'article', debouncedQuery, returning ? position.count : undefined)
  const { items, loading, error } = page
  const linkState = readingListLinkState(base, location.search)

  function rememberEntry(event, index, id) {
    const entry = event.currentTarget.closest('li').querySelector('.studio-entry-title')
    saveReadingPosition(event, 'studioRow', {
      owner: user.id, path: base + location.search, count: page.serverCount || undefined,
      id, index, offset: entry.getBoundingClientRect().top,
    })
  }

  useLayoutEffect(() => {
    const saved = pendingReturn.current
    if (!saved || loading || (error && !items.length)) return
    pendingReturn.current = null
    if (!returning || document.activeElement !== document.body) return
    const entries = areaRef.current.querySelectorAll('.studio-entry-title')
    const entry = Array.from(entries).find(link =>
      link.dataset.entry === String(saved.id) || link.dataset.draft === saved.id)
      ?? entries[Math.min(saved.index, entries.length - 1)]
    if (!entry) {
      titleRef.current.focus({ preventScroll: true })
      return
    }
    const header = document.querySelector('.studio-header')?.getBoundingClientRect().bottom ?? 0
    restoreReadingPosition(entry, Math.max(saved.offset, header + 8))
  }, [returning, loading, error, items])

  const initialError = Boolean(error) && items.length === 0
  const rememberRetryFocus = useFocusAfterPending(loading || initialError, titleRef)
  const starter = useContinuationDraftStarter()
  const [target, setTarget] = useState(null)
  const [linkTarget, setLinkTarget] = useState(null)
  const scope = useDeletionScope(target)
  const [deleting, setDeleting] = useState(null)
  const [outcome, setOutcome] = useState(null)
  const undoArea = useRef(null)
  const focusAfterDelete = useRef(false)
  const [deleteError, setDeleteError] = useState('')
  const [notice, setNotice] = useState('')
  const pinsHeadingRef = useRef(null)
  const pinsToggleRef = useRef(null)
  const showPins = !notes && group === 'published'
  const pins = useArticlePins(showPins)

  useLayoutEffect(() => {
    if (target || !focusAfterDelete.current) return
    focusAfterDelete.current = false
    const button = undoArea.current?.querySelector('.studio-undo-row:last-child button')
    if (button) button.focus({ preventScroll: true })
  }, [target])

  async function changePin(id, pinned, trigger) {
    setNotice('')
    if (!await pins.change(id, pinned)) return
    setNotice(pinned ? '文章已置顶。' : '已取消置顶。')
    requestAnimationFrame(() => {
      if (!trigger.isConnected && document.activeElement === document.body) {
        const toggle = pinsToggleRef.current
        const target = toggle?.getClientRects().length ? toggle : pinsHeadingRef.current
        target?.focus({ preventScroll: true })
      }
    })
  }

  function beginDelete(post) {
    setOutcome(null)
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

  async function confirmDelete(makePrivate = false) {
    if (deleting || !target) return
    setDeleting(makePrivate ? 'private' : 'delete')
    setDeleteError('')
    try {
      if (makePrivate) {
        await page.makePrivate(target, scope.chain)
        setOutcome({ message: scope.chain.length ? '同系列已改为仅自己。' : `${label}已改为仅自己。` })
      } else {
        await page.remove(target)
      }
      if (showPins) pins.reload()
      focusAfterDelete.current = true
      setTarget(null)
    } catch (failure) {
      setDeleteError(failure.message || '操作失败，请重试。')
    } finally {
      setDeleting(null)
    }
  }

  async function undoDelete(item) {
    if (item.busy) return
    try {
      const warnings = await page.undo(item)
      setOutcome({ message: [`已恢复「${entryTitle(item.post)}」。`, ...warnings].join('') })
      if (showPins) pins.reload()
    } catch (failure) {
      setOutcome({ error: true, message: failure.message || '暂时无法撤销，请刷新列表核对。' })
    }
    requestAnimationFrame(() => titleRef.current?.focus({ preventScroll: true }))
  }

  useEffect(() => {
    if (!outcome || outcome.error) return
    const timer = setTimeout(() => setOutcome(null), 5000)
    return () => clearTimeout(timer)
  }, [outcome])

  // 网址没指定分组、又一篇草稿都没有时，默认看已发布，免得一进后台先撞上空列表。
  const noDraftsByDefault = !page.deletions.length && !selected && group === 'draft' && !debouncedQuery
    && !loading && !error && items.length === 0
  useEffect(() => {
    if (noDraftsByDefault) void navigate(`${base}?group=published`, { replace: true })
  }, [noDraftsByDefault, base, navigate])

  // 三个分组的篇数随每次读取一起回来；换组时先留着上一次的，免得数字闪一下。
  const [groupTotals, setGroupTotals] = useState(null)
  const freshTotals = page.groupTotals
  if (freshTotals && freshTotals !== groupTotals) setGroupTotals(freshTotals)
  const isSearching = Boolean(debouncedQuery)
  const isEmpty = !loading && !error && items.length === 0 && !noDraftsByDefault

  const total = groupTotals && Object.keys(groups).reduce((sum, key) => sum + (groupTotals[key] ?? 0), 0)
  return (
    <main className="studio-page studio-library" id="main" tabIndex={-1}>
      <header className="studio-library-index">
        <h1 ref={titleRef} tabIndex={-1} className="studio-masthead-title">
          {label}{total != null && <sup>{total}</sup>}
        </h1>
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
        {showPins && <StudioArticlePins pins={pins} onChange={changePin} headingRef={pinsHeadingRef} toggleRef={pinsToggleRef} />}
      </header>

      <div className="studio-list-tools">
        {notes ? (
          <div className="studio-list-actions">
            <Link className="lp-cta" to="/studio/notes/new" state={{ draftKey: newKey }}>
              <StudioEditorMark name="plus" size={14} />
              <span>写随记</span>
            </Link>
          </div>
        ) : (
          <div className="studio-list-actions">
            <button type="button" className="lp-btn studio-list-import" onClick={() => notebookInput.current?.click()}>
              <StudioEditorMark name="notebook" size={15} />
              <span>导入<code> .ipynb</code></span>
            </button>
            <Link className="lp-cta" to="/studio/new" state={{ draftKey: newKey }}>
              <StudioEditorMark name="plus" size={14} />
              <span>写新文章</span>
            </Link>
            <input ref={notebookInput} type="file" hidden accept={NOTEBOOK_ACCEPT} onChange={(event) => {
              const chosen = event.currentTarget.files?.[0]
              event.currentTarget.value = ''
              if (chosen) void navigate('/studio/new', { state: { pendingNotebook: chosen, draftKey: newKey } })
            }} />
          </div>
        )}
        <div className="lp-search-wrap studio-list-search">
          <StudioEditorMark name="search" size={14} />
          <input
            ref={searchInputRef}
            type="search"
            maxLength={100}
            aria-label={`搜索${label}`}
            placeholder={notes ? '搜索随记正文' : '搜索标题或正文'}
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

      <div className="studio-undo" ref={undoArea} aria-live="polite">
        {outcome && (
          <div className="studio-undo-row" role={outcome.error ? 'alert' : 'status'}>
            <span>{outcome.message}</span>
            <button className="lp-btn" type="button" onClick={() => setOutcome(null)}>关闭</button>
          </div>
        )}
        {page.deletions.map(item => (
          <div className="studio-undo-row" key={item.token}>
            <span>已删除「{entryTitle(item.post)}」</span>
            <button type="button" className="lp-btn" disabled={item.busy} onClick={() => void undoDelete(item)}>
              {item.busy ? '正在恢复…' : '撤销'}
            </button>
          </div>
        ))}
      </div>

      <section className="studio-results" ref={areaRef} aria-label={groups[group].label} aria-busy={loading}>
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
          <ul className="studio-entries" data-notes={notes || undefined}>
            <li className="studio-entry-labels" aria-hidden="true">
              <span>{notes ? '随记' : '篇名'}</span><span>最后修改</span>
            </li>
            {items.map((post, index) => {
              const title = entryTitle(post)
              const thumb = notes && pickThumbnail(post)
              const identity = post.id ?? post.draftKey
              const editorLink = {
                to: `${base}/${post.id ?? 'new'}`,
                state: { ...linkState, draftKey: post.draftKey },
                onClick: event => rememberEntry(event, index, identity),
              }
              const livePath = publicPath(post)
              const pinned = pins.items?.some((item) => item.id === post.id) ?? false
              const actions = []
              if (showPins && post.moderation_status === 'active') {
                actions.push({
                  label: pinned ? '取消置顶' : '置顶',
                  icon: pinned ? 'check' : 'viewfinder',
                  disabled: !pins.items || pins.pendingId !== null,
                  run: trigger => void changePin(post.id, !pinned, trigger),
                })
              }
              if (!notes && group !== 'draft') {
                actions.push({
                  label: '写续篇',
                  icon: 'continue',
                  disabled: starter.startingId !== null,
                  run: () => void beginContinuation(post),
                })
              }
              if (!notes) actions.push({ label: '串前后篇', icon: 'link', run: () => openLinkDialog(post) })
              actions.push({ label: '删除', icon: 'trash', danger: true, run: () => beginDelete(post) })
              const metaParts = []
              if (post.category?.name) metaParts.push(post.category.name)
              if (post.continues?.state === 'available') metaParts.push(`接《${continuationLabel(post.continues)}》`)
              else if (post.continues?.state === 'unavailable') metaParts.push('前篇已不在')
              else if (post.in_continuation_chain) metaParts.push('已串联')
              else if (post.slug) metaParts.push(`/${post.slug}`)
              if ((notes || post.local) && post.title && openingLine(post)) metaParts.unshift(openingLine(post))
              return (
                <li key={identity} className="studio-entry">
                  <EntryNumber index={index} />
                  {thumb && (
                    <Link className="studio-entry-thumb-link" {...editorLink} tabIndex={-1} aria-hidden="true">
                      <StudioImage media={thumb} thumbnail={Boolean(thumb.manage_thumbnail_path)} alt="" />
                    </Link>
                  )}
                  <div className="studio-entry-main">
                    <Link className="studio-entry-title" data-entry={identity} data-draft={post.client_draft_key} {...editorLink}>
                      <span className={notes && !post.title ? 'studio-entry-excerpt' : undefined}>{title}</span>
                      {!notes && !post.title && openingLine(post) && <span className="lp-stamp is-dashed">无标题</span>}
                      {post.status === 'archived' && <span className="lp-stamp is-dashed">已归档</span>}
                      {post.local && <span className="lp-stamp is-solid">{localLabel(post)}</span>}
                    </Link>
                    {metaParts.length > 0 && (
                      <p className="studio-entry-meta" data-local={post.local} title={metaParts.join(' · ')}>{metaParts.join(' · ')}</p>
                    )}
                  </div>
                  <time dateTime={post.updated_at} title={`最后修改 ${dotDateLabel(post.updated_at)} ${clockTime(post.updated_at)}`}>
                    <span className="studio-entry-modified">最后修改 </span>
                    <span className="studio-entry-date">{dotDateLabel(post.updated_at)}</span>
                    {(notes || post.local) && <span className="studio-entry-clock"> {clockTime(post.updated_at)}</span>}
                    {notes && post.visual_count > 0 && <span className="studio-entry-count"> · {post.visual_count} 张</span>}
                  </time>
                  {post.id && (
                    <div className="studio-entry-actions">
                      {livePath && (
                        <Link className="lp-row-act studio-public-link" to={livePath} target="_blank" rel="noopener"
                          aria-label={`在新窗口查看「${title}」的公开页`}>
                          查看
                        </Link>
                      )}
                      <StudioEntryMore
                        title={title}
                        livePath={livePath}
                        actions={actions}
                        busy={starter.startingId === post.id ? '正在新建…' : pins.pendingId === post.id ? '处理中…' : null}
                      />
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        )}
        {error && items.length > 0 && !page.serverCount ? (
          <p className="studio-local-retry" role="status">
            暂时无法加载其他稿件
            <button type="button" className="lp-btn" disabled={loading} onClick={() => void page.refresh()}>
              {loading ? '正在重试…' : '重试'}
            </button>
          </p>
        ) : items.length > 0 && (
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
          {page.drafts.has(target?.id) && (
            <p className="studio-delete-caution">这台电脑上还有未保存的改动。撤销期结束后，这些改动也会删除。</p>
          )}
          <p className="studio-delete-hint">删除后 8 秒内可在本页撤销，之后无法在后台恢复。</p>
          {scope.loading && <p role="status">正在核对系列范围…</p>}
          {scope.error && <State kind="error">{scope.error}</State>}
          {scope.chain?.length > 0 && (
            <p className="studio-delete-hint">若改为仅自己，同系列共 {scope.chain.length + 1} 篇将一起隐藏，包括
              {scope.chain.map(item => `《${entryTitle(item)}》`).join('、')}。
            </p>
          )}
          {deleteError && <State kind="error">{deleteError}</State>}
          <div className="studio-dialog-actions">
            <button className="lp-btn" type="button" disabled={Boolean(deleting)} onClick={() => setTarget(null)}>取消</button>
            {target?.status === 'published' && target.visibility === 'public' && (
              <button className="lp-btn" type="button" disabled={Boolean(deleting || !scope.chain)}
                onClick={() => void confirmDelete(true)}>
                {deleting === 'private' ? '正在修改…' : '改为仅自己'}
              </button>
            )}
            <button className="lp-cta is-danger" type="button" disabled={Boolean(deleting)} onClick={() => void confirmDelete()}>
              <span>{deleting === 'delete' ? '正在删除…' : '确认删除'}</span>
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
