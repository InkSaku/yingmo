import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import '@fontsource/instrument-serif/latin-400-italic.css'
import { Header } from '../app/Shell.jsx'
import { restoreReadingPosition, saveReadingPosition } from '../app/readingPosition.js'
import { dayNumber, postTime } from '../data/feedFormat.js'
import { parseArchiveQuery, useArchive } from '../data/useArchive.js'
import { useReveal, useSettle } from '../motion/usePaperMotion.js'
import { entryDisplayTitle, entryExcerpt } from '../ui/BrowseEntry.jsx'
import { BrowseIndexTabs } from '../ui/BrowseIndexTabs.jsx'
import { EmptySpread } from '../ui/EmptySpread.jsx'
import { InkArrow } from '../ui/InkArrow.jsx'
import { PageNavigator } from '../ui/PageNavigator.jsx'
import { InkDropSticker } from '../ui/Primitives.jsx'
import { SiteFooter } from '../ui/SiteFooter.jsx'
import '../styles/archive.css'

const DENSITY_STORAGE_KEY = 'yingmo-archive-density'

const CHINESE_MONTHS = [
  '', '一月', '二月', '三月', '四月', '五月', '六月',
  '七月', '八月', '九月', '十月', '十一月', '十二月',
]

const CALENDAR_MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]

function readInitialDensity() {
  try {
    const stored = window.sessionStorage.getItem(DENSITY_STORAGE_KEY)
    return stored === 'detail' ? 'detail' : 'index'
  } catch {
    return 'index'
  }
}

function persistDensity(next) {
  try {
    window.sessionStorage.setItem(DENSITY_STORAGE_KEY, next)
  } catch {
    // 隐私模式或存储受限时静默回退到内存态。
  }
}

function archiveHref({ year = null, month = null, page = 1 } = {}) {
  const params = new URLSearchParams()
  if (year !== null) params.set('year', String(year))
  if (year !== null && month !== null) params.set('month', String(month))
  if (page > 1) params.set('page', String(page))
  const qs = params.toString()
  return qs ? `/archive?${qs}` : '/archive'
}

function scopeLabel(year, month) {
  if (year !== null && month !== null) return `${year}年${month}月`
  if (year !== null) return `${year}年`
  return '全部归档'
}

function ArchiveRow({ entry, density, onOpen }) {
  const time = postTime(entry)
  const isNote = entry.post_type === 'note'
  const titleInfo = entryDisplayTitle(entry, time)
  const excerpt = density === 'detail' ? entryExcerpt(entry, titleInfo) : ''
  const day = dayNumber(time)
  const place = entry.show_location ? [entry.location, entry.mood].filter(Boolean).join(' · ') : ''
  const compactPlace = entry.show_location ? (entry.location || entry.mood || '') : ''
  const longTitle = titleInfo.text.length > 52

  return (
    <Link
      className="archive-row"
      to={entry.url}
      data-entry-id={entry.id}
      data-kind={entry.post_type}
      data-density={density}
      onClick={onOpen}
    >
      <time className="archive-row-day" dateTime={time || undefined}>
        {day ? `${day}日` : '—'}
      </time>

      <div className="archive-row-main">
        <div className="archive-row-mobile-meta" aria-hidden="true">
          <span>{day ? `${day}日` : '时间未记录'}</span>
          <span className="archive-row-dot">·</span>
          <span className={`archive-row-kind${isNote ? ' is-note' : ''}`}>{isNote ? '随记' : '文章'}</span>
          {density === 'index' && compactPlace && (
            <>
              <span className="archive-row-dot">·</span>
              <span className="archive-row-mobile-place">{compactPlace}</span>
            </>
          )}
        </div>

        <h3
          className="archive-row-title"
          data-kind={entry.post_type}
          data-long={longTitle || undefined}
          data-fallback={titleInfo.isFallback || undefined}
        >
          {titleInfo.text}
        </h3>

        {density === 'detail' && excerpt && (
          <p className="archive-row-excerpt">{excerpt}</p>
        )}

        {density === 'detail' && place && (
          <p className="archive-row-place">{place}</p>
        )}
      </div>

      <div className="archive-row-meta">
        {density === 'index' && compactPlace && (
          <span className="archive-row-inline-place" title={place}>{compactPlace}</span>
        )}
        <span className={`archive-row-kind${isNote ? ' is-note' : ''}`}>
          {isNote ? '随记' : '文章'}
        </span>
      </div>

      <span className="archive-row-arrow" aria-hidden="true">→</span>
    </Link>
  )
}

export default function ArchivePage() {
  const root = useRef(null)
  const listRef = useRef(null)
  const titleRef = useRef(null)
  const { search } = useLocation()
  const [searchParams] = useSearchParams()
  const query = useMemo(() => parseArchiveQuery(searchParams), [searchParams])
  const [density, setDensity] = useState(readInitialDensity)
  const [savedPosition] = useState(() => window.history.state?.yingmoArchive)
  const pendingReturn = useRef(savedPosition?.search === search ? savedPosition : null)

  const archive = useArchive({
    year: query.year,
    month: query.month,
    page: query.page,
    enabled: query.valid,
  })
  const { items, groups, years, totalAll, pagination, loading, error, retry } = archive

  useSettle(root)
  useReveal(root)

  useLayoutEffect(() => {
    if (!pendingReturn.current) {
      window.scrollTo({ top: 0, behavior: 'instant' })
    }
  }, [search])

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
    saveReadingPosition(event, 'yingmoArchive', {
      search,
      entryId: entry.dataset.entryId,
      kind: entry.dataset.kind,
      offset: entry.getBoundingClientRect().top,
    })
  }

  function switchDensity(next) {
    setDensity(next)
    persistDensity(next)
  }

  const activeYearEntry = useMemo(
    () => (query.year !== null ? years.find((entry) => entry.year === query.year) ?? null : null),
    [years, query.year],
  )

  const focusedYear = query.year ?? years[0]?.year ?? null
  const focusedYearEntry = useMemo(
    () => (focusedYear !== null ? years.find((entry) => entry.year === focusedYear) ?? null : null),
    [years, focusedYear],
  )

  const maxYearTotal = useMemo(
    () => Math.max(1, ...years.map((entry) => entry.total)),
    [years],
  )

  const monthMapForFocusedYear = useMemo(() => {
    const map = new Map()
    for (const facet of focusedYearEntry?.months ?? []) {
      map.set(facet.month, facet.count)
    }
    return map
  }, [focusedYearEntry])

  const maxMonthCountForFocusedYear = useMemo(
    () => Math.max(1, ...(focusedYearEntry?.months.map((m) => m.count) ?? [1])),
    [focusedYearEntry],
  )

  const mobileMonths = useMemo(() => {
    if (query.year !== null) return activeYearEntry?.months ?? []
    const flattened = []
    for (const yearEntry of years) {
      for (const monthEntry of yearEntry.months) {
        flattened.push(monthEntry)
        if (flattened.length >= 12) return flattened
      }
    }
    return flattened
  }, [query.year, activeYearEntry, years])

  const yearSpan = useMemo(() => {
    if (!years.length) return ''
    const newest = years[0].year
    const oldest = years[years.length - 1].year
    return newest === oldest ? `${newest}` : `${oldest}–${newest}`
  }, [years])

  const hasSidebar = query.valid && years.length > 0
  const isFiltered = query.valid && (query.year !== null || query.month !== null)
  const displayTotal = query.valid && !error
    ? (isFiltered ? pagination.total : totalAll)
    : null

  const outOfRangePage = query.valid && !loading && !error && pagination.total > 0 && items.length === 0 && query.page > 1
  const emptyForFilter = query.valid && !loading && !error && pagination.total === 0
  const isMultiPage = pagination.total_pages > 1

  return (
    <div className="paper" ref={root}>
      <Header navigation />
      <main className="ps-container archive-page" id="main" tabIndex={-1}>
        <header className="archive-head">
          <div className="archive-head-main">
            <p className="archive-kicker">
              Chronicle{yearSpan ? ` · ${yearSpan}` : ''}
            </p>
            <div className="archive-title-row">
              <h1 ref={titleRef} tabIndex={-1} className="archive-title">
                <span>归档</span>
                {displayTotal !== null && (
                  <sup className="archive-title-count" aria-label={`共 ${displayTotal} 条`}>
                    ({displayTotal})
                  </sup>
                )}
              </h1>
              <InkDropSticker className="archive-sticker" tilt="-6deg" />
            </div>
            <p className="archive-subline">
              <span>公开发布的文章与随记，按北京时间排成一份年表。</span>
              {isFiltered && !error && (
                <span className="archive-scope-inline">
                  正在查看 <strong>{scopeLabel(query.year, query.month)}</strong>
                  <Link className="archive-clear-link" to="/archive">返回全部</Link>
                </span>
              )}
            </p>
            <BrowseIndexTabs active="archive" />
          </div>

          {query.valid && (
            <div className="archive-head-controls">
              <div className="wood-seg archive-density-seg" role="group" aria-label="归档视图密度">
                <button
                  type="button"
                  className="wood-seg-btn"
                  aria-pressed={density === 'index'}
                  onClick={() => switchDensity('index')}
                >
                  目录
                </button>
                <button
                  type="button"
                  className="wood-seg-btn"
                  aria-pressed={density === 'detail'}
                  onClick={() => switchDensity('detail')}
                >
                  详览
                </button>
              </div>
            </div>
          )}
        </header>

        {hasSidebar && (
          <nav className="archive-mobile-nav" aria-label="按年月筛选归档">
            <div className="archive-mobile-years" role="group" aria-label="选择年份">
              <Link
                className={`archive-mobile-year${query.year === null ? ' is-active' : ''}`}
                to={archiveHref()}
                aria-current={query.year === null ? 'page' : undefined}
              >
                <span>全部</span>
                <span className="archive-mobile-count">{totalAll}</span>
              </Link>
              {years.map((entry) => (
                <Link
                  key={entry.year}
                  className={`archive-mobile-year${query.year === entry.year ? ' is-active' : ''}`}
                  to={archiveHref({ year: entry.year })}
                  aria-current={query.year === entry.year ? 'page' : undefined}
                >
                  <span>{entry.year}</span>
                  <span className="archive-mobile-count">{entry.total}</span>
                </Link>
              ))}
            </div>

            {mobileMonths.length > 0 && (
              <div
                className="archive-mobile-months"
                role="group"
                aria-label={query.year !== null ? `${query.year}年月份索引` : '按月直达'}
              >
                {query.year !== null && (
                  <Link
                    className={`archive-mobile-month${query.month === null ? ' is-active' : ''}`}
                    to={archiveHref({ year: query.year })}
                    aria-current={query.month === null ? 'page' : undefined}
                  >
                    <span>全年</span>
                    <span className="archive-mobile-mcount">{activeYearEntry?.total ?? pagination.total}</span>
                  </Link>
                )}
                {mobileMonths.map((facet) => {
                  const active = query.year === facet.year && query.month === facet.month
                  const label = query.year !== null
                    ? `${String(facet.month).padStart(2, '0')}月`
                    : `${facet.year}·${String(facet.month).padStart(2, '0')}`
                  return (
                    <Link
                      key={`${facet.year}-${facet.month}`}
                      className={`archive-mobile-month${active ? ' is-active' : ''}`}
                      to={archiveHref({ year: facet.year, month: facet.month })}
                      aria-current={active ? 'page' : undefined}
                    >
                      <span>{label}</span>
                      <span className="archive-mobile-mcount">{facet.count}</span>
                    </Link>
                  )
                })}
              </div>
            )}
          </nav>
        )}

        <div className={`archive-layout${hasSidebar ? '' : ' archive-layout--single'}`}>
          {hasSidebar && (
            <aside className="archive-rail" aria-label="编年索引侧栏">
              <nav className="archive-rail-nav" aria-label="按年月筛选归档">
                <div className="archive-rail-section">
                  <Link
                    className={`archive-rail-all${query.year === null ? ' is-active' : ''}`}
                    to={archiveHref()}
                    aria-current={query.year === null ? 'page' : undefined}
                  >
                    <span>全部归档</span>
                    <span className="archive-rail-num">{totalAll}</span>
                  </Link>
                </div>

                <div className="archive-rail-section">
                  <p className="archive-rail-caption">年份目录</p>
                  <ul className="archive-rail-years">
                    {years.map((entry) => {
                      const isYearSelected = query.year === entry.year
                      const isYearOnly = isYearSelected && query.month === null
                      const isYearParent = isYearSelected && query.month !== null
                      const isExpanded = focusedYear === entry.year
                      const isCompactMonths = entry.months.length > 6
                      const ratio = Math.max(8, Math.round((entry.total / maxYearTotal) * 100))

                      return (
                        <li key={entry.year} className={`archive-rail-year-item${isExpanded ? ' is-expanded' : ''}`}>
                          <Link
                            className={`archive-rail-year-link${isYearOnly ? ' is-active' : ''}${isYearParent ? ' is-parent' : ''}`}
                            to={archiveHref({ year: entry.year })}
                            aria-current={isYearOnly ? 'page' : undefined}
                          >
                            <span className="archive-rail-year-top">
                              <span className="archive-rail-year-label">{entry.year}</span>
                              <span className="archive-rail-num">{entry.total}</span>
                            </span>
                            <span className="archive-rail-meter" aria-hidden="true">
                              <span className="archive-rail-meter-fill" style={{ width: `${ratio}%` }} />
                            </span>
                          </Link>

                          {isExpanded && entry.months.length > 0 && (
                            <ul
                              className={`archive-rail-months${isCompactMonths ? ' is-two-col' : ''}`}
                              aria-label={`${entry.year}年月份`}
                            >
                              {entry.months.map((facet) => {
                                const isMonthActive = query.year === facet.year && query.month === facet.month
                                return (
                                  <li key={`${facet.year}-${facet.month}`}>
                                    <Link
                                      className={`archive-rail-month-link${isMonthActive ? ' is-active' : ''}`}
                                      to={archiveHref({ year: facet.year, month: facet.month })}
                                      aria-current={isMonthActive ? 'page' : undefined}
                                    >
                                      <span>{String(facet.month).padStart(2, '0')}月</span>
                                      <span className="archive-rail-num">{facet.count}</span>
                                    </Link>
                                  </li>
                                )
                              })}
                            </ul>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                </div>

                {focusedYear !== null && (
                  <div className="archive-rail-section archive-rail-strip">
                    <div className="archive-rail-strip-head">
                      <p className="archive-rail-caption">{focusedYear} 年月度印记</p>
                      <span className="archive-rail-strip-stat">
                        {monthMapForFocusedYear.size}/12 月
                      </span>
                    </div>
                    <div className="archive-rail-grid" role="group" aria-label={`${focusedYear}年十二个月分布`}>
                      {CALENDAR_MONTHS.map((m) => {
                        const count = monthMapForFocusedYear.get(m) ?? 0
                        const label = String(m).padStart(2, '0')
                        const isActive = query.year === focusedYear && query.month === m
                        if (count === 0) {
                          return (
                            <span
                              key={m}
                              className="archive-rail-cell is-empty"
                              aria-label={`${focusedYear}年${m}月 无记录`}
                            >
                              {label}
                            </span>
                          )
                        }
                        const barScale = Math.max(0.28, count / maxMonthCountForFocusedYear)
                        return (
                          <Link
                            key={m}
                            className={`archive-rail-cell is-populated${isActive ? ' is-active' : ''}`}
                            to={archiveHref({ year: focusedYear, month: m })}
                            aria-current={isActive ? 'page' : undefined}
                            title={`${focusedYear}年${m}月 · ${count} 条`}
                            aria-label={`${focusedYear}年${m}月，共 ${count} 条`}
                          >
                            <span>{label}</span>
                            <span
                              className="archive-rail-cell-bar"
                              style={{ transform: `scaleX(${barScale.toFixed(2)})` }}
                              aria-hidden="true"
                            />
                          </Link>
                        )
                      })}
                    </div>
                  </div>
                )}
              </nav>
            </aside>
          )}

          <div
            className={`archive-stream${loading && items.length > 0 ? ' is-updating' : ''}`}
            ref={listRef}
            aria-busy={loading}
          >
            {!query.valid && (
              <EmptySpread
                tone="error"
                compact
                eyebrow="Invalid Parameter"
                title="归档筛选参数无法识别。"
                description={query.reason}
                actions={(
                  <Link className="wood-cta" to="/archive">
                    <span>回到全部归档</span>
                    <span className="wood-cta-arrow" aria-hidden="true"><InkArrow size={16} /></span>
                  </Link>
                )}
              />
            )}

            {query.valid && loading && !items.length && (
              <p className="ps-body ps-muted archive-status" role="status">正在翻开归档…</p>
            )}

            {query.valid && error && (
              <EmptySpread
                tone="error"
                compact
                eyebrow="Connection Interrupted"
                title="这一页暂时没连上。"
                description={`归档加载失败：${error.message}`}
                actions={(
                  <>
                    <button type="button" className="wood-tool-btn wood-save-btn" onClick={retry}>再试一次</button>
                    {(query.year !== null || query.page > 1) && (
                      <Link className="empty-spread-link" to="/archive">回到全部归档 →</Link>
                    )}
                  </>
                )}
              />
            )}

            {outOfRangePage && (
              <EmptySpread
                compact
                eyebrow={`Page ${String(query.page).padStart(2, '0')} / ${String(Math.max(1, pagination.total_pages)).padStart(2, '0')} · Out of Range`}
                title={`翻过头了，${scopeLabel(query.year, query.month)}一共只有 ${Math.max(1, pagination.total_pages)} 页。`}
                description="地址栏里的页码超出了当前范围，回到首页就能接着往下翻。"
                actions={(
                  <>
                    <Link className="wood-cta" to={archiveHref({ year: query.year, month: query.month, page: 1 })}>
                      <span>回到第 1 页</span>
                      <span className="wood-cta-arrow" aria-hidden="true"><InkArrow size={16} /></span>
                    </Link>
                    {query.year !== null && (
                      <Link className="empty-spread-link" to="/archive">查看全部归档 →</Link>
                    )}
                  </>
                )}
              />
            )}

            {emptyForFilter && (
              <EmptySpread
                compact
                eyebrow={
                  query.year !== null && query.month !== null
                    ? `${query.year} · ${String(query.month).padStart(2, '0')} · 0 Records`
                    : query.year !== null
                      ? `${query.year} · 0 / 12 Months`
                      : 'Chronicle · Empty'
                }
                title={
                  query.year !== null && query.month !== null
                    ? `${query.year}年${query.month}月还没留下公开字迹。`
                    : query.year !== null
                      ? '这一年还没留下公开字迹。'
                      : '还没有公开发布的文章或随记。'
                }
                description={
                  query.year !== null
                    ? `${scopeLabel(query.year, query.month)}在当前阅读范围内没有公开记录，可以切去有记录的年份继续翻看。`
                    : '等第一篇文章或随记公开后，这里就会按北京时间排起一份年表。'
                }
                actions={query.year !== null ? (
                  <>
                    <Link className="wood-cta" to="/archive">
                      <span>查看全部归档</span>
                      <span className="wood-cta-arrow" aria-hidden="true"><InkArrow size={16} /></span>
                    </Link>
                    {query.month !== null && activeYearEntry ? (
                      <Link className="empty-spread-link" to={archiveHref({ year: query.year })}>
                        查看 {query.year} 年全年 →
                      </Link>
                    ) : years[0] ? (
                      <Link className="empty-spread-link" to={archiveHref({ year: years[0].year })}>
                        去最近的 {years[0].year} 年 →
                      </Link>
                    ) : null}
                  </>
                ) : null}
              />
            )}

            {query.valid && groups.length > 0 && (
              <div className="archive-groups" data-density={density}>
                {groups.map((group, index) => {
                  const isActiveMonth = query.year === group.year && query.month === group.month
                  const monthTwo = String(group.month).padStart(2, '0')
                  const monthZh = CHINESE_MONTHS[group.month] || `${group.month}月`
                  const tallyText = isMultiPage ? `本页 ${group.items.length} 条` : `${group.items.length} 条`

                  return (
                    <section
                      className={`archive-chapter${index > 0 ? ' ps-reveal' : ''}`}
                      key={group.key}
                      aria-labelledby={`archive-${group.key}`}
                    >
                      <div className="archive-chapter-head">
                        <h2 id={`archive-${group.key}`} className="archive-chapter-heading">
                          <Link
                            to={archiveHref({ year: group.year, month: group.month })}
                            aria-current={isActiveMonth ? 'page' : undefined}
                          >
                            <span className="archive-chapter-num">{monthTwo}</span>
                            <span className="archive-chapter-meta">
                              {group.year}年 · {monthZh}
                            </span>
                          </Link>
                        </h2>
                        <span className="archive-chapter-tally">{tallyText}</span>
                      </div>

                      <ul className="archive-rows">
                        {group.items.map((entry) => (
                          <li key={`${entry.post_type}-${entry.id}`} className="archive-row-item">
                            <ArchiveRow entry={entry} density={density} onOpen={rememberEntry} />
                          </li>
                        ))}
                      </ul>
                    </section>
                  )
                })}
              </div>
            )}

            {query.valid && !error && !emptyForFilter && (
              <PageNavigator
                page={pagination.page}
                totalPages={pagination.total_pages}
                total={pagination.total}
                hasNext={pagination.has_next}
                hasPrevious={pagination.has_previous}
                disabled={loading}
                label="归档分页"
                pageHref={(nextPage) => archiveHref({ year: query.year, month: query.month, page: nextPage })}
              />
            )}
          </div>
        </div>

        <SiteFooter />
      </main>
    </div>
  )
}
