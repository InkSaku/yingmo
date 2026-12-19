import { Fragment, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { MAX_SEARCH_LENGTH } from '../api/search.js'
import { Header } from '../app/Shell.jsx'
import { readingListLinkState, restoreReadingPosition, saveReadingPosition, scrollToTop, useFocusAfterPending } from '../app/readingPosition.js'
import { chineseMonthDayLabel, postTime } from '../data/feedFormat.js'
import { parsePositiveInt } from '../data/useArchive.js'
import { searchQueryLength, suggestionQuery, useSearchResults, useSearchSuggestions } from '../data/useSearch.js'
import { useTaxonomyIndex } from '../data/useTaxonomy.js'
import { entryDisplayTitle, entryExcerpt } from '../ui/BrowseEntry.jsx'
import { FolioMark } from '../ui/FolioMark.jsx'
import { SearchArt } from '../ui/SearchArt.jsx'
import { searchEmptyArt } from '../ui/searchArt/empty.js'
import { searchErrorArt } from '../ui/searchArt/error.js'
import { searchIdleArt } from '../ui/searchArt/idle.js'
import { Soft } from '../ui/Soft.jsx'
import { useArrival } from '../ui/useArrival.js'
import '../styles/search.css'

const TOP_TAG_COUNT = 6
const TAG_ROWS_KEY = 'yingmo:search-tag-rows'

// 标签还没取到时先占几格：按这台设备上次显示的个数，第一次打开按最多的算（D-185）。
function savedTagRows() {
  try {
    const saved = localStorage.getItem(TAG_ROWS_KEY)
    const rows = Number(saved)
    return saved !== null && Number.isInteger(rows) && rows >= 0 && rows <= TOP_TAG_COUNT ? rows : TOP_TAG_COUNT
  } catch {
    return TOP_TAG_COUNT
  }
}

const SITE_ROUTES = [
  { to: '/archive', name: '归档', desc: '按年月看' },
  { to: '/categories', name: '分类', desc: '按主题看文章' },
  { to: '/tags', name: '标签', desc: '按拼音找' },
  { to: '/album', name: '相册', desc: '平时拍的照片' },
]

const pad2 = (value) => String(value).padStart(2, '0')

function searchHref({ q = '', page = 1 } = {}) {
  const params = new URLSearchParams()
  if (q) params.set('q', q)
  if (q && page > 1) params.set('page', String(page))
  const qs = params.toString()
  return qs ? `/search?${qs}` : '/search'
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

function syncFacetFade(rail) {
  if (!rail) return
  const maxScroll = rail.scrollWidth - rail.clientWidth
  if (maxScroll <= 2) {
    rail.removeAttribute('data-fade-start')
    rail.removeAttribute('data-fade-end')
    return
  }
  if (rail.scrollLeft > 4) rail.setAttribute('data-fade-start', 'true')
  else rail.removeAttribute('data-fade-start')
  if (rail.scrollLeft < maxScroll - 4) rail.setAttribute('data-fade-end', 'true')
  else rail.removeAttribute('data-fade-end')
}

/**
 * 纯 React 字面高亮：不走正则也不拼 HTML，确保特殊字符严格按原文匹配且零 XSS。
 */
function HighlightText({ text, query }) {
  if (!text) return null
  const needle = (query || '').trim()
  if (!needle) return text
  const lowerText = text.toLowerCase()
  const lowerNeedle = needle.toLowerCase()
  const parts = []
  let cursor = 0
  let matchAt = lowerText.indexOf(lowerNeedle, cursor)
  let key = 0

  while (matchAt !== -1) {
    if (matchAt > cursor) {
      parts.push(<Fragment key={key++}>{text.slice(cursor, matchAt)}</Fragment>)
    }
    const end = matchAt + needle.length
    parts.push(
      <mark key={key++} className="search-hit">
        {text.slice(matchAt, end)}
      </mark>,
    )
    cursor = end
    matchAt = lowerText.indexOf(lowerNeedle, cursor)
  }

  if (cursor === 0) return text
  if (cursor < text.length) {
    parts.push(<Fragment key={key}>{text.slice(cursor)}</Fragment>)
  }
  return parts
}

function SearchLensIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" aria-hidden="true">
      <circle cx="8" cy="8" r="5.5" />
      <path d="M12.2 12.2L16 16" />
    </svg>
  )
}

function SearchResultRow({ entry, indexNumber, query, onOpen, linkState }) {
  const time = postTime(entry)
  const isNote = entry.post_type === 'note'
  const titleInfo = entryDisplayTitle(entry, time)
  const excerpt = entryExcerpt(entry, titleInfo)
  // 命中在正文里时，换成命中的那一句和所在小节（D-143）；无题随记的首行已经当了标题，不再重复。
  const hit = entry.search_hit
  const hitLine = hit?.text?.replace(/^…|…$/g, '')
  const showHit = Boolean(hitLine) && !(titleInfo.isFallback && titleInfo.text.includes(hitLine))
  const dateText = chineseMonthDayLabel(time)
  const place = entry.show_location ? [entry.location, entry.mood].filter(Boolean).join(' · ') : ''
  const longTitle = searchQueryLength(titleInfo.text) > 42
  const metaParts = [dateText, entry.category?.name || (isNote ? '随记' : '文章')]
  if (place) metaParts.push(place)

  return (
    <Link
      className="search-row"
      to={entry.url}
      state={showHit ? { ...linkState, searchHit: query } : linkState}
      aria-label={`${isNote ? '随记' : '文章'} ${titleInfo.text} · ${dateText}${showHit && hit.section ? ` · 命中在「${hit.section}」` : ''}`}
      data-entry-id={entry.id}
      data-kind={entry.post_type}
      onClick={onOpen}
    >
      <span className="search-row-lead" aria-hidden="true">
        {pad2(indexNumber)}
        <span className="search-row-slash">/</span>
      </span>

      <div className="search-row-main">
        <p className="search-row-meta">
          {metaParts.map((part, idx) => (
            <Fragment key={`${idx}-${part}`}>
              {idx > 0 && <span className="search-row-meta-sep" aria-hidden="true">·</span>}
              {idx === 0 ? <time dateTime={time || undefined}>{part}</time> : <span>{part}</span>}
            </Fragment>
          ))}
        </p>

        <h3
          className="search-row-title"
          data-kind={entry.post_type}
          data-long={longTitle || undefined}
          data-fallback={titleInfo.isFallback || undefined}
        >
          {isNote && <span className="search-row-note-plus" aria-hidden="true">+</span>}
          <HighlightText text={titleInfo.text} query={query} />
        </h3>

        {showHit && hit.section && (
          <p className="search-row-section"><span aria-hidden="true">§</span>{hit.section}</p>
        )}
        {(showHit || excerpt) && (
          <p className="search-row-excerpt">
            <HighlightText text={showHit ? hit.text : excerpt} query={query} />
          </p>
        )}
      </div>
    </Link>
  )
}

const WAITING_ROWS = [[12, 48], [9, 42], [15, 52], [11, 38]]

function SearchSkeleton({ query }) {
  return (
    <>
      <span className="ps-sr-only" role="status" aria-live="polite">{query ? `正在检索「${query}」…` : '正在检索…'}</span>
      <div className="wait-skel search-results-layout" aria-hidden="true">
        <div className="search-results-main">
          <div className="search-results-summary">
            <p className="search-results-count">{query && <>关于 <span className="search-results-query">「{query}」</span> </>}<Soft chars={4} /></p>
          </div>
          <ol className="search-list">
            {WAITING_ROWS.map(([title, excerpt], index) => (
              <li key={index}>
                <div className="search-row">
                  <span className="search-row-lead">{pad2(index + 1)}<span className="search-row-slash">/</span></span>
                  <div className="search-row-main">
                    <p className="search-row-meta"><Soft chars={9} turn={index * 2 + 1} /></p>
                    <p className="search-row-title"><Soft chars={title} turn={index * 2 + 1} /></p>
                    <p className="search-row-excerpt"><Soft chars={excerpt} turn={index * 2 + 2} /></p>
                  </div>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </>
  )
}

function SearchFolioState({ tone = 'editorial', code, title, description, actions }) {
  const isError = tone === 'error'
  return (
    <section
      className="search-folio-state"
      data-tone={tone}
      role={isError ? 'alert' : 'status'}
      aria-live={isError ? 'assertive' : 'polite'}
    >
      {code && <p className="search-folio-code" aria-hidden="true">{code}</p>}
      <h2 className="search-state-heading">{title}</h2>
      {description && <p className="search-state-desc">{description}</p>}
      {actions && <div className="search-state-actions">{actions}</div>}
      <div className="search-folio-seal" aria-hidden="true">
        <span className="search-folio-rule" />
        <FolioMark />
      </div>
    </section>
  )
}

function SearchAside({ categoryFacets, tagFacets }) {
  const hasFacets = categoryFacets.length > 0 || tagFacets.length > 0
  if (!hasFacets) {
    return (
      <aside className="search-results-aside" aria-label="其他浏览入口">
        <section>
          <h2 className="search-aside-title">也可以这样翻</h2>
          <ul className="search-aside-list">
            {SITE_ROUTES.map((item) => (
              <li key={item.to}>
                <Link className="search-aside-row" to={item.to}>
                  <span className="search-aside-name">{item.name}</span>
                  <span className="search-aside-count" aria-hidden="true">→</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </aside>
    )
  }

  return (
    <aside className="search-results-aside" aria-label="命中主题">
      {categoryFacets.length > 0 && (
        <section>
          <h2 className="search-aside-title">相关分类</h2>
          <ul className="search-aside-list">
            {categoryFacets.map((item) => (
              <li key={`cat-${item.id}`}>
                <Link className="search-aside-row" to={`/categories/${encodeURIComponent(item.slug)}`}>
                  <span className="search-aside-name">{item.name}</span>
                  <span className="search-aside-count">{item.count} 篇</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {tagFacets.length > 0 && (
        <section>
          <h2 className="search-aside-title">相关标签</h2>
          <ul className="search-aside-list">
            {tagFacets.map((item) => (
              <li key={`tag-${item.id}`}>
                <Link className="search-aside-row" to={`/tags/${encodeURIComponent(item.slug)}`}>
                  <span className="search-aside-name">
                    <span className="search-aside-prefix" aria-hidden="true">#</span>
                    {item.name}
                  </span>
                  <span className="search-aside-count">{item.count}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </aside>
  )
}

function SearchPager({ pagination, query, goingTo = pagination.page, onKeyboardPage }) {
  const { page, total_pages: totalPages, has_previous: hasPrevious, has_next: hasNext } = pagination
  if (totalPages <= 1 || page < 1 || page > totalPages) return null
  const slots = buildPageSlots(page, totalPages)

  return (
    <nav className="search-pager" aria-label="搜索结果分页">
      {hasPrevious && page > 1 ? (
        <Link
          className="search-pager-ctrl"
          to={searchHref({ q: query, page: page - 1 })}
          onClick={(event) => { if (event.detail === 0) onKeyboardPage(event) }}
        >
          ← 上一页
        </Link>
      ) : (
        <span className="search-pager-ctrl is-disabled" aria-disabled="true">← 上一页</span>
      )}

      <div className="search-pager-nums" role="group" aria-label={`共 ${totalPages} 页，当前第 ${page} 页`}>
        {slots.map((slot) => {
          if (typeof slot === 'string') {
            return <span key={slot} className="search-pager-gap" aria-hidden="true">…</span>
          }
          if (slot === page) {
            return (
              <span key={slot} className="search-pager-num" aria-current={goingTo === page ? 'page' : undefined}>
                {pad2(slot)}
              </span>
            )
          }
          return (
            <Link
              key={slot}
              className="search-pager-num"
              to={searchHref({ q: query, page: slot })}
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
          className="search-pager-ctrl"
          to={searchHref({ q: query, page: page + 1 })}
          onClick={(event) => { if (event.detail === 0) onKeyboardPage(event) }}
        >
          下一页 →
        </Link>
      ) : (
        <span className="search-pager-ctrl is-disabled" aria-disabled="true">下一页 →</span>
      )}
    </nav>
  )
}

export default function SearchPage() {
  const listRef = useRef(null)
  const inputRef = useRef(null)
  const panelRef = useRef(null)
  const facetRowRef = useRef(null)
  const titleRef = useRef(null)
  const listboxId = useId()
  const noticeId = useId()
  const navigate = useNavigate()
  const { search, key } = useLocation()
  const [searchParams] = useSearchParams()

  const parsed = useMemo(() => {
    const rawQ = searchParams.get('q')
    const trimmed = (rawQ ?? '').trim()
    const rawPage = searchParams.get('page')
    const page = rawPage ? parsePositiveInt(rawPage) : 1

    if (searchQueryLength(trimmed) > MAX_SEARCH_LENGTH) {
      return { valid: false, reason: `搜索词最多 ${MAX_SEARCH_LENGTH} 字，请缩短后重试。`, q: trimmed, page: 1 }
    }
    if (Number.isNaN(page) || page < 1) {
      return { valid: false, reason: '地址栏里的页码参数不合法。', q: trimmed, page: 1 }
    }
    return { valid: true, reason: '', q: trimmed, page }
  }, [searchParams])

  const [draftQuery, setDraftQuery] = useState(parsed.q)
  const [focused, setFocused] = useState(false)
  const [composing, setComposing] = useState(false)
  const [dismissedFor, setDismissedFor] = useState('')
  const [activeIndex, setActiveIndex] = useState(-1)
  const [inputNotice, setInputNotice] = useState('')

  useEffect(() => {
    setDraftQuery(parsed.q)
    setInputNotice('')
  }, [parsed.q])

  useEffect(() => {
    document.title = parsed.q ? `搜索：${parsed.q} · 映墨` : '搜索 · 映墨'
  }, [parsed.q])

  const savedPosition = useMemo(() => {
    const entry = window.history.state
    return (entry?.key ?? 'default') === key && entry?.yingmoSearch?.search === search ? entry.yingmoSearch : null
  }, [key, search])
  const pendingReturn = useRef(null)
  const linkState = readingListLinkState('/search', search)

  const results = useSearchResults({
    q: parsed.q,
    page: parsed.page,
    enabled: parsed.valid && Boolean(parsed.q),
  })
  const { posts, categoryFacets, tagFacets, pagination, loading, switching, error, refreshError, retrying, retry } = results
  // 换词、翻页时上一份结果还留在屏上，shown 是它的词和页码（D-201）。
  const shown = switching ? results.scope : parsed
  const [shownSearch, setShownSearch] = useState(search)
  if (!switching && shownSearch !== search) setShownSearch(search)
  const arrived = useArrival(loading)
  const rememberFocus = useFocusAfterPending(loading || switching, titleRef)
  const refreshTarget = useRef(null)
  const rememberRefreshFocus = useFocusAfterPending(retrying, refreshTarget)

  const tagIndex = useTaxonomyIndex('tags', { retain: true })
  const topTags = useMemo(
    () => [...tagIndex.items]
      .sort((a, b) => (b.visible_post_count - a.visible_post_count) || a.name.localeCompare(b.name, 'zh-CN'))
      .slice(0, TOP_TAG_COUNT),
    [tagIndex.items],
  )
  const tagsArrived = useArrival(tagIndex.loading)
  const [waitingTagRows] = useState(savedTagRows)
  const tagsFailed = Boolean(tagIndex.error) && topTags.length === 0
  const tagRows = tagIndex.loading || tagsFailed ? waitingTagRows : topTags.length
  const tagsCaption = useRef(null)
  const rememberTagsFocus = useFocusAfterPending(tagIndex.loading, tagsCaption)

  useEffect(() => {
    if (tagIndex.loading || tagIndex.error) return
    try {
      localStorage.setItem(TAG_ROWS_KEY, String(topTags.length))
    } catch {
      // 存不进去时，下次仍按最多的个数占位。
    }
  }, [tagIndex.loading, tagIndex.error, topTags.length])

  const trimmedDraft = draftQuery.trim()
  const suggestions = useSearchSuggestions(draftQuery, focused && !composing && dismissedFor !== trimmedDraft)
  const showDropdown = suggestions.length > 0

  useLayoutEffect(() => {
    const panel = panelRef.current
    if (!showDropdown || !panel) return
    const list = panel.querySelector('[role=listbox]')
    const viewport = window.visualViewport
    function fit(event) {
      const top = viewport?.offsetTop ?? 0
      const bottom = top + (viewport?.height ?? window.innerHeight)
      const bar = panel.parentElement.getBoundingClientRect()
      const footer = panel.lastElementChild.offsetHeight
      // 给纸签上下边距、尾部搜索按钮和至少一整行留地方。主动滚动时不追着输入框跑。
      let room = bottom - bar.bottom - footer - 28
      if (room < 44 && event?.type !== 'scroll' && viewport?.scale === 1 && document.activeElement === inputRef.current) {
        const shift = Math.min(44 - room, bar.top - top - 56)
        if (shift > 0) {
          window.scrollBy({ top: shift, behavior: 'instant' })
          room += shift
        }
      }
      list.style.setProperty('--suggest-room', Math.max(44, Math.floor(room)) + 'px')
      const current = list.children[activeIndex]
      if (!current) return
      const row = current.getBoundingClientRect()
      const bounds = list.getBoundingClientRect()
      if (row.bottom > bounds.bottom) list.scrollTop += Math.ceil(row.bottom - bounds.bottom)
      else if (row.top < bounds.top) list.scrollTop -= Math.ceil(bounds.top - row.top)
    }
    fit()
    viewport?.addEventListener('resize', fit)
    viewport?.addEventListener('scroll', fit)
    window.addEventListener('scroll', fit)
    return () => {
      viewport?.removeEventListener('resize', fit)
      viewport?.removeEventListener('scroll', fit)
      window.removeEventListener('scroll', fit)
    }
  }, [activeIndex, showDropdown])

  function chooseSuggestion(title) {
    runSearch(suggestionQuery(title, trimmedDraft))
  }

  useLayoutEffect(() => {
    if (shownSearch !== search) return
    pendingReturn.current = savedPosition
    if (!savedPosition) window.scrollTo({ top: 0, behavior: 'instant' })
  }, [search, shownSearch, savedPosition])

  useLayoutEffect(() => {
    const saved = pendingReturn.current
    if (!saved || loading || switching || error) return
    pendingReturn.current = null
    const target = listRef.current?.querySelector(`[data-entry-id="${saved.entryId}"][data-kind="${saved.kind}"]`)
    if (target) restoreReadingPosition(target, saved.offset)
    else titleRef.current?.focus({ preventScroll: true })
  }, [loading, switching, error, savedPosition])

  useLayoutEffect(() => {
    const rail = facetRowRef.current
    syncFacetFade(rail)
    if (!rail) return undefined
    const onResize = () => syncFacetFade(rail)
    window.addEventListener('resize', onResize, { passive: true })
    return () => window.removeEventListener('resize', onResize)
  }, [categoryFacets, tagFacets])

  // 打开空白搜索页就是为了输入：桌面直接把光标放进输入框。带着搜索词打开、从结果返回时不抢焦点；
  // 触屏上不自动聚焦，免得键盘一进来就盖住下面的常用标签。
  useEffect(() => {
    if (parsed.q || savedPosition) return
    if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return
    const input = inputRef.current
    if (input && document.activeElement !== input) input.focus({ preventScroll: true })
  }, [key, parsed.q, savedPosition])

  useEffect(() => {
    function handleSlashShortcut(event) {
      if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey || event.isComposing) return
      const target = event.target
      if (
        target instanceof HTMLElement
        && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)
      ) {
        return
      }
      event.preventDefault()
      inputRef.current?.focus()
      inputRef.current?.select()
    }
    window.addEventListener('keydown', handleSlashShortcut)
    return () => window.removeEventListener('keydown', handleSlashShortcut)
  }, [])

  function rememberEntry(event) {
    const entry = event.currentTarget
    saveReadingPosition(event, 'yingmoSearch', {
      search,
      entryId: entry.dataset.entryId,
      kind: entry.dataset.kind,
      offset: entry.getBoundingClientRect().top,
    })
  }

  function runSearch(term) {
    const clean = term.trim()
    if (!clean) {
      setInputNotice('请输入想找的关键词。')
      inputRef.current?.focus()
      return
    }
    if (searchQueryLength(clean) > MAX_SEARCH_LENGTH) {
      setInputNotice(`搜索词最多 ${MAX_SEARCH_LENGTH} 字。`)
      return
    }
    setDraftQuery(clean)
    setInputNotice('')
    setDismissedFor(clean)
    setActiveIndex(-1)
    void navigate(searchHref({ q: clean, page: 1 }))
  }

  function clearAndFocus() {
    setDraftQuery('')
    setInputNotice('')
    setActiveIndex(-1)
    setDismissedFor('')
    if (parsed.q || !parsed.valid) {
      void navigate('/search')
    }
    window.requestAnimationFrame(() => {
      inputRef.current?.focus()
    })
  }

  function handleBarMouseDown(event) {
    if (event.target.closest('button, input')) return
    event.preventDefault()
    inputRef.current?.focus()
  }

  function handleDropdownBlur(event) {
    const nextTarget = event.relatedTarget
    if (nextTarget === inputRef.current || panelRef.current?.contains(nextTarget)) return
    setFocused(false)
    setActiveIndex(-1)
  }

  function handleSubmit(event) {
    event.preventDefault()
    if (!composing) runSearch(draftQuery)
  }

  function handleKeyDown(event) {
    if (composing || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return
    if (event.key === 'Escape') {
      if (showDropdown) {
        event.preventDefault()
        setDismissedFor(trimmedDraft)
        setActiveIndex(-1)
      } else {
        // 搜索框自带 Esc 清空；这里只是离开输入框，刚输的词留着。
        event.preventDefault()
        inputRef.current?.blur()
        setFocused(false)
      }
      return
    }
    if (!showDropdown) return
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActiveIndex((prev) => (prev + 1) % suggestions.length)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveIndex((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1))
    } else if (event.key === 'Enter' && activeIndex >= 0 && activeIndex < suggestions.length) {
      event.preventDefault()
      chooseSuggestion(suggestions[activeIndex])
    }
  }

  function backToTop() {
    scrollToTop(titleRef.current)
  }

  const outOfRangePage = parsed.valid && Boolean(parsed.q) && !loading && !error && shown.page > Math.max(1, pagination.total_pages)
  const noMatches = parsed.valid && Boolean(parsed.q) && !loading && !error && !outOfRangePage && pagination.total === 0
  const hasResults = parsed.valid && Boolean(parsed.q) && !error && pagination.total > 0 && !outOfRangePage
  const hasFacets = categoryFacets.length > 0 || tagFacets.length > 0
  const emptyClueTags = topTags.slice(0, 5)
  const inlineQuery = searchQueryLength(shown.q) <= 32 ? shown.q : ''
  const pageOffset = (Math.max(1, pagination.page) - 1) * (pagination.page_size || 20)
  // 将重试放在刚读的那条下面，提示出现时不推走原来的条目。
  const refreshIndex = refreshError && savedPosition
    ? posts.findIndex(entry => String(entry.id) === savedPosition.entryId && entry.post_type === savedPosition.kind)
    : -1
  const refreshNotice = refreshError && (
    <div className="search-refresh-notice">
      <span role="status">{retrying ? '正在更新搜索结果…' : '更新失败，仍显示上次的结果。'}</span>
      <button
        type="button"
        className="search-text-link"
        aria-disabled={retrying}
        onClick={(event) => {
          if (retrying) return
          refreshTarget.current = event.currentTarget.closest('li')?.querySelector('.search-row') ?? titleRef.current
          rememberRefreshFocus(event)
          retry()
        }}
      >重试</button>
    </div>
  )

  return (
    <div className="search-shell">
      <Header navigation going={switching} />
      <main className="search-page" id="main" tabIndex={-1}>
        <header className="search-masthead">
          <h1 className="search-title" ref={titleRef} tabIndex={-1}>搜索</h1>
          <p className="search-kbd-note" aria-hidden="true">/ 聚焦 · Esc 收起</p>
        </header>

        <div className="search-bar-wrap">
          <form role="search" onSubmit={handleSubmit} noValidate>
            <div
              className={`search-bar${inputNotice ? ' is-invalid' : ''}`}
              onMouseDown={handleBarMouseDown}
            >
              <span className="search-bar-ico" aria-hidden="true">
                <SearchLensIcon />
              </span>
              <input
                ref={inputRef}
                type="search"
                className="search-input"
                name="q"
                role="combobox"
                aria-label="搜索公开文章与随记"
                aria-autocomplete="list"
                aria-expanded={showDropdown}
                aria-controls={showDropdown ? listboxId : undefined}
                aria-activedescendant={showDropdown && activeIndex >= 0 && activeIndex < suggestions.length ? `${listboxId}-${activeIndex}` : undefined}
                aria-invalid={Boolean(inputNotice)}
                aria-describedby={inputNotice ? noticeId : undefined}
                placeholder="输入想找的词"
                value={draftQuery}
                onFocus={() => setFocused(true)}
                onBlur={handleDropdownBlur}
                onCompositionStart={() => {
                  setComposing(true)
                  setActiveIndex(-1)
                }}
                onCompositionEnd={() => setComposing(false)}
                onChange={(event) => {
                  setDraftQuery(event.target.value)
                  setInputNotice('')
                  setActiveIndex(-1)
                  setDismissedFor('')
                }}
                onKeyDown={handleKeyDown}
              />
              {(draftQuery || parsed.q) && (
                <button
                  type="button"
                  className="search-clear-btn"
                  aria-label="清空搜索词"
                  onClick={clearAndFocus}
                >
                  清空
                </button>
              )}
              <button type="submit" className="search-submit-btn">
                <span>搜索</span>
                <span className="search-submit-arrow" aria-hidden="true">→</span>
              </button>
            </div>
          </form>

          {showDropdown && (
            <div className="search-suggest" ref={panelRef} onBlur={handleDropdownBlur}>
              <ul id={listboxId} role="listbox" className="search-suggest-list" aria-label="标题建议">
                {suggestions.map((title, index) => (
                  <li
                    key={title}
                    id={`${listboxId}-${index}`}
                    role="option"
                    tabIndex={-1}
                    aria-selected={index === activeIndex}
                    className={`search-suggest-item${index === activeIndex ? ' is-active' : ''}`}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => chooseSuggestion(title)}
                  >
                    <span className="search-suggest-title">
                      <HighlightText text={title} query={trimmedDraft} />
                    </span>
                    <span className="search-suggest-cue" aria-hidden="true">↵</span>
                  </li>
                ))}
              </ul>
              <div className="search-suggest-foot">
                <button
                  type="button"
                  tabIndex={-1}
                  className="search-suggest-all"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => runSearch(trimmedDraft)}
                >
                  <span className="search-sug-submit-fine">搜全文「{trimmedDraft}」 →</span>
                  <span className="search-sug-submit-coarse">搜全文「{trimmedDraft}」</span>
                </button>
                <span className="search-suggest-keys" aria-hidden="true">↑↓ 选择 · Esc 收起</span>
              </div>
            </div>
          )}

          {inputNotice && <p className="search-input-error" id={noticeId} role="alert">{inputNotice}</p>}
        </div>

        <div className="search-body" ref={listRef} aria-busy={loading || switching}
          data-arrival={arrived || undefined} data-switching={switching || undefined}>
          {refreshIndex < 0 && refreshNotice}
          {!parsed.valid && (
            <SearchFolioState
              tone="error"
              title="搜索参数无法识别。"
              description={parsed.reason}
              actions={(
                <button type="button" className="search-btn-line" onClick={clearAndFocus}>
                  重新搜索
                </button>
              )}
            />
          )}

          {parsed.valid && !parsed.q && (
            <section className="search-art-stage" aria-label="站内探索">
              <div className="search-art-col">
                <SearchArt art={searchIdleArt} />
              </div>
              <div className="search-idle-blocks">
                {tagRows > 0 && (
                  <div aria-busy={tagIndex.loading || undefined}>
                    <h2 className="search-idle-caption" ref={tagsCaption} tabIndex={-1}>常用标签</h2>
                    {tagsFailed ? (
                      <div className="search-idle-tags">
                        <p className="search-idle-tag-wait search-idle-tag-failed" role="status">
                          标签没取到。
                          <button type="button" className="search-text-link"
                            onClick={(event) => { rememberTagsFocus(event); tagIndex.retry() }}>再试一次</button>
                        </p>
                        {Array.from({ length: tagRows - 1 }, (_, index) => (
                          <span key={index} className="search-idle-tag-wait" aria-hidden="true" />
                        ))}
                      </div>
                    ) : tagIndex.loading ? (
                      <ul className="search-idle-tags wait-skel" aria-hidden="true">
                        {Array.from({ length: tagRows }, (_, index) => (
                          <li key={index} className="search-idle-tag">
                            <span className="search-idle-tag-name"><Soft chars={3 + (index * 2) % 4} turn={index} /></span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <ul className="search-idle-tags" data-arrival={tagsArrived || undefined}>
                        {topTags.map((tag) => (
                          <li key={tag.id}>
                            <Link className="search-idle-tag" to={`/tags/${encodeURIComponent(tag.slug)}`}>
                              <span className="search-idle-tag-name">
                                <span className="search-aside-prefix" aria-hidden="true">#</span>
                                {tag.name}
                              </span>
                              <span className="search-idle-tag-count">{tag.visible_post_count} 篇</span>
                            </Link>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}

                <div>
                  <h2 className="search-idle-caption">也可以这样翻</h2>
                  <ul className="search-idle-routes">
                    {SITE_ROUTES.map((item) => (
                      <li key={item.to}>
                        <Link className="search-idle-route" to={item.to}>
                          <span className="search-idle-route-left">
                            <span className="search-idle-route-name">{item.name}</span>
                            <span className="search-idle-route-desc">{item.desc}</span>
                          </span>
                          <span className="search-idle-route-arrow" aria-hidden="true">→</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </section>
          )}

          {parsed.valid && parsed.q && loading && (
            <SearchSkeleton query={inlineQuery} />
          )}

          {parsed.valid && parsed.q && error && (
            <section className="search-art-stage" aria-label="加载失败">
              <div className="search-art-col">
                <SearchArt art={searchErrorArt} />
              </div>
              <div className="search-state-copy">
                <p className="search-state-kicker is-error">加载失败</p>
                <h2 className="search-state-heading" role="alert">搜索没加载出来。</h2>
                <p className="search-state-desc">
                  网络好像断了，稍后再试。{error.message ? `（${error.message}）` : '搜索词还在，点重试就行。'}
                </p>
                <div className="search-state-actions">
                  <button
                    type="button"
                    className="search-btn-line"
                    onClick={(event) => {
                      rememberFocus(event)
                      retry()
                    }}
                  >
                    重试
                  </button>
                  <Link className="search-text-link" to="/archive">去归档看看</Link>
                </div>
              </div>
            </section>
          )}

          {outOfRangePage && (
            <SearchFolioState
              code={`${pad2(shown.page)} / ${pad2(Math.max(1, pagination.total_pages))}`}
              title={`没有这一页，结果一共 ${Math.max(1, pagination.total_pages)} 页。`}
              description="回到第 1 页看看，或者换个关键词重新找。"
              actions={(
                <>
                  <Link className="search-btn-line" to={searchHref({ q: shown.q, page: 1 })} onClick={rememberFocus}>
                    回到第 1 页
                  </Link>
                  <button type="button" className="search-text-link" onClick={clearAndFocus}>
                    重新搜索
                  </button>
                </>
              )}
            />
          )}

          {noMatches && (
            <section className="search-art-stage" aria-label="没有搜索结果">
              <div className="search-art-col">
                <SearchArt art={searchEmptyArt} />
              </div>
              <div className="search-state-copy">
                <h2 className="search-state-heading">
                  {inlineQuery ? `没找到关于「${inlineQuery}」的内容。` : '没找到相关的内容。'}
                </h2>
                <p className="search-state-desc">换个短一点的词试试，或者去归档和分类里翻一翻。</p>
                <div className="search-state-actions">
                  <button type="button" className="search-btn-line" onClick={clearAndFocus}>
                    清空重写
                  </button>
                  <Link className="search-text-link" to="/archive">看归档</Link>
                  <Link className="search-text-link" to="/categories">看分类</Link>
                </div>
                {emptyClueTags.length > 0 && (
                  <div className="search-empty-clues">
                    <p className="search-idle-caption">常用标签</p>
                    <div className="search-empty-clue-row">
                      {emptyClueTags.map((tag) => (
                        <Link
                          key={tag.id}
                          className="search-facet-inline-item"
                          to={`/tags/${encodeURIComponent(tag.slug)}`}
                        >
                          <span className="search-aside-prefix" aria-hidden="true">#</span>
                          <span>{tag.name}</span>
                          <span className="search-facet-inline-count">{tag.visible_post_count}</span>
                        </Link>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </section>
          )}

          {hasResults && (
            <div className="search-results-layout">
              <div className="search-results-main">
                <div className="search-results-summary">
                  <p className="search-results-count">
                    {inlineQuery && <>关于 <span className="search-results-query">「{inlineQuery}」</span> </>}
                    找到 <span className="search-results-num">{pagination.total}</span> 条
                  </p>
                  {pagination.total_pages > 1 && (
                    <span className="search-results-page-meta">
                      第 {pad2(pagination.page)} / {pad2(pagination.total_pages)} 页
                    </span>
                  )}
                </div>

                {hasFacets && (
                  <div
                    className="search-facets-inline"
                    ref={facetRowRef}
                    aria-label="命中主题"
                    onScroll={(event) => syncFacetFade(event.currentTarget)}
                  >
                    <span className="search-facets-inline-label">相关</span>
                    {categoryFacets.map((item) => (
                      <Link
                        key={`cat-${item.id}`}
                        className="search-facet-inline-item"
                        to={`/categories/${encodeURIComponent(item.slug)}`}
                      >
                        <span>{item.name}</span>
                        <span className="search-facet-inline-count">{item.count}</span>
                      </Link>
                    ))}
                    {tagFacets.map((item) => (
                      <Link
                        key={`tag-${item.id}`}
                        className="search-facet-inline-item"
                        to={`/tags/${encodeURIComponent(item.slug)}`}
                      >
                        <span className="search-aside-prefix" aria-hidden="true">#</span>
                        <span>{item.name}</span>
                        <span className="search-facet-inline-count">{item.count}</span>
                      </Link>
                    ))}
                  </div>
                )}

                {posts.length > 0 && (
                  <ol className="search-list" role="list">
                    {posts.map((entry, idx) => (
                      <li key={`${entry.post_type}-${entry.id}`}>
                        <SearchResultRow
                          entry={entry}
                          indexNumber={pageOffset + idx + 1}
                          query={shown.q}
                          onOpen={rememberEntry}
                          linkState={linkState}
                        />
                        {idx === refreshIndex && refreshNotice}
                      </li>
                    ))}
                  </ol>
                )}
              </div>

              <SearchAside categoryFacets={categoryFacets} tagFacets={tagFacets} />
            </div>
          )}
        </div>

        <footer className="search-colophon-wrap">
          {hasResults && (
            <SearchPager
              pagination={pagination}
              query={shown.q}
              goingTo={shown.q === parsed.q ? parsed.page : undefined}
              onKeyboardPage={rememberFocus}
            />
          )}
          <div className="search-end-colophon">
            <span>映墨 · 时间为北京时间</span>
            <div className="search-end-right">
              <button type="button" className="search-back-top" onClick={backToTop}>↑ 回到顶部</button>
              <FolioMark className="search-folio-mark" />
            </div>
          </div>
        </footer>
      </main>
    </div>
  )
}
