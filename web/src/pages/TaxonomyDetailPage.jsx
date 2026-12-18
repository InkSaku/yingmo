import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom'
import { Header } from '../app/Shell.jsx'
import {
  readingListLinkState,
  restoreReadingPosition,
  saveReadingPosition,
  scrollToTop,
  useFocusAfterPending,
  useReadingListReturn,
} from '../app/readingPosition.js'
import { calendarParts, chineseMonthDayLabel, postTime } from '../data/feedFormat.js'
import { isLongTitle } from '../data/postsStream.js'
import { formatTocDate } from '../data/taxonomy.js'
import { parsePositiveInt } from '../data/useArchive.js'
import { useImage } from '../data/useImage.js'
import { useTaxonomyDetail } from '../data/useTaxonomy.js'
import { publicImagePath } from '../media/PublicImage.jsx'
import { entryDisplayTitle, entryExcerpt } from '../ui/BrowseEntry.jsx'
import { FolioMark } from '../ui/FolioMark.jsx'
import { Soft } from '../ui/Soft.jsx'
import { useArrival } from '../ui/useArrival.js'
import '../styles/taxonomy.css'

const POST_TYPE_FILTERS = [
  { value: '', label: '全部' },
  { value: 'article', label: '文章' },
  { value: 'note', label: '随记' },
]

const pad2 = (value) => String(value).padStart(2, '0')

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

function subjectNameIsLong(name) {
  let width = 0
  for (const char of String(name || '')) {
    width += /[\u2E80-\uFFFF]/.test(char) ? 1 : 0.55
  }
  return width > 9
}

function buildDateSpan(posts) {
  if (!posts?.length) return ''
  let minKey = null
  let maxKey = null
  let minText = ''
  let maxText = ''
  for (const entry of posts) {
    const parts = calendarParts(postTime(entry))
    if (!parts) continue
    const key = parts.year * 100 + parts.month
    const text = `${parts.year}.${pad2(parts.month)}`
    if (minKey === null || key < minKey) {
      minKey = key
      minText = text
    }
    if (maxKey === null || key > maxKey) {
      maxKey = key
      maxText = text
    }
  }
  if (!minText) return ''
  return minText === maxText ? maxText : `${minText}—${maxText}`
}

function buildPageSlots(current, total) {
  if (total <= 7) {
    return Array.from({ length: total }, (_, index) => index + 1)
  }
  const pages = new Set([1, total, current, current - 1, current + 1])
  if (current <= 3) {
    pages.add(2)
    pages.add(3)
    pages.add(4)
  }
  if (current >= total - 2) {
    pages.add(total - 1)
    pages.add(total - 2)
    pages.add(total - 3)
  }
  const sorted = [...pages].filter((value) => value >= 1 && value <= total).sort((a, b) => a - b)
  const slots = []
  for (let i = 0; i < sorted.length; i += 1) {
    const value = sorted[i]
    if (i > 0 && value - sorted[i - 1] > 1) slots.push(`gap-${sorted[i - 1]}-${value}`)
    slots.push(value)
  }
  return slots
}

function SubjectPlate({ plate, className = '', onOpen, linkState }) {
  const photo = plate?.photo
  const path = photo ? (photo.thumbnail_path || publicImagePath(photo)) : null
  const image = useImage(path)
  const [decoded, setDecoded] = useState(null)
  const url = image?.url
  const ready = Boolean(url && decoded?.url === url && decoded.ready)

  if (!plate || !path || image?.failed || (url && decoded?.url === url && !decoded.ready)) {
    return null
  }

  const landscape = Boolean(photo.width && photo.height && photo.width >= photo.height)
  const caption = photo.caption?.trim() || plate.title?.trim() || (plate.post_type === 'note' ? '随记照片' : '文章照片')
  const rawAlt = photo.alt_text?.trim() || ''
  const dateText = formatTocDate(plate.semantic_time || plate.published_at)

  return (
    <figure
      className={`taxonomy-plate ${className}`.trim()}
      data-landscape={landscape || undefined}
      data-ready={ready || undefined}
    >
      <Link
        className="latent"
        data-ready={ready || undefined}
        to={plate.url}
        state={linkState}
        aria-label={`查看《${caption}》`}
        data-entry-id={plate.post_id}
        data-kind={plate.post_type}
        onClick={onOpen}
      >
        <img
          src={url}
          alt={rawAlt === caption ? '' : rawAlt}
          width={photo.width || undefined}
          height={photo.height || undefined}
          decoding="async"
          data-ready={ready || undefined}
          data-fresh={ready && !image.cached ? '' : undefined}
          onLoad={() => setDecoded({ url, ready: true })}
          onError={() => setDecoded({ url, ready: false })}
        />
      </Link>
      <figcaption>
        <span className="taxonomy-plate-caption">{caption}</span>
        {dateText && <time className="taxonomy-plate-date" dateTime={plate.semantic_time || plate.published_at || undefined}>{dateText}</time>}
      </figcaption>
    </figure>
  )
}

const WAITING_ENTRIES = [[12, 34], [8, 46], [15, 28], [10, 40]]

function TaxonomyDetailSkeleton() {
  return (
    <div className="wait-skel taxonomy-stream" aria-hidden="true">
      {WAITING_ENTRIES.map(([title, excerpt], index) => (
        <div key={index} className="taxonomy-row">
          <p className="taxonomy-row-meta"><Soft chars={9} turn={index * 2} /></p>
          <span className="taxonomy-row-num">{pad2(index + 1)}<span className="taxonomy-row-slash">/</span></span>
          <p className="taxonomy-row-title"><Soft chars={title} turn={index * 2 + 1} /></p>
          <p className="taxonomy-row-excerpt"><Soft chars={excerpt} turn={index * 2 + 2} /></p>
        </div>
      ))}
    </div>
  )
}

function TaxonomyFolioState({
  tone = 'editorial',
  standalone = false,
  headingAs = 'h2',
  headingRef = null,
  code,
  kicker,
  title,
  description,
  actions,
}) {
  const isError = tone === 'error'
  const Heading = headingAs
  return (
    <section
      className="taxonomy-state"
      data-tone={tone}
      data-standalone={standalone || undefined}
      role={isError ? 'alert' : 'status'}
      aria-live={isError ? 'assertive' : 'polite'}
    >
      {code && <p className="taxonomy-state-code" aria-hidden="true">{code}</p>}
      {kicker && <p className="taxonomy-state-kicker">{kicker}</p>}
      <Heading ref={headingRef} tabIndex={headingAs === 'h1' ? -1 : undefined} className="taxonomy-state-title">
        {title}
      </Heading>
      {description && <p className="taxonomy-state-desc">{description}</p>}
      {actions && <div className="taxonomy-state-actions">{actions}</div>}
      <div className="taxonomy-state-seal" aria-hidden="true">
        <span className="taxonomy-state-rule" />
        <FolioMark />
      </div>
    </section>
  )
}

function TaxonomyEntryRow({ entry, indexNumber, showKind, singleMode, onOpen, linkState }) {
  const time = postTime(entry)
  const isNote = entry.post_type === 'note'
  const titleInfo = entryDisplayTitle(entry, time)
  const excerpt = entryExcerpt(entry, titleInfo)
  const dateText = chineseMonthDayLabel(time)
  const place = entry.show_location ? [entry.location, entry.mood].filter(Boolean).join(' · ') : ''
  const longTitle = isLongTitle(titleInfo.text)

  const metaParts = [{ text: dateText, isTime: true }]
  if (showKind) metaParts.push({ text: isNote ? '随记' : '文章', isTime: false })
  if (place) metaParts.push({ text: place, isTime: false })

  return (
    <Link
      className="taxonomy-row"
      to={entry.url}
      state={linkState}
      aria-label={`${isNote ? '随记' : '文章'} ${titleInfo.text} · ${dateText}`}
      data-entry-id={entry.id}
      data-kind={entry.post_type}
      onClick={onOpen}
    >
      <p className="taxonomy-row-meta">
        {metaParts.map((part, idx) => (
          <span key={`${idx}-${part.text}`} className="taxonomy-meta-item">
            {part.isTime ? <time dateTime={time || undefined}>{part.text}</time> : part.text}
          </span>
        ))}
      </p>

      <span className="taxonomy-row-num" aria-hidden="true">
        {pad2(indexNumber)}
        <span className="taxonomy-row-slash">/</span>
      </span>

      <h2
        className="taxonomy-row-title"
        data-kind={entry.post_type}
        data-long={longTitle || undefined}
        data-fallback={titleInfo.isFallback || undefined}
      >
        {isNote && <span className="taxonomy-note-plus" aria-hidden="true">+</span>}
        {titleInfo.text}
      </h2>

      {excerpt && (
        <p className="taxonomy-row-excerpt" data-single={singleMode || undefined}>
          {excerpt}
        </p>
      )}
    </Link>
  )
}

function TaxonomyPager({ pagination, kind, slug, postType, linkState, goingTo = pagination.page, onKeyboardPage }) {
  const { page, total_pages: totalPages, has_previous: hasPrevious, has_next: hasNext } = pagination
  if (totalPages <= 1 || page < 1 || page > totalPages) return null
  const slots = buildPageSlots(page, totalPages)

  return (
    <nav className="taxonomy-pager" aria-label={`${kind === 'tags' ? '标签' : '分类'}内容分页`}>
      {hasPrevious && page > 1 ? (
        <Link
          className="taxonomy-pager-ctrl"
          to={detailHref(kind, slug, { postType, page: page - 1 })}
          state={linkState}
          onClick={(event) => { if (event.detail === 0) onKeyboardPage(event) }}
        >
          ← 上一页
        </Link>
      ) : (
        <span className="taxonomy-pager-ctrl is-disabled" aria-disabled="true">← 上一页</span>
      )}

      <div className="taxonomy-pager-nums" role="group" aria-label={`共 ${totalPages} 页，当前第 ${page} 页`}>
        {slots.map((slot) => {
          if (typeof slot === 'string') {
            return <span key={slot} className="taxonomy-pager-gap" aria-hidden="true">…</span>
          }
          if (slot === page) {
            return (
              <span key={slot} className="taxonomy-pager-num" aria-current={goingTo === page ? 'page' : undefined}>
                {pad2(slot)}
              </span>
            )
          }
          return (
            <Link
              key={slot}
              className="taxonomy-pager-num"
              to={detailHref(kind, slug, { postType, page: slot })}
              state={linkState}
              aria-label={`第 ${slot} 页`}
              aria-current={slot === goingTo ? 'page' : undefined}
              onClick={(event) => { if (event.detail === 0) onKeyboardPage(event) }}
            >
              {pad2(slot)}
            </Link>
          )
        })}
      </div>

      {hasNext && page < totalPages ? (
        <Link
          className="taxonomy-pager-ctrl"
          to={detailHref(kind, slug, { postType, page: page + 1 })}
          state={linkState}
          onClick={(event) => { if (event.detail === 0) onKeyboardPage(event) }}
        >
          下一页 →
        </Link>
      ) : (
        <span className="taxonomy-pager-ctrl is-disabled" aria-disabled="true">下一页 →</span>
      )}
    </nav>
  )
}

function TaxonomyCrumbs({ isTags, indexPath, onReturnIndex }) {
  return (
    <div className="taxonomy-crumbs">
      <Link className="taxonomy-back-link" to={indexPath} onClick={onReturnIndex}>
        <span className="taxonomy-back-arrow" aria-hidden="true">←</span>
        <span>{isTags ? '全部标签' : '全部分类'}</span>
      </Link>
      <nav className="taxonomy-shortcuts" aria-label="其他浏览入口">
        <Link to={isTags ? '/categories' : '/tags'}>{isTags ? '按分类浏览' : '按标签浏览'}</Link>
        <span className="taxonomy-shortcuts-slash" aria-hidden="true">/</span>
        <Link to="/archive">归档</Link>
      </nav>
    </div>
  )
}

function TaxonomyColophon({ onBackToTop }) {
  return (
    <footer className="taxonomy-colophon">
      <div className="taxonomy-colophon-inner">
        <span>映墨 · 时间为北京时间</span>
        <div className="taxonomy-colophon-right">
          <button type="button" className="taxonomy-top-btn" onClick={onBackToTop}>
            <span aria-hidden="true">↑</span>
            <span>回到顶部</span>
          </button>
          <FolioMark />
        </div>
      </div>
    </footer>
  )
}

export default function TaxonomyDetailPage({ kind = 'categories' }) {
  const isTags = kind === 'tags'
  const { slug } = useParams()
  const { pathname, search, state } = useLocation()
  const [searchParams] = useSearchParams()
  const indexPath = isTags ? '/tags' : '/categories'
  const returnToIndex = useReadingListReturn(indexPath)
  const indexOrigin = state?.readingList?.path === indexPath ? { readingList: state.readingList } : undefined
  const entryLinkState = readingListLinkState(pathname, search)
  const listRef = useRef(null)
  const titleRef = useRef(null)

  const parsed = useMemo(() => {
    const rawPage = searchParams.get('page')
    const page = rawPage ? parsePositiveInt(rawPage) : 1
    const rawType = isTags ? (searchParams.get('post_type') || '') : ''
    const validType = !rawType || rawType === 'article' || rawType === 'note'
    if (Number.isNaN(page) || page < 1) {
      return { valid: false, reason: '地址栏里的页码参数不合法。', page: 1, postType: '' }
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
  const { subject, knownName, plate, posts, visiblePostCount, pagination, loading, switching, error, retry } = detail
  // 翻页、换筛选时上一份还留在屏上，页签先跟着新的走（D-201）。
  const shown = switching ? detail.scope : parsed
  const place = pathname + search
  const [shownPlace, setShownPlace] = useState(place)
  if (!switching && shownPlace !== place) setShownPlace(place)
  const rememberFocus = useFocusAfterPending(loading || switching, titleRef)
  const waiting = loading
  const arrived = useArrival(waiting)
  const missing = parsed.valid && error?.status === 404

  useEffect(() => {
    if (missing) {
      document.title = '页面不存在 · 映墨'
      return
    }
    const base = isTags ? '标签' : '分类'
    const name = subject?.name || knownName
    document.title = name
      ? `${isTags ? '#' : ''}${name} · ${base} · 映墨`
      : `${base} · 映墨`
  }, [missing, subject, knownName, isTags])

  useLayoutEffect(() => {
    if (!pendingReturn.current) {
      window.scrollTo({ top: 0, behavior: 'instant' })
    }
  }, [shownPlace])

  useLayoutEffect(() => {
    const saved = pendingReturn.current
    if (!saved || loading || switching || error) return
    pendingReturn.current = null
    const selector = `[data-entry-id="${CSS.escape(String(saved.entryId))}"][data-kind="${CSS.escape(String(saved.kind))}"]`
    const target = listRef.current?.querySelector(selector)
    if (target) restoreReadingPosition(target, saved.offset)
    else titleRef.current?.focus({ preventScroll: true })
  }, [loading, switching, error])

  function rememberEntry(event) {
    const trigger = event.currentTarget
    const entryId = trigger.dataset.entryId
    const entryKind = trigger.dataset.kind
    const selector = `[data-entry-id="${CSS.escape(String(entryId))}"][data-kind="${CSS.escape(String(entryKind))}"]`
    const row = listRef.current?.querySelector(selector)
    saveReadingPosition(event, 'yingmoTaxonomy', {
      pathname,
      search,
      entryId,
      kind: entryKind,
      offset: (row || trigger).getBoundingClientRect().top,
    })
  }

  function backToTop() {
    scrollToTop(titleRef.current)
  }

  if (missing) {
    return (
      <div className="taxonomy-shell">
        <Header navigation />
        <main className="taxonomy-page" id="main" tabIndex={-1}>
          <TaxonomyCrumbs isTags={isTags} indexPath={indexPath} onReturnIndex={returnToIndex} />
          <TaxonomyFolioState
            standalone
            headingAs="h1"
            headingRef={titleRef}
            code="404"
            title={isTags ? '没有这个标签' : '没有这个分类'}
            description="地址可能写错了，或者这里还没有公开内容。"
            actions={(
              <>
                <Link className="taxonomy-btn-solid" to={indexPath} onClick={returnToIndex}>
                  <span>{isTags ? '查看全部标签' : '查看全部分类'}</span>
                  <span aria-hidden="true">→</span>
                </Link>
                <Link className="taxonomy-link" to={isTags ? '/categories' : '/tags'}>
                  {isTags ? '按分类浏览' : '按标签浏览'}
                </Link>
                <Link className="taxonomy-link" to="/archive">看归档</Link>
                <Link className="taxonomy-link" to="/search">去搜索</Link>
              </>
            )}
          />
          <TaxonomyColophon onBackToTop={backToTop} />
        </main>
      </div>
    )
  }

  const outOfRangePage = parsed.valid && !loading && !error && shown.page > Math.max(1, pagination.total_pages)
  const emptyFiltered = parsed.valid && !loading && !error && !outOfRangePage && pagination.total === 0 && Boolean(shown.postType)
  const shownName = subject?.name || knownName
  const loadingInitialSubject = parsed.valid && loading && !shownName
  const headingText = shownName || (isTags ? '标签' : '分类')
  const showPlate = parsed.valid && !error && !outOfRangePage && Boolean(plate?.photo)
  const pageOffset = (Math.max(1, pagination.page) - 1) * (pagination.page_size || 20)
  const dateSpan = !loading && !error && !shown.postType && pagination.total_pages === 1
    ? buildDateSpan(posts)
    : ''
  const filterStatText = !loading && !error && subject
    ? shown.postType
      ? `${shown.postType === 'article' ? '文章' : '随记'} ${pagination.total} 条 · 共 ${visiblePostCount} 条`
      : pagination.total_pages > 1
        ? `第 ${pagination.page} / ${pagination.total_pages} 页`
        : ''
    : ''
  const showKindInMeta = isTags && !shown.postType

  return (
    <div className="taxonomy-shell">
      <Header navigation going={switching} />
      <main className="taxonomy-page" id="main" tabIndex={-1} aria-busy={waiting || undefined}>
        <TaxonomyCrumbs isTags={isTags} indexPath={indexPath} onReturnIndex={returnToIndex} />

        {!parsed.valid ? (
          <TaxonomyFolioState
            tone="error"
            standalone
            headingAs="h1"
            headingRef={titleRef}
            code="—"
            kicker="参数错误"
            title="筛选参数无法识别"
            description={parsed.reason}
            actions={(
              <>
                <Link className="taxonomy-btn-solid" to={detailHref(kind, slug)} state={indexOrigin} onClick={rememberFocus}>
                  回到第 1 页
                </Link>
                <Link className="taxonomy-link" to={indexPath} onClick={returnToIndex}>
                  返回{isTags ? '全部标签' : '全部分类'}
                </Link>
              </>
            )}
          />
        ) : error && !subject ? (
          <TaxonomyFolioState
            tone="error"
            standalone
            headingAs="h1"
            headingRef={titleRef}
            code={String(error.status || '—')}
            kicker="加载失败"
            title="这一页没加载出来"
            description={`网络好像断了，稍后再试。${error.message ? `（${error.message}）` : ''}`}
            actions={(
              <>
                <button
                  type="button"
                  className="taxonomy-btn-solid"
                  onClick={(event) => {
                    rememberFocus(event)
                    retry()
                  }}
                >
                  重试
                </button>
                <Link className="taxonomy-link" to={indexPath} onClick={returnToIndex}>
                  返回{isTags ? '全部标签' : '全部分类'}
                </Link>
              </>
            )}
          />
        ) : (
          <div className="taxonomy-grid">
            <aside className="taxonomy-rail" aria-label={isTags ? '标签信息' : '分类信息'}>
              <p className="taxonomy-kind">{isTags ? '标签' : '分类'}</p>
              <h1
                ref={titleRef}
                tabIndex={-1}
                className="taxonomy-title"
                data-long={shownName && subjectNameIsLong(shownName) ? 'true' : undefined}
              >
                {loadingInitialSubject ? (
                  <span className="wait-skel">
                    <span className="ps-sr-only">{headingText}</span>
                    <Soft chars={4} />
                  </span>
                ) : (
                  <>
                    {isTags && shownName && <span className="taxonomy-hash" aria-hidden="true">#</span>}
                    <span>{headingText}</span>
                  </>
                )}
              </h1>

              {subject?.description && <p className="taxonomy-desc">{subject.description}</p>}

              {!error && subject && (
                <div className="taxonomy-stat" aria-live="polite">
                  <span>
                    <span className="taxonomy-stat-num">{visiblePostCount}</span>
                    {isTags ? '条' : '篇'}
                  </span>
                  {dateSpan && <span className="taxonomy-stat-span">{dateSpan}</span>}
                </div>
              )}

              {showPlate && (
                <SubjectPlate
                  key={plate.photo.public_id}
                  plate={plate}
                  className="taxonomy-plate--desktop"
                  onOpen={rememberEntry}
                  linkState={entryLinkState}
                />
              )}
            </aside>

            <section className="taxonomy-main" ref={listRef} aria-busy={loading || switching}
              data-arrival={arrived || undefined} data-switching={switching || undefined} aria-label={`${headingText}内容列表`}>
              {isTags && subject && !error && (
                <div className="taxonomy-filter-bar">
                  <nav className="taxonomy-filter-tabs" aria-label="按内容类型筛选">
                    {POST_TYPE_FILTERS.map((filter) => (
                      <Link
                        key={filter.value || 'all'}
                        className="taxonomy-filter-tab"
                        to={detailHref(kind, slug, { postType: filter.value })}
                        state={indexOrigin}
                        aria-current={parsed.postType === filter.value ? 'page' : undefined}
                      >
                        {filter.label}
                      </Link>
                    ))}
                  </nav>
                  {filterStatText && (
                    <p className="taxonomy-filter-stat" aria-live="polite">{filterStatText}</p>
                  )}
                </div>
              )}

              {!isTags && subject && !error && pagination.total_pages > 1 && (
                <div className="taxonomy-filter-bar taxonomy-filter-bar--meta-only">
                  <p className="taxonomy-filter-stat" aria-live="polite">
                    第 {pagination.page} / {pagination.total_pages} 页
                  </p>
                </div>
              )}

              {waiting && <p className="ps-sr-only" role="status">正在加载内容…</p>}
              {waiting && <TaxonomyDetailSkeleton />}

              {error && (
                <TaxonomyFolioState
                  tone="error"
                  code={String(error.status || '—')}
                  kicker="加载失败"
                  title="这一页没加载出来"
                  description={`网络好像断了，稍后再试。${error.message ? `（${error.message}）` : ''}`}
                  actions={(
                    <>
                      <button
                        type="button"
                        className="taxonomy-btn-solid"
                        onClick={(event) => {
                          rememberFocus(event)
                          retry()
                        }}
                      >
                        重试
                      </button>
                      <Link className="taxonomy-link" to={indexPath} onClick={returnToIndex}>
                        返回{isTags ? '全部标签' : '全部分类'}
                      </Link>
                    </>
                  )}
                />
              )}

              {outOfRangePage && (
                <TaxonomyFolioState
                  code={`${pad2(shown.page)} / ${pad2(Math.max(1, pagination.total_pages))}`}
                  title={`没有这一页，这里一共 ${Math.max(1, pagination.total_pages)} 页`}
                  description="回到第 1 页继续看。"
                  actions={(
                    <>
                      <Link
                        className="taxonomy-btn-solid"
                        to={detailHref(kind, slug, { postType: shown.postType, page: 1 })}
                        state={indexOrigin}
                        onClick={rememberFocus}
                      >
                        回到第 1 页
                      </Link>
                      <Link className="taxonomy-link" to={indexPath} onClick={returnToIndex}>
                        {isTags ? '全部标签' : '全部分类'}
                      </Link>
                    </>
                  )}
                />
              )}

              {emptyFiltered && (
                <TaxonomyFolioState
                  code="0"
                  title={shown.postType === 'note' ? '这个标签下还没有随记' : '这个标签下还没有文章'}
                  description={`目前收录的都是${shown.postType === 'note' ? '文章' : '随记'}，切回「全部」就能看到。`}
                  actions={(
                    <>
                      <Link
                        className="taxonomy-btn-solid"
                        to={detailHref(kind, slug)}
                        state={indexOrigin}
                        onClick={rememberFocus}
                      >
                        查看全部 {visiblePostCount} 条
                      </Link>
                      <Link className="taxonomy-link" to="/tags" onClick={returnToIndex}>
                        全部标签
                      </Link>
                    </>
                  )}
                />
              )}

              {posts.length > 0 && !error && !outOfRangePage && (
                <>
                  <ol className="taxonomy-stream">
                    {posts.map((entry, index) => (
                      <li key={`${entry.post_type}-${entry.id}`}>
                        <TaxonomyEntryRow
                          entry={entry}
                          indexNumber={pageOffset + index + 1}
                          showKind={showKindInMeta}
                          singleMode={posts.length === 1}
                          onOpen={rememberEntry}
                          linkState={entryLinkState}
                        />
                      </li>
                    ))}
                  </ol>

                  <TaxonomyPager
                    pagination={pagination}
                    kind={kind}
                    slug={slug}
                    postType={shown.postType}
                    linkState={indexOrigin}
                    goingTo={shown.postType === parsed.postType ? parsed.page : undefined}
                    onKeyboardPage={rememberFocus}
                  />

                  {showPlate && (
                    <SubjectPlate
                      key={`mobile-${plate.photo.public_id}`}
                      plate={plate}
                      className="taxonomy-plate--mobile"
                      onOpen={rememberEntry}
                      linkState={entryLinkState}
                    />
                  )}
                </>
              )}
            </section>
          </div>
        )}

        <TaxonomyColophon onBackToTop={backToTop} />
      </main>
    </div>
  )
}
