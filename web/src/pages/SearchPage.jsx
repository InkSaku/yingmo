import { Fragment, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import '@fontsource/instrument-serif/latin-400-italic.css'
import { MAX_SEARCH_LENGTH } from '../api/search.js'
import { Header } from '../app/Shell.jsx'
import { restoreReadingPosition, saveReadingPosition } from '../app/readingPosition.js'
import searchEmptyArt from '../assets/illustration/search-empty.webp'
import { COMMUNITY_TIME_ZONE, postTime } from '../data/feedFormat.js'
import { parsePositiveInt } from '../data/useArchive.js'
import { useSearchResults, useSearchSuggestions } from '../data/useSearch.js'
import { useTaxonomyIndex } from '../data/useTaxonomy.js'
import { useReveal, useSettle } from '../motion/usePaperMotion.js'
import { entryDisplayTitle, entryExcerpt } from '../ui/BrowseEntry.jsx'
import { EmptySpread } from '../ui/EmptySpread.jsx'
import { InkArrow } from '../ui/InkArrow.jsx'
import { PageNavigator } from '../ui/PageNavigator.jsx'
import { InkDropSticker } from '../ui/Primitives.jsx'
import { SiteFooter } from '../ui/SiteFooter.jsx'
import { StudioInkMark } from '../ui/StudioInkMarks.jsx'
import '../styles/search.css'

const beijingIsoFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: COMMUNITY_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

const SITE_INDEX_LINKS = [
  { to: '/archive', name: '归档', desc: '按北京时间年月翻看' },
  { to: '/categories', name: '分类', desc: '长期在写的技术与阅读主题' },
  { to: '/album', name: '相册', desc: '暗房印样台与胶片底片' },
]

function isoDateBeijing(value) {
  if (!value) return '时间未记录'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '时间未记录' : beijingIsoFormat.format(date)
}

function searchHref({ q = '', page = 1 } = {}) {
  const params = new URLSearchParams()
  if (q) params.set('q', q)
  if (q && page > 1) params.set('page', String(page))
  const qs = params.toString()
  return qs ? `/search?${qs}` : '/search'
}

/**
 * 纯 React 字面高亮：不走正则也不拼 HTML，确保 _、%、[、( 等符号严格按原文匹配且零 XSS。
 */
function HighlightText({ text, query, markClass = 'search-hit' }) {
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
      <mark key={key++} className={markClass}>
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

function SearchResultRow({ entry, query, onOpen }) {
  const time = postTime(entry)
  const isNote = entry.post_type === 'note'
  const titleInfo = entryDisplayTitle(entry, time)
  const excerpt = entryExcerpt(entry, titleInfo)
  const dateStr = isoDateBeijing(time)
  const place = entry.show_location ? [entry.location, entry.mood].filter(Boolean).join(' · ') : ''
  const longTitle = titleInfo.text.length > 52

  return (
    <Link
      className="search-row"
      to={entry.url}
      data-entry-id={entry.id}
      data-kind={entry.post_type}
      onClick={onOpen}
    >
      <time className="search-row-date" dateTime={time || undefined}>
        {dateStr}
      </time>

      <div className="search-row-main">
        <div className="search-row-mobile-meta" aria-hidden="true">
          <span>{dateStr}</span>
          <span className="search-row-dot">·</span>
          <span className={`search-row-kind${isNote ? ' is-note' : ''}`}>{isNote ? '随记' : '文章'}</span>
        </div>

        <h3
          className="search-row-title"
          data-kind={entry.post_type}
          data-long={longTitle || undefined}
          data-fallback={titleInfo.isFallback || undefined}
        >
          <HighlightText text={titleInfo.text} query={query} />
        </h3>

        {excerpt && (
          <p className="search-row-excerpt">
            <HighlightText text={excerpt} query={query} />
          </p>
        )}

        {place && <p className="search-row-place">{place}</p>}
      </div>

      <span className={`search-row-kind search-row-kind--desktop${isNote ? ' is-note' : ''}`}>
        {isNote ? '随记' : '文章'}
      </span>

      <span className="search-row-arrow" aria-hidden="true">→</span>
    </Link>
  )
}

function SearchSkeleton({ query }) {
  return (
    <div className="search-skeleton" role="status" aria-live="polite">
      <span className="ps-sr-only">正在检索「{query}」…</span>
      {[0, 1, 2].map((index) => (
        <div key={index} className="search-skeleton-row" aria-hidden="true">
          <span className="search-skeleton-bar search-skeleton-date" />
          <div className="search-skeleton-body">
            <span className="search-skeleton-bar search-skeleton-title" />
            <span className="search-skeleton-bar search-skeleton-line" />
          </div>
        </div>
      ))}
    </div>
  )
}

export default function SearchPage() {
  const root = useRef(null)
  const listRef = useRef(null)
  const formWrapRef = useRef(null)
  const inputRef = useRef(null)
  const listboxId = useId()
  const navigate = useNavigate()
  const { search } = useLocation()
  const [searchParams] = useSearchParams()

  const parsed = useMemo(() => {
    const rawQ = searchParams.get('q')
    const trimmed = (rawQ ?? '').trim()
    const rawPage = searchParams.get('page')
    const page = rawPage ? parsePositiveInt(rawPage) : 1

    if (trimmed.length > MAX_SEARCH_LENGTH) {
      return { valid: false, reason: `搜索词最多 ${MAX_SEARCH_LENGTH} 字，请缩短后重试。`, q: trimmed, page: 1 }
    }
    if (Number.isNaN(page) || page < 1) {
      return { valid: false, reason: '地址栏里的页码参数不合法。', q: trimmed, page: 1 }
    }
    return { valid: true, reason: '', q: trimmed, page }
  }, [searchParams])

  const [draftQuery, setDraftQuery] = useState(parsed.q)
  const [focused, setFocused] = useState(false)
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

  const [savedPosition] = useState(() => window.history.state?.yingmoSearch)
  const pendingReturn = useRef(savedPosition?.search === search ? savedPosition : null)

  const results = useSearchResults({
    q: parsed.q,
    page: parsed.page,
    enabled: parsed.valid && Boolean(parsed.q),
  })
  const { posts, categoryFacets, tagFacets, pagination, loading, error, retry } = results

  // 复用现有标签接口为初始检字台与未命中空境提供可点的线索印签（失败或为空时静默退化）
  const tagIndex = useTaxonomyIndex('tags')
  const topTags = useMemo(
    () => [...tagIndex.items]
      .sort((a, b) => (b.visible_post_count - a.visible_post_count) || a.name.localeCompare(b.name, 'zh-CN'))
      .slice(0, 8),
    [tagIndex.items],
  )

  const trimmedDraft = draftQuery.trim()
  const suggestions = useSearchSuggestions(draftQuery, focused && dismissedFor !== trimmedDraft)
  const showDropdown = Boolean(
    focused
    && dismissedFor !== trimmedDraft
    && trimmedDraft.length >= 1
    && trimmedDraft.length <= MAX_SEARCH_LENGTH
    && suggestions.items.length > 0,
  )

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
  }, [loading, error])

  useEffect(() => {
    function handleOutsideClick(event) {
      if (formWrapRef.current && !formWrapRef.current.contains(event.target)) {
        setFocused(false)
      }
    }
    document.addEventListener('pointerdown', handleOutsideClick)
    return () => document.removeEventListener('pointerdown', handleOutsideClick)
  }, [])

  // 全局 / 键快捷聚焦搜索框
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
    if (clean.length > MAX_SEARCH_LENGTH) {
      setInputNotice(`搜索词最多 ${MAX_SEARCH_LENGTH} 字。`)
      return
    }
    setInputNotice('')
    setDismissedFor(clean)
    setActiveIndex(-1)
    setFocused(false)
    void navigate(searchHref({ q: clean, page: 1 }))
  }

  function clearAndFocus() {
    setDraftQuery('')
    setInputNotice('')
    setActiveIndex(-1)
    setDismissedFor('')
    void navigate('/search')
    window.requestAnimationFrame(() => {
      inputRef.current?.focus()
    })
  }

  function handleSubmit(event) {
    event.preventDefault()
    runSearch(draftQuery)
  }

  function handleKeyDown(event) {
    if (event.isComposing) return
    if (event.key === 'Escape') {
      if (showDropdown) {
        event.preventDefault()
        setDismissedFor(trimmedDraft)
        setActiveIndex(-1)
      } else {
        inputRef.current?.blur()
        setFocused(false)
      }
      return
    }
    if (!showDropdown) return
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActiveIndex((prev) => (prev + 1) % suggestions.items.length)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveIndex((prev) => (prev <= 0 ? suggestions.items.length - 1 : prev - 1))
    } else if (event.key === 'Enter' && activeIndex >= 0 && activeIndex < suggestions.items.length) {
      event.preventDefault()
      const picked = suggestions.items[activeIndex]
      setDraftQuery(picked)
      runSearch(picked)
    }
  }

  const outOfRangePage = parsed.valid && Boolean(parsed.q) && !loading && !error && pagination.total > 0 && posts.length === 0 && parsed.page > 1
  const noMatches = parsed.valid && Boolean(parsed.q) && !loading && !error && pagination.total === 0
  const hasResults = parsed.valid && Boolean(parsed.q) && !error && pagination.total > 0 && !outOfRangePage
  const hasFacets = categoryFacets.length > 0 || tagFacets.length > 0
  const emptyClueTags = topTags.slice(0, 6)

  return (
    <div className="paper" ref={root}>
      <Header navigation />
      <main className="ps-container search-page" id="main" tabIndex={-1}>
        <header className="search-head">
          <div className="search-head-main">
            <p className="search-kicker" lang="en">Search · Index</p>
            <div className="search-title-row">
              <h1 className="search-title">搜索</h1>
              <InkDropSticker className="search-sticker" tilt="6deg" />
            </div>
            <p className="search-subline">
              按字面翻找公开的文章与随记，支持 <code>_</code> 与 <code>%</code> 原文匹配。
            </p>
          </div>
          <p className="search-kbd-hint" aria-hidden="true">
            按 <kbd>/</kbd> 聚焦 · <kbd>Esc</kbd> 收起
          </p>
        </header>

        <div className="search-box-wrap" ref={formWrapRef}>
          <form className="search-form" role="search" onSubmit={handleSubmit}>
            <div className={`capsule-field search-field${inputNotice ? ' is-invalid' : ''}`}>
              <span className="search-field-icon" aria-hidden="true">
                <StudioInkMark name="search" size={20} />
              </span>
              <input
                ref={inputRef}
                type="search"
                className="capsule-field__input search-input"
                name="q"
                role="combobox"
                aria-label="搜索公开文章与随记"
                aria-autocomplete="list"
                aria-expanded={showDropdown}
                aria-controls={showDropdown ? listboxId : undefined}
                aria-activedescendant={showDropdown && activeIndex >= 0 ? `${listboxId}-${activeIndex}` : undefined}
                maxLength={MAX_SEARCH_LENGTH}
                placeholder="搜标题、摘要或正文里的字词…"
                value={draftQuery}
                onFocus={() => setFocused(true)}
                onChange={(event) => {
                  setDraftQuery(event.target.value)
                  setInputNotice('')
                  setActiveIndex(-1)
                  setDismissedFor('')
                }}
                onKeyDown={handleKeyDown}
              />
              {draftQuery && (
                <button
                  type="button"
                  className="wood-mini-btn search-clear-btn"
                  aria-label="清空搜索词"
                  onClick={() => {
                    setDraftQuery('')
                    setInputNotice('')
                    setActiveIndex(-1)
                    inputRef.current?.focus()
                  }}
                >
                  清空
                </button>
              )}
              <button type="submit" className="wood-cta search-submit-btn">
                <span>搜索</span>
                <span className="wood-cta-arrow" aria-hidden="true"><InkArrow size={15} /></span>
              </button>
            </div>
          </form>

          {showDropdown && (
            <div className="search-suggestions-panel">
              <ul id={listboxId} role="listbox" className="search-suggestions" aria-label="标题建议">
                {suggestions.items.map((title, index) => (
                  <li
                    key={title}
                    id={`${listboxId}-${index}`}
                    role="option"
                    aria-selected={index === activeIndex}
                  >
                    <button
                      type="button"
                      className={`search-suggestion-item${index === activeIndex ? ' is-active' : ''}`}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => {
                        setDraftQuery(title)
                        runSearch(title)
                      }}
                    >
                      <span className="search-suggestion-title">
                        <HighlightText text={title} query={trimmedDraft} markClass="search-sug-hit" />
                      </span>
                      <span className="search-suggestion-cue" aria-hidden="true">↵</span>
                    </button>
                  </li>
                ))}
              </ul>
              <div className="search-suggestions-foot">
                <button
                  type="button"
                  className="search-suggestions-submit"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => runSearch(trimmedDraft)}
                >
                  直接回车检索全文「{trimmedDraft}」
                </button>
                <span className="search-suggestions-keys" aria-hidden="true">↑↓ 选择 · Esc 收起</span>
              </div>
            </div>
          )}

          {inputNotice && <p className="search-input-error" role="alert">{inputNotice}</p>}
        </div>

        <div
          className={`search-content${loading && posts.length > 0 ? ' is-updating' : ''}`}
          ref={listRef}
          aria-busy={loading}
        >
          {!parsed.valid && (
            <EmptySpread
              tone="error"
              eyebrow="Invalid Parameter"
              title="搜索参数无法识别。"
              description={parsed.reason}
              actions={(
                <Link className="wood-cta" to="/search">
                  <span>重新搜索</span>
                  <span className="wood-cta-arrow" aria-hidden="true"><InkArrow size={16} /></span>
                </Link>
              )}
            />
          )}

          {parsed.valid && !parsed.q && (
            <section className={`search-idle${topTags.length === 0 ? ' search-idle--single' : ''}`} aria-label="站内探索">
              {topTags.length > 0 && (
                <div className="search-idle-col">
                  <p className="search-idle-caption">常用标签线索</p>
                  <div className="search-clue-row">
                    {topTags.map((tag) => (
                      <Link
                        key={tag.id}
                        className="search-clue-pill"
                        to={`/tags/${encodeURIComponent(tag.slug)}`}
                      >
                        <span>#{tag.name}</span>
                        <small>{tag.visible_post_count}</small>
                      </Link>
                    ))}
                  </div>
                </div>
              )}

              <div className="search-idle-col">
                <p className="search-idle-caption">站内索引入口</p>
                <ul className="search-index-list">
                  {SITE_INDEX_LINKS.map((item) => (
                    <li key={item.to}>
                      <Link className="search-index-row" to={item.to}>
                        <span className="search-index-left">
                          <span className="search-index-name">{item.name}</span>
                          <span className="search-index-desc">{item.desc}</span>
                        </span>
                        <span className="search-index-arrow" aria-hidden="true">→</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            </section>
          )}

          {parsed.valid && parsed.q && loading && !posts.length && (
            <SearchSkeleton query={parsed.q} />
          )}

          {parsed.valid && parsed.q && error && (
            <EmptySpread
              tone="error"
              eyebrow="Connection Interrupted"
              title="这一页暂时没连上。"
              description={`搜索请求失败：${error.message}。当前搜索词已保留，可以稍后再试一次。`}
              actions={(
                <>
                  <button type="button" className="wood-tool-btn wood-save-btn" onClick={retry}>再试一次</button>
                  <Link className="empty-spread-link" to="/archive">先去归档看看 →</Link>
                </>
              )}
            />
          )}

          {outOfRangePage && (
            <EmptySpread
              eyebrow={`Page ${String(parsed.page).padStart(2, '0')} / ${String(Math.max(1, pagination.total_pages)).padStart(2, '0')} · Out of Range`}
              title={`翻过头了，关于「${parsed.q}」一共只有 ${Math.max(1, pagination.total_pages)} 页。`}
              description="地址栏里的页码超出了当前结果范围，回到首页就能接着往下读。"
              actions={(
                <>
                  <Link className="wood-cta" to={searchHref({ q: parsed.q, page: 1 })}>
                    <span>回到第 1 页</span>
                    <span className="wood-cta-arrow" aria-hidden="true"><InkArrow size={16} /></span>
                  </Link>
                  <button type="button" className="empty-spread-link search-text-btn" onClick={clearAndFocus}>
                    重新搜索
                  </button>
                </>
              )}
            />
          )}

          {noMatches && (
            <EmptySpread
              className="search-empty-spread"
              eyebrow="0 Matches · No Record"
              title={(
                <>
                  翻遍公开的页脚，
                  <br />
                  还没写到
                  <span className="empty-spread-query">「{parsed.q}」</span>
                  。
                </>
              )}
              description="检索按字面匹配标题、摘要与正文。可以换个更短的词、检查全半角，或者顺着下面的线索继续逛逛。"
              actions={(
                <>
                  <button type="button" className="wood-tool-btn wood-save-btn" onClick={clearAndFocus}>
                    清空重写
                  </button>
                  <Link className="empty-spread-link" to="/archive">按年月翻归档 →</Link>
                  <Link className="empty-spread-link" to="/categories">看全部分类 →</Link>
                </>
              )}
              footer={emptyClueTags.length > 0 ? (
                <div className="search-empty-clues">
                  <p className="search-idle-caption">顺手翻翻这些线索</p>
                  <div className="search-clue-row">
                    {emptyClueTags.map((tag) => (
                      <Link
                        key={tag.id}
                        className="search-clue-pill"
                        to={`/tags/${encodeURIComponent(tag.slug)}`}
                      >
                        <span>#{tag.name}</span>
                        <small>{tag.visible_post_count}</small>
                      </Link>
                    ))}
                  </div>
                </div>
              ) : null}
              illustration={{
                src: searchEmptyArt,
                alt: '一把粗墨画的放大镜，镜片织成空荡荡的亮蓝滤字网，几滴细小墨点从网底漏下',
                width: 1280,
                height: 714,
              }}
            />
          )}

          {hasResults && (
            <>
              <div className="search-summary-bar">
                <div className="search-summary-left">
                  <p>
                    关于 <strong>「{parsed.q}」</strong> 找到 <strong>{pagination.total}</strong> 条公开记录
                  </p>
                  {hasFacets && (
                    <div className="search-facet-inline" aria-label="命中主题">
                      {categoryFacets.map((item) => (
                        <Link
                          key={`cat-${item.id}`}
                          className="wood-stamp-tag search-facet-chip"
                          to={`/categories/${encodeURIComponent(item.slug)}`}
                        >
                          <span>{item.name}</span>
                          <small>{item.count}</small>
                        </Link>
                      ))}
                      {tagFacets.map((item) => (
                        <Link
                          key={`tag-${item.id}`}
                          className="wood-stamp-tag search-facet-chip"
                          to={`/tags/${encodeURIComponent(item.slug)}`}
                        >
                          <span>#{item.name}</span>
                          <small>{item.count}</small>
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
                <Link className="search-reset-link" to="/search">清除条件</Link>
              </div>

              {posts.length > 0 && (
                <ul className="search-list">
                  {posts.map((entry) => (
                    <li key={`${entry.post_type}-${entry.id}`} className="search-row-item">
                      <SearchResultRow entry={entry} query={parsed.q} onOpen={rememberEntry} />
                    </li>
                  ))}
                </ul>
              )}

              <PageNavigator
                page={pagination.page}
                totalPages={pagination.total_pages}
                total={pagination.total}
                hasNext={pagination.has_next}
                hasPrevious={pagination.has_previous}
                disabled={loading}
                label="搜索结果分页"
                pageHref={(nextPage) => searchHref({ q: parsed.q, page: nextPage })}
              />
            </>
          )}
        </div>

        <SiteFooter />
      </main>
    </div>
  )
}
