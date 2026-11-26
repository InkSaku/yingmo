import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom'
import { Header } from '../app/Shell.jsx'
import { restoreReadingPosition, saveReadingPosition } from '../app/readingPosition.js'
import { parsePositiveInt } from '../data/useArchive.js'
import { useTaxonomyDetail } from '../data/useTaxonomy.js'
import { useReveal, useSettle } from '../motion/usePaperMotion.js'
import { BrowseEntryList } from '../ui/BrowseEntry.jsx'
import { EmptySpread } from '../ui/EmptySpread.jsx'
import { InkArrow } from '../ui/InkArrow.jsx'
import { PageNavigator } from '../ui/PageNavigator.jsx'
import { SiteFooter } from '../ui/SiteFooter.jsx'
import { StudioInkMark } from '../ui/StudioInkMarks.jsx'
import { NotFoundPage } from './NotFoundPage.jsx'
import '../styles/taxonomy.css'

const POST_TYPE_FILTERS = [
  { value: '', label: '全部' },
  { value: 'article', label: '文章' },
  { value: 'note', label: '随记' },
]

function detailHref(kind, slug, { page = 1, postType = '' } = {}) {
  const params = new URLSearchParams()
  if (kind === 'tags' && (postType === 'article' || postType === 'note')) {
    params.set('post_type', postType)
  }
  if (page > 1) params.set('page', String(page))
  const qs = params.toString()
  const base = `/${kind}/${encodeURIComponent(slug)}`
  return qs ? `${base}?${qs}` : base
}

export default function TaxonomyDetailPage({ kind = 'categories' }) {
  const isTags = kind === 'tags'
  const { slug } = useParams()
  const { pathname, search } = useLocation()
  const [searchParams] = useSearchParams()
  const root = useRef(null)
  const listRef = useRef(null)
  const titleRef = useRef(null)

  const parsed = useMemo(() => {
    const rawPage = searchParams.get('page')
    const page = rawPage ? parsePositiveInt(rawPage) : 1
    const rawType = isTags ? (searchParams.get('post_type') || '') : ''
    const validType = !rawType || rawType === 'article' || rawType === 'note'
    if (Number.isNaN(page) || page < 1) {
      return { valid: false, reason: '页码参数不合法。', page: 1, postType: '' }
    }
    if (!validType) {
      return { valid: false, reason: '筛选类型不合法，只支持全部、文章或随记。', page: 1, postType: '' }
    }
    return { valid: true, reason: '', page, postType: rawType }
  }, [searchParams, isTags])

  const [savedPosition] = useState(() => window.history.state?.yingmoTaxonomy)
  const pendingReturn = useRef(
    savedPosition?.pathname === pathname && savedPosition?.search === search ? savedPosition : null,
  )

  const detail = useTaxonomyDetail(kind, slug, {
    page: parsed.page,
    postType: parsed.postType,
    enabled: parsed.valid && Boolean(slug),
  })
  const { subject, posts, visiblePostCount, pagination, loading, error, retry } = detail
  const missing = error?.status === 404

  useSettle(root)
  useReveal(root)

  useEffect(() => {
    if (missing) {
      document.title = '页面不存在 · 映墨'
      return
    }
    const base = isTags ? '标签' : '分类'
    document.title = subject?.name
      ? `${isTags ? '#' : ''}${subject.name} · ${base} · 映墨`
      : `${base} · 映墨`
  }, [missing, subject, isTags])

  useLayoutEffect(() => {
    if (!pendingReturn.current) {
      window.scrollTo({ top: 0, behavior: 'instant' })
    }
  }, [pathname, search])

  useLayoutEffect(() => {
    const saved = pendingReturn.current
    if (!saved || loading || error) return
    pendingReturn.current = null
    const target = listRef.current?.querySelector(`[data-entry-id="${saved.entryId}"][data-kind="${saved.kind}"]`)
    if (target) restoreReadingPosition(target, saved.offset)
    else titleRef.current?.focus({ preventScroll: true })
  }, [loading, error])

  function rememberEntry(event) {
    const entry = event.currentTarget
    saveReadingPosition(event, 'yingmoTaxonomy', {
      pathname,
      search,
      entryId: entry.dataset.entryId,
      kind: entry.dataset.kind,
      offset: entry.getBoundingClientRect().top,
    })
  }

  if (missing) return <NotFoundPage />

  const outOfRangePage = parsed.valid && !loading && !error && pagination.total > 0 && posts.length === 0 && parsed.page > 1
  const emptyFiltered = parsed.valid && !loading && !error && pagination.total === 0 && Boolean(parsed.postType)

  return (
    <div className="paper" ref={root}>
      <Header navigation />
      <main className="ps-container taxonomy-page" id="main" tabIndex={-1}>
        <div className="taxonomy-detail-crumbs">
          <Link className="wood-bookmark-link" to={isTags ? '/tags' : '/categories'}>
            <span className="wood-bookmark-plate" aria-hidden="true">
              <StudioInkMark name="back" size={18} />
            </span>
            <span>{isTags ? '全部标签' : '全部分类'}</span>
          </Link>
          <div className="taxonomy-detail-shortcuts">
            <Link to={isTags ? '/categories' : '/tags'}>{isTags ? '按分类' : '按标签'}</Link>
            <span aria-hidden="true">·</span>
            <Link to="/archive">按年月归档</Link>
          </div>
        </div>

        <header className="taxonomy-head taxonomy-head--detail">
          <div className="taxonomy-head-main">
            <p className="taxonomy-kicker" lang="en">
              {isTags ? `Tag · #${subject?.slug || slug}` : `Category · /${subject?.slug || slug}`}
            </p>
            <h1 ref={titleRef} tabIndex={-1} className="taxonomy-title">
              {isTags && <span className="taxonomy-detail-hash" aria-hidden="true">#</span>}
              <span>{subject?.name || slug}</span>
              {!loading && !error && subject && (
                <sup className="taxonomy-title-count" aria-label={`共 ${visiblePostCount} 条`}>
                  ({visiblePostCount})
                </sup>
              )}
            </h1>
            {subject?.description && (
              <p className="taxonomy-subline">{subject.description}</p>
            )}
            {!loading && !error && subject && (
              <p className="taxonomy-detail-summary">
                {isTags
                  ? parsed.postType
                    ? `该标签共 ${visiblePostCount} 条 · 当前${parsed.postType === 'article' ? '文章' : '随记'} ${pagination.total} 条`
                    : `共收拢 ${visiblePostCount} 条公开文章与随记`
                  : `共收拢 ${visiblePostCount} 篇公开文章`}
              </p>
            )}
          </div>

          {isTags && subject && (
            <div className="taxonomy-head-controls">
              <nav className="wood-seg" aria-label="按内容类型筛选">
                {POST_TYPE_FILTERS.map((filter) => (
                  <Link
                    key={filter.value || 'all'}
                    className="wood-seg-btn"
                    to={detailHref(kind, slug, { postType: filter.value })}
                    aria-current={parsed.postType === filter.value ? 'page' : undefined}
                  >
                    {filter.label}
                  </Link>
                ))}
              </nav>
            </div>
          )}
        </header>

        <div className="taxonomy-content" ref={listRef} aria-busy={loading}>
          {!parsed.valid && (
            <EmptySpread
              tone="error"
              eyebrow="Invalid Parameter"
              title="筛选参数无法识别。"
              description={parsed.reason}
              actions={(
                <Link className="wood-cta" to={detailHref(kind, slug)}>
                  <span>回到第 1 页</span>
                  <span className="wood-cta-arrow" aria-hidden="true"><InkArrow size={16} /></span>
                </Link>
              )}
            />
          )}

          {parsed.valid && loading && !posts.length && (
            <div className="taxonomy-skeleton" role="status" aria-label="正在读取内容">
              <span className="taxonomy-skeleton-line" />
              <span className="taxonomy-skeleton-line is-short" />
              <span className="taxonomy-skeleton-line" />
            </div>
          )}

          {parsed.valid && error && (
            <EmptySpread
              tone="error"
              eyebrow="Connection Interrupted"
              title="这一页暂时没连上。"
              description={`内容加载失败：${error.message}`}
              actions={(
                <>
                  <button type="button" className="wood-tool-btn wood-save-btn" onClick={retry}>再试一次</button>
                  <Link className="empty-spread-link" to={isTags ? '/tags' : '/categories'}>
                    返回{isTags ? '标签' : '分类'}列表 →
                  </Link>
                </>
              )}
            />
          )}

          {outOfRangePage && (
            <EmptySpread
              eyebrow={`Page ${String(parsed.page).padStart(2, '0')} / ${String(Math.max(1, pagination.total_pages)).padStart(2, '0')} · Out of Range`}
              title={`翻过头了，这里一共只有 ${Math.max(1, pagination.total_pages)} 页。`}
              description="地址栏里的页码超出了当前范围，回到首页就能接着往下读。"
              actions={(
                <Link className="wood-cta" to={detailHref(kind, slug, { postType: parsed.postType, page: 1 })}>
                  <span>回到第 1 页</span>
                  <span className="wood-cta-arrow" aria-hidden="true"><InkArrow size={16} /></span>
                </Link>
              )}
            />
          )}

          {emptyFiltered && (
            <EmptySpread
              eyebrow={`#${subject?.name || slug} · 0 ${parsed.postType === 'article' ? 'Articles' : 'Notes'}`}
              title={
                parsed.postType === 'note'
                  ? `这个标签下收着 ${visiblePostCount} 篇长文，还没记过随记。`
                  : `这个标签下收着 ${visiblePostCount} 条随记，还没写过文章。`
              }
              description={`当前筛选仅显示${parsed.postType === 'article' ? '文章' : '随记'}；切回全部即可浏览这一主题下的公开内容。`}
              actions={(
                <>
                  <Link className="wood-cta" to={detailHref(kind, slug)}>
                    <span>查看全部 {visiblePostCount} 条</span>
                    <span className="wood-cta-arrow" aria-hidden="true"><InkArrow size={16} /></span>
                  </Link>
                  <Link className="empty-spread-link" to="/tags">逛逛全部标签 →</Link>
                </>
              )}
            />
          )}

          {parsed.valid && posts.length > 0 && (
            <BrowseEntryList items={posts} onOpen={rememberEntry} />
          )}

          {parsed.valid && !error && !emptyFiltered && (
            <PageNavigator
              page={pagination.page}
              totalPages={pagination.total_pages}
              total={pagination.total}
              hasNext={pagination.has_next}
              hasPrevious={pagination.has_previous}
              disabled={loading}
              label={`${isTags ? '标签' : '分类'}内容分页`}
              pageHref={(nextPage) => detailHref(kind, slug, { postType: parsed.postType, page: nextPage })}
            />
          )}
        </div>

        <SiteFooter />
      </main>
    </div>
  )
}
