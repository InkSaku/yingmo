import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { Header } from '../app/Shell.jsx'
import { readingListLinkState, restoreReadingPosition, saveReadingPosition, scrollToTop, useFocusAfterPending } from '../app/readingPosition.js'
import { cleanPlainExcerpt, clockTime, dayNumber, postTime } from '../data/feedFormat.js'
import { parseArchiveQuery, useArchive } from '../data/useArchive.js'
import { useImage } from '../data/useImage.js'
import { preloadImage } from '../media/imageCache.js'
import { entryDisplayTitle, entryExcerpt } from '../ui/BrowseEntry.jsx'
import { BrowseIndexTabs } from '../ui/BrowseIndexTabs.jsx'
import { FolioMark } from '../ui/FolioMark.jsx'
import { Soft } from '../ui/Soft.jsx'
import { useArrival } from '../ui/useArrival.js'
import { Phrases } from '../ui/Phrases.jsx'
import '../styles/archive.css'

const CHINESE_MONTHS = [
  '', '一月', '二月', '三月', '四月', '五月', '六月',
  '七月', '八月', '九月', '十月', '十一月', '十二月',
]

const CHINESE_DAYS = [
  '', '一日', '二日', '三日', '四日', '五日', '六日', '七日', '八日', '九日', '十日',
  '十一日', '十二日', '十三日', '十四日', '十五日', '十六日', '十七日', '十八日', '十九日', '二十日',
  '二十一日', '二十二日', '二十三日', '二十四日', '二十五日', '二十六日', '二十七日', '二十八日', '二十九日', '三十日', '三十一日',
]

const CHINESE_DIGITS = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九']
const CALENDAR_MONTHS_DESC = [12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1]

function ArchiveFolioState({ tone = 'editorial', code, codeLang, title, description, hint = '', actions = null }) {
  const isError = tone === 'error'
  return (
    <section
      className="archive-folio-state"
      data-tone={tone}
      role={isError ? 'alert' : 'status'}
      aria-live={isError ? 'assertive' : 'polite'}
    >
      {code && <p className="archive-folio-code" lang={codeLang}>{code}</p>}
      <h2 className="archive-folio-title">{title}</h2>
      {description && <p className="archive-folio-desc">{description}</p>}
      {hint && <p className="archive-folio-hint">{hint}</p>}
      {actions && <div className="archive-folio-actions">{actions}</div>}
      <div className="archive-folio-seal" aria-hidden="true">
        <span className="archive-folio-rule" />
        <FolioMark className="archive-diamond-ornament" />
      </div>
    </section>
  )
}

const pad2 = (value) => String(value).padStart(2, '0')

function toChineseNumber(n) {
  if (!Number.isInteger(n) || n <= 0) return String(n)
  if (n < 10) return CHINESE_DIGITS[n]
  if (n === 10) return '十'
  if (n < 20) return `十${CHINESE_DIGITS[n - 10]}`
  if (n < 100) {
    const tens = Math.floor(n / 10)
    const ones = n % 10
    return `${CHINESE_DIGITS[tens]}十${ones ? CHINESE_DIGITS[ones] : ''}`
  }
  return String(n)
}

function toRoman(n) {
  if (!Number.isInteger(n) || n <= 0) return ''
  const table = [
    [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I'],
  ]
  let rest = n
  let out = ''
  for (const [val, sym] of table) {
    while (rest >= val) {
      out += sym
      rest -= val
    }
  }
  return out
}

function chineseDate(month, day) {
  const m = CHINESE_MONTHS[month] || (month ? `${month}月` : '')
  const d = day ? (CHINESE_DAYS[day] || `${day}日`) : ''
  return `${m}${d}` || '时间未记录'
}

// 版记上的标题不按字数截断（会把英文词拦腰切开），交给 CSS 按行收束。
function plainTitle(text) {
  return (text || '').trim()
}

// 超过这个字数的标题在左页大字里降一档字号，配合两行收束。
const LONG_COVER_TITLE = 18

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

function monthSpanLabel(yearFacet) {
  const months = yearFacet?.months ?? []
  if (!months.length) return ''
  const newest = months[0].month
  const oldest = months[months.length - 1].month
  if (newest === oldest) return CHINESE_MONTHS[newest] || `${newest}月`
  return `${CHINESE_MONTHS[oldest] || `${oldest}月`}至${CHINESE_MONTHS[newest] || `${newest}月`}`
}

function buildPageSlots(page, totalPages) {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, idx) => idx + 1)
  }
  const set = new Set([1, totalPages, page - 1, page, page + 1].filter((p) => p >= 1 && p <= totalPages))
  const sorted = [...set].sort((a, b) => a - b)
  const slots = []
  for (let i = 0; i < sorted.length; i += 1) {
    if (i > 0 && sorted[i] - sorted[i - 1] > 1) slots.push('gap')
    slots.push(sorted[i])
  }
  return slots
}

function segmentVolumeUnits(items) {
  const units = []
  let articleIdx = 0
  for (const item of items) {
    if (item.post_type === 'note') {
      const last = units[units.length - 1]
      if (last && last.kind === 'notes') last.items.push(item)
      else units.push({ kind: 'notes', items: [item] })
    } else {
      articleIdx += 1
      units.push({ kind: 'article', item, index: articleIdx })
    }
  }
  return units
}

function prefersReducedMotion() {
  return typeof window !== 'undefined' && (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false)
}

function ArchiveCoverPlate({ photoPath, alt, still }) {
  const loaded = useImage(photoPath)
  const resolvedUrl = loaded?.path === photoPath && loaded.url ? loaded.url : null
  const [stage, setStage] = useState({
    active: null,
    pending: null,
    a: { url: null, alt: '' },
    b: { url: null, alt: '' },
  })
  const imgRefs = useRef({ a: null, b: null })
  const rafRef = useRef(0)

  useEffect(() => {
    window.cancelAnimationFrame(rafRef.current)
    if (!photoPath || loaded?.failed) {
      setStage((prev) => (prev.active === null && prev.pending === null ? prev : { ...prev, active: null, pending: null }))
      return undefined
    }
    if (!resolvedUrl) return undefined

    setStage((prev) => {
      if (prev.active && prev[prev.active]?.url === resolvedUrl) {
        const cur = prev[prev.active]
        if (prev.pending === null && cur.alt === alt) return prev
        return { ...prev, pending: null, [prev.active]: { url: resolvedUrl, alt } }
      }
      const nextSlot = prev.active === 'a' ? 'b' : 'a'
      return {
        ...prev,
        pending: { slot: nextSlot, url: resolvedUrl },
        [nextSlot]: { url: resolvedUrl, alt },
      }
    })
    return () => window.cancelAnimationFrame(rafRef.current)
  }, [photoPath, resolvedUrl, alt, loaded?.failed])

  const commitSlot = useCallback((slot, url) => {
    window.cancelAnimationFrame(rafRef.current)
    rafRef.current = window.requestAnimationFrame(() => {
      setStage((prev) => {
        if (!prev.pending || prev.pending.slot !== slot || prev.pending.url !== url) return prev
        return { ...prev, active: slot, pending: null }
      })
    })
  }, [])

  useEffect(() => {
    const pending = stage.pending
    if (!pending) return undefined
    const img = imgRefs.current[pending.slot]
    if (img && img.complete && img.naturalWidth > 0) {
      commitSlot(pending.slot, pending.url)
    }
    return () => window.cancelAnimationFrame(rafRef.current)
  }, [stage.pending, commitSlot])

  return (
    <div className="archive-cover-media latent" data-has-photo={stage.active ? 'true' : 'false'}
      data-ready={stage.active || (still && !photoPath) || undefined} data-failed={loaded?.failed || undefined}>
      {['a', 'b'].map((slot) => {
        const data = stage[slot]
        if (!data.url) return null
        return (
          <img
            key={slot}
            ref={(el) => { imgRefs.current[slot] = el }}
            className={`archive-cover-img${stage.active === slot ? ' is-visible' : ''}`}
            src={data.url}
            alt={stage.active === slot ? data.alt : ''}
            aria-hidden={stage.active === slot ? undefined : true}
            onLoad={() => commitSlot(slot, data.url)}
          />
        )
      })}
    </div>
  )
}

function plateImagePath(plate) {
  return plate?.photo?.display_path || plate?.photo?.read_path || null
}

function ArchiveInsetPlate({ plate, year, onOpen, onPreview, linkState }) {
  const photo = plate.photo
  const photoPath = plateImagePath(plate)
  const loaded = useImage(photoPath)
  const src = loaded?.path === photoPath ? loaded.url : null
  const dateTag = plate.month && plate.day ? `${pad2(plate.month)}.${pad2(plate.day)}` : ''
  const tagText = [dateTag, plate.location || plainTitle(plate.title)].filter(Boolean).join(' · ')

  return (
    <Link
      className="archive-inset-link"
      to={plate.url}
      state={linkState}
      data-entry-id={plate.entry_id}
      data-kind={plate.post_type}
      data-year={year}
      aria-label={`打开这张照片所在的记录：${plate.title || tagText || `${year}年的照片`}`}
      onClick={onOpen}
      onMouseEnter={() => onPreview({ postId: plate.entry_id, postType: plate.post_type, plate, year })}
      onFocus={() => onPreview({ postId: plate.entry_id, postType: plate.post_type, plate, year })}
    >
      {src ? (
        <img
          src={src}
          alt={photo?.alt_text || plate.title || `${year}年的照片`}
          data-fresh={loaded.cached ? undefined : ''}
          width={photo?.width || undefined}
          height={photo?.height || undefined}
        />
      ) : (
        <span className="archive-inset-wait latent" data-failed={loaded?.failed || undefined} aria-hidden="true" />
      )}
      {tagText && <span className="archive-inset-tag" aria-hidden="true">{tagText}</span>}
    </Link>
  )
}

const WAITING_ENTRIES = [11, 16, 8, 14, 10, 18]

// 归档在路上（D-201）：卷首和目录照真实的排法先虚着排好。
function ArchiveSkeleton() {
  return (
    <div className="wait-skel archive-volumes" aria-hidden="true">
      <div className="archive-volume">
        <p className="archive-vol-heading">
          <span className="archive-vol-year"><Soft chars={2} /></span>
          <span className="archive-vol-span"><Soft chars={7} turn={1} /></span>
        </p>
        {WAITING_ENTRIES.map((chars, index) => (
          <div key={index} className="archive-entry">
            <span className="archive-entry-meta"><Soft chars={8} turn={index + 1} /></span>
            <span className="archive-entry-row">
              <span className="archive-entry-num">{pad2(index + 1)}<span className="archive-entry-slash">/</span></span>
              <span className="archive-entry-title"><Soft chars={chars} turn={index + 2} /></span>
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}

export default function ArchivePage() {
  const rootRef = useRef(null)
  const coverRef = useRef(null)
  const listRef = useRef(null)
  const titleRef = useRef(null)
  const { search } = useLocation()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const query = useMemo(() => parseArchiveQuery(searchParams), [searchParams])
  const [savedPosition] = useState(() => window.history.state?.yingmoArchive)
  const pendingReturn = useRef(savedPosition?.search === search ? savedPosition : null)
  const linkState = readingListLinkState('/archive', search)

  const archive = useArchive({
    year: query.year,
    month: query.month,
    page: query.page,
    enabled: query.valid,
  })
  const { items, yearGroups, years, totalAll, yearPlates, pagination, loading, switching, error, retry } = archive
  // 换范围时上一份还留在屏上：页签和月份跟着新的范围走，目录、页码和封面等新的一份到了再换（D-201）。
  const shown = switching ? archive.scope : query
  const [shownSearch, setShownSearch] = useState(search)
  if (!switching && shownSearch !== search) setShownSearch(search)
  const rememberFocus = useFocusAfterPending(loading || switching, titleRef)
  const waiting = query.valid && loading
  const arrived = useArrival(waiting)

  const [scrolledYear, setScrolledYear] = useState(null)
  const [hoveredPreview, setHoveredPreview] = useState(null)
  const [headerScrolled, setHeaderScrolled] = useState(false)
  const [pastCover, setPastCover] = useState(false)

  // 查询变更时重置悬停预览与滚动年份，防止残留上一筛选上下文。
  const [prevSearch, setPrevSearch] = useState(search)
  if (prevSearch !== search) {
    setPrevSearch(search)
    if (hoveredPreview !== null) setHoveredPreview(null)
    if (scrolledYear !== null) setScrolledYear(null)
  }

  useLayoutEffect(() => {
    if (!pendingReturn.current) {
      window.scrollTo({ top: 0, behavior: 'instant' })
    }
  }, [shownSearch])

  useLayoutEffect(() => {
    const saved = pendingReturn.current
    if (!saved || loading || switching || error) return
    pendingReturn.current = null
    const target = listRef.current?.querySelector(`[data-entry-id="${saved.entryId}"][data-kind="${saved.kind}"]`)
    if (target) restoreReadingPosition(target, saved.offset)
    else titleRef.current?.focus({ preventScroll: true })
  }, [loading, switching, error])

  // 预取各年度首张实拍图版，滚动跨卷切图瞬间呈现。
  useEffect(() => {
    const yearKeys = Object.keys(yearPlates || {})
    for (const y of yearKeys.slice(0, 4)) {
      const path = plateImagePath(yearPlates[y]?.[0])
      if (path) preloadImage(path)
    }
  }, [yearPlates])

  // 滚动联动顶栏纸纱与移动端滚过顶部实拍封面切换浅纸色。
  useEffect(() => {
    function syncScroll() {
      const y = window.scrollY
      setHeaderScrolled(y > 24)
      if (window.innerWidth <= 980) {
        const coverHeight = coverRef.current?.offsetHeight || 370
        setPastCover(y > Math.max(120, coverHeight - 56))
      } else {
        setPastCover(false)
      }
    }
    syncScroll()
    window.addEventListener('scroll', syncScroll, { passive: true })
    window.addEventListener('resize', syncScroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', syncScroll)
      window.removeEventListener('resize', syncScroll)
    }
  }, [])

  // 滚动监听右侧年度卷，自动同步左侧摄影图版与卷次刻度针。
  useEffect(() => {
    if (typeof window === 'undefined' || !('IntersectionObserver' in window) || yearGroups.length <= 1) {
      return undefined
    }
    const container = listRef.current
    if (!container) return undefined
    const sections = container.querySelectorAll('.archive-volume[data-vol-year]')
    if (sections.length <= 1) return undefined

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)
        const topYear = Number(visible[0]?.target?.dataset?.volYear)
        if (topYear) setScrolledYear(topYear)
      },
      { rootMargin: '-22% 0px -58% 0px', threshold: 0 },
    )
    sections.forEach((section) => observer.observe(section))
    return () => observer.disconnect()
  }, [yearGroups])

  function rememberEntry(event) {
    const entry = event.currentTarget
    saveReadingPosition(event, 'yingmoArchive', {
      search,
      entryId: entry.dataset.entryId,
      kind: entry.dataset.kind,
      offset: entry.getBoundingClientRect().top,
    })
  }

  const yearFacetMap = useMemo(() => {
    const map = new Map()
    years.forEach((entry, idx) => {
      const volumeOrder = years.length - idx
      map.set(entry.year, {
        ...entry,
        volumeOrder,
        issueCode: `/${pad2(volumeOrder)}`,
        volumeLabel: `卷${toChineseNumber(volumeOrder)}`,
        roman: toRoman(volumeOrder),
        span: monthSpanLabel(entry),
      })
    })
    return map
  }, [years])

  const activeYearEntry = useMemo(
    () => (shown.year !== null ? yearFacetMap.get(shown.year) ?? null : null),
    [yearFacetMap, shown.year],
  )

  const monthCountMap = useMemo(() => {
    const map = new Map()
    for (const facet of activeYearEntry?.months ?? []) {
      map.set(facet.month, facet.count)
    }
    return map
  }, [activeYearEntry])

  const yearSpan = useMemo(() => {
    if (!years.length) return ''
    const newest = years[0].year
    const oldest = years[years.length - 1].year
    return newest === oldest ? String(newest) : `${oldest}—${newest}`
  }, [years])

  const itemByKey = useMemo(() => {
    const map = new Map()
    for (const item of items) {
      map.set(`${item.post_type}-${item.id}`, item)
    }
    return map
  }, [items])

  const defaultVolumeYear = useMemo(() => {
    if (scrolledYear && yearGroups.some((g) => g.year === scrolledYear)) return scrolledYear
    if (yearGroups[0]?.year) return yearGroups[0].year
    if (shown.year !== null) return shown.year
    return years[0]?.year ?? null
  }, [scrolledYear, yearGroups, shown.year, years])

  const activeVolumeYear = hoveredPreview?.year ?? defaultVolumeYear

  const handleEntryPreview = useCallback((payload) => {
    setHoveredPreview(payload)
  }, [])

  const clearEntryPreview = useCallback(() => {
    setHoveredPreview(null)
  }, [])

  const handleListBlur = useCallback((event) => {
    if (!listRef.current?.contains(event.relatedTarget)) {
      setHoveredPreview(null)
    }
  }, [])

  const handleVolumeTickClick = useCallback((targetYear) => {
    const targetEl = document.getElementById(`vol-${targetYear}`)
    if (targetEl) {
      setHoveredPreview(null)
      setScrolledYear(targetYear)
      targetEl.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' })
      return
    }
    void navigate(archiveHref({ year: targetYear }))
  }, [navigate])

  // 计算左半屏当前应当呈现的图版与文字版记。
  const coverModel = useMemo(() => {
    const fallbackStamp = yearSpan || (defaultVolumeYear ? String(defaultVolumeYear) : '映墨')
    const baseYear = hoveredPreview?.year ?? defaultVolumeYear
    const yearInfo = baseYear ? yearFacetMap.get(baseYear) : null
    const platesForYear = baseYear ? (yearPlates[String(baseYear)] ?? []) : []
    const volumeCoverPlate = platesForYear[0] ?? null

    if (hoveredPreview) {
      const entry = hoveredPreview.entry
        ?? itemByKey.get(`${hoveredPreview.postType}-${hoveredPreview.postId}`)
        ?? null

      if (entry) {
        const time = postTime(entry)
        const dayStr = dayNumber(time)
        const dayInt = dayStr ? Number(dayStr) : 0
        const hm = entry.post_type === 'note' ? clockTime(time) : ''
        const titleInfo = entryDisplayTitle(entry, time)
        const excerpt = entryExcerpt(entry, titleInfo) || cleanPlainExcerpt(entry.content_excerpt) || titleInfo.text
        const shortTitle = plainTitle(entry.title) || (entry.post_type === 'note' ? '随记' : '没有标题的文章')
        const subMeta = [
          entry.category?.name,
          entry.show_location ? entry.location : '',
        ].filter(Boolean).join(' · ') || (entry.post_type === 'note' ? '随记' : '文章')

        return {
          photoPath: entry.photo?.display_path || plateImagePath(hoveredPreview.plate) || plateImagePath(volumeCoverPlate) || null,
          photoAlt: entry.photo?.alt_text || entry.title || volumeCoverPlate?.title || `${entry.year}年的照片`,
          issue: dayStr ? `${pad2(entry.month)}/${dayStr}` : pad2(entry.month),
          display: shortTitle,
          isCn: true,
          excerpt,
          metaLine1: subMeta,
          metaLine2: `${chineseDate(entry.month, dayInt)}${hm ? ` · ${hm}` : ''}`,
          stamp: String(entry.year),
        }
      }

      if (hoveredPreview.plate) {
        const plate = hoveredPreview.plate
        return {
          photoPath: plateImagePath(plate) || plateImagePath(volumeCoverPlate) || null,
          photoAlt: plate.photo?.alt_text || plate.title || `${baseYear}年的照片`,
          issue: plate.month && plate.day ? `${pad2(plate.month)}/${pad2(plate.day)}` : (yearInfo?.issueCode || '—'),
          display: plainTitle(plate.title) || '照片',
          isCn: true,
          excerpt: plate.location ? `摄于 ${plate.location}` : '',
          metaLine1: plate.location || '照片',
          metaLine2: plate.month && plate.day ? chineseDate(plate.month, plate.day) : '',
          stamp: String(baseYear || ''),
        }
      }
    }

    if (baseYear && yearInfo) {
      const leadItem = items.find((i) => i.year === baseYear) ?? items[0] ?? null
      const leadTitleInfo = leadItem ? entryDisplayTitle(leadItem, postTime(leadItem)) : null
      const leadExcerpt = leadItem
        ? (entryExcerpt(leadItem, leadTitleInfo) || cleanPlainExcerpt(leadItem.content_excerpt) || leadTitleInfo?.text || '')
        : `这一年写了 ${yearInfo.total} 篇。`

      const plateLabel = volumeCoverPlate
        ? (volumeCoverPlate.location || plainTitle(volumeCoverPlate.title) || `${baseYear} 年`)
        : `${baseYear} 年`

      const countLine = shown.year === baseYear && shown.month !== null
        ? `${CHINESE_MONTHS[shown.month]} · ${pagination.total} 篇`
        : `${yearInfo.span ? `${yearInfo.span} · ` : ''}共 ${yearInfo.total} 篇`

      return {
        photoPath: plateImagePath(volumeCoverPlate) || null,
        photoAlt: volumeCoverPlate?.photo?.alt_text || volumeCoverPlate?.title || `${baseYear}年的照片`,
        issue: yearInfo.issueCode,
        display: String(baseYear),
        isCn: false,
        excerpt: leadExcerpt,
        metaLine1: plateLabel,
        metaLine2: countLine,
        stamp: fallbackStamp,
      }
    }

    if (query.valid && !loading && !error && shown.year !== null && !yearInfo) {
      return {
        photoPath: null,
        photoAlt: '',
        issue: '/—',
        display: String(shown.year),
        isCn: false,
        excerpt: `${scopeLabel(shown.year, shown.month)}没有记录。`,
        metaLine1: '',
        metaLine2: totalAll > 0 ? `全部共 ${totalAll} 篇` : '',
        stamp: fallbackStamp,
      }
    }

    return {
      photoPath: null,
      photoAlt: '',
      issue: '/—',
      display: '归档',
      isCn: true,
      excerpt: '文章和随记按时间排在这里。',
      metaLine1: '全部',
      metaLine2: totalAll > 0 ? `共 ${totalAll} 篇` : '',
      stamp: fallbackStamp,
    }
  }, [hoveredPreview, defaultVolumeYear, yearFacetMap, yearPlates, itemByKey, items, yearSpan, query.valid, shown.year, shown.month, pagination.total, loading, error, totalAll])

  const outOfRangePage = query.valid && !loading && !error && shown.page > Math.max(1, pagination.total_pages)
  const emptyForFilter = query.valid && !loading && !error && !outOfRangePage && pagination.total === 0
  const showNormalList = query.valid && !error && !outOfRangePage && !emptyForFilter && yearGroups.length > 0
  const showPagination = query.valid && !loading && !error && !outOfRangePage && !emptyForFilter

  // 刚点的月份和页码先亮起来，不等目录换好。
  const currentMonth = query.year === shown.year ? query.month : shown.month
  const currentPage = query.year === shown.year && query.month === shown.month ? query.page : pagination.page

  // 左顶栏卷次刻度针（多于 1 年时显示最近 5 卷）。
  const volTicks = years.length > 1 ? (
    <nav className="archive-vol-ticks" aria-label="按年份跳转">
      {years.slice(0, 5).map((entry) => (
        <button
          key={entry.year}
          type="button"
          className="archive-vol-tick"
          aria-current={activeVolumeYear === entry.year ? 'true' : undefined}
          onClick={() => handleVolumeTickClick(entry.year)}
        >
          ’{String(entry.year).slice(-2)}
        </button>
      ))}
    </nav>
  ) : null

  function renderArticleUnit(entry, index) {
    const time = postTime(entry)
    const dayStr = dayNumber(time)
    const dayInt = dayStr ? Number(dayStr) : 0
    const titleInfo = entryDisplayTitle(entry, time)
    const isLong = titleInfo.text.length > 42
    const metaParts = [chineseDate(entry.month, dayInt)]
    if (entry.category?.name) metaParts.push(entry.category.name)
    if (entry.show_location && entry.location) metaParts.push(entry.location)

    return (
      <Link
        key={`article-${entry.id}`}
        className="archive-entry"
        to={entry.url}
        state={linkState}
        data-entry-id={entry.id}
        data-kind={entry.post_type}
        onClick={rememberEntry}
        onMouseEnter={() => handleEntryPreview({ entry, year: entry.year })}
        onFocus={() => handleEntryPreview({ entry, year: entry.year })}
      >
        <span className="archive-entry-meta">{metaParts.join(' · ')}</span>
        <span className="archive-entry-row">
          <span className="archive-entry-num" aria-hidden="true">
            {pad2(index)}
            <span className="archive-entry-slash">/</span>
          </span>
          <h3
            className="archive-entry-title"
            data-long={isLong || undefined}
            data-fallback={titleInfo.isFallback || undefined}
          >
            <Phrases text={titleInfo.text} />
          </h3>
        </span>
      </Link>
    )
  }

  function renderNotesUnit(notes, blockKey) {
    return (
      <div key={blockKey} className="archive-log-block" aria-label="随记">
        <div className="archive-log-kicker">随记</div>
        {notes.map((note) => {
          const time = postTime(note)
          const dayStr = dayNumber(time) || '—'
          const titleInfo = entryDisplayTitle(note, time)
          const bodyText = note.title || cleanPlainExcerpt(note.content_excerpt) || titleInfo.text
          return (
            <Link
              key={`note-${note.id}`}
              className="archive-log-entry"
              to={note.url}
              state={linkState}
              data-entry-id={note.id}
              data-kind={note.post_type}
              onClick={rememberEntry}
              onMouseEnter={() => handleEntryPreview({ entry: note, year: note.year })}
              onFocus={() => handleEntryPreview({ entry: note, year: note.year })}
            >
              <span className="archive-log-plus" aria-hidden="true">+</span>
              <span className="archive-log-body">{bodyText}</span>
              <time className="archive-log-date" dateTime={time || undefined}>
                {pad2(note.month)}.{dayStr}
              </time>
            </Link>
          )
        })}
        <span className="archive-log-cursor" aria-hidden="true" />
      </div>
    )
  }

  function renderUnit(unit, idx) {
    if (unit.kind === 'notes') {
      return renderNotesUnit(unit.items, `notes-${unit.items[0]?.id ?? idx}`)
    }
    return renderArticleUnit(unit.item, unit.index)
  }

  const pageSlots = showPagination && pagination.total_pages > 1
    ? buildPageSlots(pagination.page, pagination.total_pages)
    : []

  return (
    <div className="paper archive-shell" id="top" ref={rootRef}>
      <Header
        navigation
        variant="split"
        leftExtra={volTicks}
        scrolled={headerScrolled}
        pastCover={pastCover}
        going={switching}
      />

      <main className="archive-spread" id="main" tabIndex={-1} aria-busy={waiting || undefined}>
        {/* 左半页：顶天立地全出血摄影图版（无实拍时退为炭黑纯排印书封） */}
        <aside className="archive-cover" ref={coverRef} aria-label="这一年的照片">
          <ArchiveCoverPlate photoPath={coverModel.photoPath} alt={coverModel.photoAlt} still={!waiting} />
          <div className="archive-cover-scrim" aria-hidden="true" />

          {waiting && !years.length ? (
            <div className="archive-cover-bottom wait-skel" aria-hidden="true">
              <div className="archive-cover-lockup">
                <span className="archive-cover-issue"><Soft chars={2} /></span>
                <div className="archive-cover-display"><Soft chars={2} turn={1} /></div>
              </div>
              <div className="archive-cover-colophon">
                <p className="archive-cover-excerpt"><Soft chars={40} turn={2} /></p>
                <p className="archive-cover-meta"><Soft chars={7} turn={3} /></p>
              </div>
            </div>
          ) : (
          <div className="archive-cover-bottom">
            <div className="archive-cover-lockup">
              <span className="archive-cover-issue">{coverModel.issue}</span>
              <div
                className={`archive-cover-display${coverModel.isCn ? ' is-cn' : ''}`}
                data-long={coverModel.isCn && coverModel.display.length > LONG_COVER_TITLE ? 'true' : undefined}
              >
                <Phrases text={coverModel.display} />
              </div>
            </div>

            <div className="archive-cover-colophon">
              <p className="archive-cover-excerpt">{coverModel.excerpt}</p>
              <p className="archive-cover-meta">
                <span className="archive-cover-meta-line">{coverModel.metaLine1}</span>
                {coverModel.metaLine2 && <span className="archive-cover-meta-line">{coverModel.metaLine2}</span>}
              </p>
              <span className="archive-cover-stamp">{coverModel.stamp}</span>
            </div>
          </div>
          )}
        </aside>

        {/* 右半页：零横线暖纸总目录 + 光学书脊折痕 */}
        <section className="archive-toc" aria-label="归档目录">
          <header className="archive-opening">
            <div className="archive-title-bar">
              <div className="archive-title-group">
                <h1 ref={titleRef} tabIndex={-1} className="archive-h1">归档</h1>
                <BrowseIndexTabs active="archive" className="archive-browse-modes" />
              </div>

              {query.valid && years.length > 0 && (
                <nav className="archive-year-tabs" aria-label="按年份筛选">
                  <Link
                    className="archive-year-tab archive-year-tab--all"
                    to={archiveHref()}
                    aria-current={query.year === null ? 'page' : undefined}
                  >
                    <span className="archive-year-tab-txt">全部</span>
                    <sup className="archive-year-tab-count">{totalAll}</sup>
                  </Link>
                  {years.map((entry) => (
                    <Link
                      key={entry.year}
                      className="archive-year-tab"
                      to={archiveHref({ year: entry.year })}
                      aria-current={query.year === entry.year ? 'page' : undefined}
                    >
                      <span className="archive-year-tab-txt">{entry.year}</span>
                      <sup className="archive-year-tab-count">{entry.total}</sup>
                    </Link>
                  ))}
                </nav>
              )}
            </div>

            {query.valid && shown.year !== null && activeYearEntry && (
              <div className="archive-month-strip">
                <nav className="archive-month-track" aria-label={`${shown.year}年的月份`}>
                  <Link
                    className="archive-month-btn archive-month-btn--all"
                    to={archiveHref({ year: shown.year })}
                    aria-current={currentMonth === null ? 'page' : undefined}
                  >
                    全年
                  </Link>
                  {CALENDAR_MONTHS_DESC.map((month) => {
                    const count = monthCountMap.get(month) || 0
                    const label = pad2(month)
                    if (!count) {
                      return (
                        <span key={month} className="archive-month-btn is-empty" aria-hidden="true">
                          {label}
                        </span>
                      )
                    }
                    const isActive = currentMonth === month
                    return (
                      <Link
                        key={month}
                        className="archive-month-btn"
                        to={archiveHref({ year: shown.year, month })}
                        aria-current={isActive ? 'page' : undefined}
                        title={`${shown.year}年${month}月 · ${count} 篇`}
                        aria-label={`${shown.year}年${month}月，共 ${count} 篇`}
                      >
                        {label}
                      </Link>
                    )
                  })}
                </nav>
                <Link className="archive-month-reset" to={archiveHref()}>
                  查看全部年份
                </Link>
              </div>
            )}
          </header>

          <div
            className="archive-toc-body"
            ref={listRef}
            aria-busy={loading || switching}
            data-arrival={arrived || undefined}
            data-switching={switching || undefined}
            onMouseLeave={clearEntryPreview}
            onBlur={handleListBlur}
          >
            {!query.valid && (
              <ArchiveFolioState
                tone="error"
                code=""
                codeLang="en"
                title="归档筛选参数无法识别。"
                description={query.reason}
                actions={(
                  <Link className="archive-state-btn" to="/archive" onClick={rememberFocus}>
                    回到全部归档
                  </Link>
                )}
              />
            )}

            {waiting && <p className="ps-sr-only" role="status">正在加载归档…</p>}
            {waiting && <ArchiveSkeleton />}

            {query.valid && error && (
              <ArchiveFolioState
                tone="error"
                code=""
                codeLang="en"
                title="归档没加载出来。"
                description="网络好像断了，稍后再试。"
                hint={error.message || ''}
                actions={(
                  <>
                    <button
                      type="button"
                      className="archive-state-btn"
                      onClick={(event) => {
                        rememberFocus(event)
                        retry()
                      }}
                    >
                      重试加载
                    </button>
                    {(query.year !== null || query.page > 1) && (
                      <Link className="archive-state-link" to="/archive" onClick={rememberFocus}>
                        回到全部归档
                      </Link>
                    )}
                  </>
                )}
              />
            )}

            {outOfRangePage && (
              <ArchiveFolioState
                code={`Page ${pad2(shown.page)} / ${pad2(Math.max(1, pagination.total_pages))}`}
                codeLang="en"
                title={`没有这一页，${scopeLabel(shown.year, shown.month)}一共 ${Math.max(1, pagination.total_pages)} 页。`}
                description="回第 1 页看看。"
                actions={(
                  <>
                    <Link
                      className="archive-state-btn"
                      to={archiveHref({ year: shown.year, month: shown.month, page: 1 })}
                      onClick={rememberFocus}
                    >
                      回到第 1 页
                    </Link>
                    {shown.year !== null && (
                      <Link className="archive-state-link" to="/archive" onClick={rememberFocus}>
                        查看全部归档
                      </Link>
                    )}
                  </>
                )}
              />
            )}

            {emptyForFilter && (
              <ArchiveFolioState
                code={
                  shown.year !== null && shown.month !== null
                    ? `${shown.year} · ${pad2(shown.month)}`
                    : shown.year !== null
                      ? String(shown.year)
                      : ''
                }
                codeLang="en"
                title={
                  shown.year !== null && shown.month !== null
                    ? `${shown.year}年${shown.month}月没写东西。`
                    : shown.year !== null
                      ? '这一年没写东西。'
                      : '还没有记录。'
                }
                description={
                  shown.year !== null
                    ? '换个年份看看。'
                    : '写了东西会排在这里。'
                }
                actions={shown.year !== null ? (
                  <>
                    <Link className="archive-state-btn" to="/archive">
                      查看全部归档
                    </Link>
                    {shown.month !== null && activeYearEntry ? (
                      <Link className="archive-state-link" to={archiveHref({ year: shown.year })} onClick={rememberFocus}>
                        查看 {shown.year} 年全年
                      </Link>
                    ) : years[0] ? (
                      <Link className="archive-state-link" to={archiveHref({ year: years[0].year })} onClick={rememberFocus}>
                        去最近的 {years[0].year} 年
                      </Link>
                    ) : null}
                  </>
                ) : null}
              />
            )}

            {showNormalList && (
              <div className="archive-volumes">
                {yearGroups.map((group) => {
                  const info = yearFacetMap.get(group.year)
                  const units = segmentVolumeUnits(group.items)
                  const plates = yearPlates[String(group.year)] ?? []
                  // 若本年有 2 张以上不同实拍，行间方图用第 2 张，避免与左页封面重复。
                  const insetPlate = plates.length > 1 ? plates[1] : (plates[0] ?? null)
                  const spanText = shown.year === group.year && shown.month !== null
                    ? `${CHINESE_MONTHS[shown.month]} · ${group.items.length} 篇`
                    : [info?.volumeLabel, info?.span].filter(Boolean).join(' · ')

                  const hasInsetBand = Boolean(insetPlate && units.length >= 3)
                  const firstUnit = hasInsetBand ? units[0] : null
                  const insetUnits = hasInsetBand
                    ? (units[1].kind === 'notes' ? [units[1]] : units.slice(1, 3))
                    : []
                  const restUnits = hasInsetBand
                    ? (units[1].kind === 'notes' ? units.slice(2) : units.slice(3))
                    : []

                  return (
                    <section
                      key={group.year}
                      className="archive-volume"
                      id={`vol-${group.year}`}
                      data-vol-year={group.year}
                      aria-labelledby={`vol-heading-${group.year}`}
                    >
                      <h2 id={`vol-heading-${group.year}`} className="archive-vol-heading">
                        <span className="archive-vol-year">{group.year}</span>
                        {spanText && <span className="archive-vol-span">{spanText}</span>}
                      </h2>

                      {hasInsetBand ? (
                        <>
                          {renderUnit(firstUnit, 0)}
                          <div className="archive-inset-band">
                            <ArchiveInsetPlate
                              plate={insetPlate}
                              year={group.year}
                              onOpen={rememberEntry}
                              onPreview={handleEntryPreview}
                              linkState={linkState}
                            />
                            <div className="archive-inset-beside">
                              {insetUnits.map((unit, idx) => renderUnit(unit, idx + 1))}
                            </div>
                          </div>
                          {restUnits.map((unit, idx) => renderUnit(unit, idx + 3))}
                        </>
                      ) : (
                        units.map((unit, idx) => renderUnit(unit, idx))
                      )}
                    </section>
                  )
                })}
              </div>
            )}
          </div>

          {/* 书末安静版记尾页（Colophon End-Piece） */}
          <footer className="archive-colophon-end">
            {showPagination && (
              pagination.total_pages > 1 ? (
                <nav className="archive-pager" aria-label="归档分页">
                  {pagination.has_previous ? (
                    <Link
                      className="archive-pager-ctrl"
                      to={archiveHref({ year: shown.year, month: shown.month, page: pagination.page - 1 })}
                      onClick={(event) => { if (event.detail === 0) rememberFocus(event) }}
                    >
                      ← 前一页
                    </Link>
                  ) : (
                    <span className="archive-pager-ctrl is-disabled" aria-disabled="true">← 前一页</span>
                  )}

                  <div className="archive-pager-nums">
                    {pageSlots.map((slot, idx) => (
                      slot === 'gap' ? (
                        <span key={`gap-${idx}`} className="archive-pager-gap" aria-hidden="true">…</span>
                      ) : (
                        <Link
                          key={slot}
                          className="archive-pager-num"
                          to={archiveHref({ year: shown.year, month: shown.month, page: slot })}
                          aria-current={slot === currentPage ? 'page' : undefined}
                          onClick={(event) => { if (event.detail === 0) rememberFocus(event) }}
                        >
                          {pad2(slot)}
                        </Link>
                      )
                    ))}
                  </div>

                  {pagination.has_next ? (
                    <Link
                      className="archive-pager-ctrl"
                      to={archiveHref({ year: shown.year, month: shown.month, page: pagination.page + 1 })}
                      onClick={(event) => { if (event.detail === 0) rememberFocus(event) }}
                    >
                      后一页 →
                    </Link>
                  ) : (
                    <span className="archive-pager-ctrl is-disabled" aria-disabled="true">后一页 →</span>
                  )}
                </nav>
              ) : (
                <div className="archive-pager archive-pager--summary">
                  <span>
                    {shown.year !== null
                      ? `${scopeLabel(shown.year, shown.month)} · 共 ${pagination.total} 篇`
                      : `共 ${pagination.total} 篇`}
                  </span>
                  {yearSpan && <span>{yearSpan}</span>}
                </div>
              )
            )}

            <div className="archive-end-colophon">
              <span>映墨 · 时间为北京时间</span>
              <div className="archive-end-right">
                <button
                  type="button"
                  className="archive-back-top"
                  onClick={() => scrollToTop(titleRef.current)}
                >
                  ↑ 回到顶部
                </button>
                <FolioMark className="archive-diamond-ornament" />
              </div>
            </div>
          </footer>
        </section>
      </main>
    </div>
  )
}
