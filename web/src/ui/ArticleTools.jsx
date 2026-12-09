import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { continuationLabel } from '../data/continuations.js'
import { isLongTitle } from '../data/postsStream.js'
import { READING_FONTS, READING_SIZES } from '../data/useReadingSettings.js'

const wideQuery = '(min-width: 981px)'
// 读者自己接手滚动的信号，与深链定位让出控制的时机一致。
const READER_TAKEOVER_EVENTS = ['pointerdown', 'wheel', 'keydown', 'touchstart']

export function isWideReadingLayout() {
  return window.matchMedia(wideQuery).matches
}

const LATEX_SYMBOLS = {
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ε',
  zeta: 'ζ', eta: 'η', theta: 'θ', vartheta: 'θ', iota: 'ι', kappa: 'κ',
  lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π', rho: 'ρ',
  sigma: 'σ', tau: 'τ', upsilon: 'υ', phi: 'φ', varphi: 'φ', chi: 'χ',
  psi: 'ψ', omega: 'ω',
  Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π',
  Sigma: 'Σ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
  times: '×', cdot: '·', pm: '±', mp: '∓', div: '÷',
  le: '≤', leq: '≤', ge: '≥', geq: '≥', ne: '≠', neq: '≠', approx: '≈', equiv: '≡',
  infty: '∞', partial: '∂', nabla: '∇', sum: '∑', prod: '∏', int: '∫',
  to: '→', rightarrow: '→', leftarrow: '←', Rightarrow: '⇒', Leftarrow: '⇐',
  in: '∈', notin: '∉', subset: '⊂', subseteq: '⊆', cap: '∩', cup: '∪',
  ldots: '…', cdots: '⋯', dots: '…',
}

function cleanOutlineLabel(raw) {
  let text = String(raw || '').trim()
  if (!text) return ''
  text = text.replace(/\\\((.*?)\\\)/g, '$1').replace(/\$([^$]+)\$/g, '$1')
  text = text.replace(/\\(?:d|t)?frac\{([^{}]+)\}\{([^{}]+)\}/g, '$1/$2')
  text = text.replace(/\\sqrt\{([^{}]+)\}/g, (_, inner) => {
    const clean = inner.trim()
    return clean.length <= 2 && /^[a-zA-Z0-9]+$/.test(clean) ? `√${clean}` : `√(${clean})`
  })
  text = text.replace(
    /\\(?:text|mathrm|mathbf|mathit|mathcal|mathbb|mathsf|mathtt|operatorname|boldsymbol)\{([^{}]+)\}/g,
    '$1',
  )
  text = text.replace(/\\([a-zA-Z]+)\b/g, (match, name) => LATEX_SYMBOLS[name] ?? match)
  text = text
    .replace(/\\[,;:! ]/g, ' ')
    .replace(/\\([{}%&_#])/g, '$1')
    .replace(/([_^])\{([^{}]+)\}/g, '$1$2')
    .replace(/[{}]/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
  return text
}

function watchWidth(notify) {
  const query = window.matchMedia(wideQuery)
  query.addEventListener('change', notify)
  return () => query.removeEventListener('change', notify)
}

function normalizeOutline(outline) {
  const seen = new Set()
  const items = []
  for (const item of Array.isArray(outline) ? outline : []) {
    const id = typeof item?.id === 'string' ? item.id.trim() : ''
    const label = typeof item?.label === 'string' ? cleanOutlineLabel(item.label) : ''
    const level = Number(item?.level)
    if (!id || !label || ![2, 3, 4].includes(level) || seen.has(id)) continue
    seen.add(id)
    items.push({ id, label, level })
  }
  return items
}

function closeOnEscape(event) {
  const details = event.currentTarget
  if (event.key !== 'Escape' || event.defaultPrevented || !details.open) return
  event.preventDefault()
  details.open = false
  details.querySelector('summary')?.focus({ preventScroll: true })
}

function useDismissOnOutsidePress(ref) {
  useEffect(() => {
    function dismiss(event) {
      const details = ref.current
      if (details?.open && !details.contains(event.target)) details.open = false
    }
    document.addEventListener('pointerdown', dismiss)
    return () => document.removeEventListener('pointerdown', dismiss)
  }, [ref])
}

// 排版浮层打开后，读者已经往下读了一屏还没关，就自己收起，免得一直压着正文。
// 返回浮层打开时的滚动位置，换字号把正文放回原处后由调用方改记新位置。
function useDismissAfterScroll(ref) {
  const openedAt = useRef(null)
  useEffect(() => {
    const details = ref.current
    if (!details) return undefined
    function track() {
      openedAt.current = details.open ? window.scrollY : null
    }
    function dismiss() {
      if (openedAt.current === null || !details.open) return
      if (Math.abs(window.scrollY - openedAt.current) < window.innerHeight) return
      const hadFocus = details.contains(document.activeElement)
      details.open = false
      if (hadFocus) details.querySelector('summary')?.focus({ preventScroll: true })
    }
    details.addEventListener('toggle', track)
    window.addEventListener('scroll', dismiss, { passive: true })
    return () => {
      details.removeEventListener('toggle', track)
      window.removeEventListener('scroll', dismiss)
    }
  }, [ref])
  return openedAt
}

const READING_BLOCKS = 'h1, h2, h3, h4, h5, h6, p, li, dt, dd, blockquote, pre, figure, table, tr, hr, .katex-display'
// 在书眉下只露出不到一行的段落尾巴不算正在读的内容，以它下面的一段为准。
const READING_SLIVER = 24

// 记下书眉下方正在读的那一段；读到段落中间时，同时记下读到了几成。
function readingAnchor(column, header) {
  if (!column || window.scrollY <= 0) return null
  const line = Math.max(0, header?.getBoundingClientRect().bottom ?? 0)
  let best = null
  for (const element of column.querySelectorAll(READING_BLOCKS)) {
    if (best && !best.element.contains(element)) break
    const { top, bottom, height } = element.getBoundingClientRect()
    if (height > 0 && bottom > line + READING_SLIVER) best = { element, top, height }
  }
  if (!best) return null
  const y = Math.max(line, best.top)
  return { element: best.element, y, within: (y - best.top) / best.height }
}

function returnToAnchor(anchor) {
  if (!anchor.element.isConnected) return false
  const { top, height } = anchor.element.getBoundingClientRect()
  const shift = top + anchor.within * height - anchor.y
  if (Math.abs(shift) >= 1) window.scrollBy({ top: shift, behavior: 'instant' })
  return true
}

// 换字号或字体后正文整段重排，把正在读的那一段放回原来的高度。
// 字体文件、公式和图表随后还可能再改变高度，读者接手滚动之前继续对齐。
function holdReadingAnchor(anchor, column, onShift) {
  if (!returnToAnchor(anchor)) return undefined
  onShift()
  if (typeof ResizeObserver === 'undefined') return undefined
  const observer = new ResizeObserver(() => {
    if (returnToAnchor(anchor)) onShift()
  })
  function stop() {
    observer.disconnect()
    for (const event of READER_TAKEOVER_EVENTS) window.removeEventListener(event, stop, true)
  }
  for (const event of READER_TAKEOVER_EVENTS) window.addEventListener(event, stop, { capture: true, passive: true })
  observer.observe(column)
  return stop
}

export function useWideReadingLayout() {
  return useSyncExternalStore(watchWidth, isWideReadingLayout)
}

function ArticleSeries({ post, collapsible }) {
  const chain = post.continuation?.chain
  if (!Array.isArray(chain) || chain.length < 2) return null

  const current = chain.findIndex((item) => item.id === post.id)
  const title = post.category?.name ? `${post.category.name} · 系列连载` : '系列连载'
  const counter = `${String(Math.max(1, current + 1)).padStart(2, '0')} / ${String(chain.length).padStart(2, '0')}`
  const entries = (
    <ol className="article-series-list">
      {chain.map((item, index) => {
        const isCurrent = index === current
        const content = (
          <>
            <span className="article-series-number" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
            <span>{continuationLabel(item)}</span>
          </>
        )
        return (
          <li key={item.id}>
            {!isCurrent && item.url
              ? <Link className="article-series-link" to={item.url}>{content}</Link>
              : <span className="article-series-link" aria-current={isCurrent ? 'page' : undefined}>{content}</span>}
          </li>
        )
      })}
    </ol>
  )

  return collapsible ? (
    <details className="article-series" onKeyDown={closeOnEscape}>
      <summary title={title}><span>连载</span><span className="article-series-counter">{counter}</span></summary>
      {entries}
    </details>
  ) : (
    <nav className="article-series" aria-label={title}>
      <p className="article-series-heading"><span>{title}</span><span className="article-series-counter">{counter}</span></p>
      {entries}
    </nav>
  )
}

export function ArticleEndNavigation({ post, endId, back }) {
  const { state } = useLocation()
  const listState = state?.readingList?.path === '/posts' ? { readingList: state.readingList } : undefined
  const series = Array.isArray(post.continuation?.later) ? post.continuation.later : []
  const [first, ...later] = series.filter((item) => item?.url)
  const { next, previous } = post
  const choices = []
  if (first) choices.push({ item: first, label: first.url === next?.url ? '同系列续篇 · 下一篇' : '同系列续篇' })
  if (next?.url && next.url !== first?.url) choices.push({ item: next, label: '下一篇' })
  const more = later.filter((item) => item.url !== next?.url)
  const previousTitle = previous?.url ? continuationLabel(previous) : ''
  const returnsToList = back.to === '/posts' || back.to.startsWith('/posts?')

  return (
    <nav className="article-end-nav" aria-label="篇末阅读导航" id={endId} tabIndex={-1}>
      {choices.length > 0 && <h2 className="article-end-heading">继续阅读</h2>}
      {choices.map(({ item, label }, index) => {
        const title = continuationLabel(item)
        return (
          <Link key={item.url} className="article-end-row" to={item.url} state={listState}
            data-lead={index === 0 || undefined} data-long={isLongTitle(title) || undefined}>
            <span className="article-end-kind">{label}</span>
            <span className="article-end-title">{title}</span>
            <span className="article-end-arrow" aria-hidden="true">→</span>
          </Link>
        )
      })}
      <div className="article-end-actions">
        <Link className="article-end-return" to={returnsToList ? back.to : '/posts'}
          onClick={returnsToList ? back.onClick : undefined}>
          <span aria-hidden="true">←</span> 返回文章列表
        </Link>
        {previousTitle && (
          <Link to={previous.url} state={listState} title={previousTitle} aria-label={`上一篇 ${previousTitle}`}>
            上一篇
          </Link>
        )}
      </div>
      {more.length > 0 && (
        <details className="article-end-more" onKeyDown={closeOnEscape}>
          <summary><span aria-hidden="true">›</span>更多同系列文章（{more.length}）</summary>
          <ol>
            {more.map((item) => <li key={item.url}><Link to={item.url} state={listState}>{continuationLabel(item)}</Link></li>)}
          </ol>
        </details>
      )}
    </nav>
  )
}

function MobileArticleDirectory({ currentLabel, articleRef, children }) {
  const sheetId = useId()
  const trigger = useRef(null)
  const sheet = useRef(null)
  const readingPlace = useRef(null)
  const [{ open, instant }, setDirectory] = useState({ open: false, instant: false })

  function toggle(event) {
    if (!open) {
      const column = articleRef.current
      const header = column?.closest('.article-reading')?.querySelector('.site-header')
      readingPlace.current = { anchor: readingAnchor(column, header), top: window.scrollY }
    }
    setDirectory({ open: !open, instant: event.detail === 0 })
  }

  useLayoutEffect(() => {
    if (open) {
      const panel = sheet.current
      const active = panel.querySelector('[aria-current="location"]')
      if (active) {
        const inset = Math.min(92, Math.round(panel.clientHeight * 0.24))
        panel.scrollTop += active.getBoundingClientRect().top - panel.getBoundingClientRect().top - inset
      }
      // 键盘直接进入当前章，点按时焦点停在底栏，方便随时收起。
      const target = instant && active ? active : trigger.current
      target.focus({ preventScroll: true })
    } else if (readingPlace.current) {
      const { anchor, top } = readingPlace.current
      readingPlace.current = null
      if ((!anchor || !returnToAnchor(anchor)) && window.scrollY !== top) {
        window.scrollTo({ top, behavior: 'instant' })
      }
      trigger.current.focus({ preventScroll: true })
    }
  }, [open, instant])

  function handleKeys(event) {
    if (!open || event.defaultPrevented) return
    if (event.key === 'Escape') {
      event.preventDefault()
      setDirectory({ open: false, instant: true })
    }
    if (event.key === 'Tab') {
      const first = trigger.current
      const last = Array.from(sheet.current.querySelectorAll('a[href]')).at(-1) ?? first
      if (document.activeElement === (event.shiftKey ? first : last)) {
        event.preventDefault()
        const next = event.shiftKey ? last : first
        next.focus()
      }
    }
  }

  return (
    <div
      className="article-bottom-bar"
      data-open={open || undefined}
      data-instant={instant || undefined}
      role={open ? 'dialog' : undefined}
      aria-modal={open || undefined}
      aria-label={open ? '文章目录' : undefined}
      onKeyDown={handleKeys}
    >
      <div className="article-bottom-directory">
        <button
          type="button"
          className="article-directory-toggle"
          ref={trigger}
          aria-expanded={open}
          aria-controls={sheetId}
          onClick={toggle}
        >
          <span>{open ? '收起' : '目录'}</span>
          <span className="article-current-label" aria-hidden="true">{currentLabel}</span>
          <span className="article-outline-chevron" aria-hidden="true">⌃</span>
        </button>
      </div>
      <div className="article-contents-sheet" id={sheetId} ref={sheet} inert={!open}>
        {children}
      </div>
      <div
        className="article-directory-backdrop"
        aria-hidden="true"
        onClick={() => setDirectory({ open: false, instant: false })}
      />
    </div>
  )
}

function outlineIndexOf(items, hash) {
  if (!hash) return -1
  let id
  try { id = decodeURIComponent(hash.slice(1)) } catch { return -1 }
  return items.findIndex((item) => item.id === id)
}

function useArticlePosition(items, articleRef, textRef, barRef, jumpKey, jumpHash) {
  const [position, setPosition] = useState({ index: 0, percent: 0 })

  useEffect(() => {
    const article = articleRef.current
    const text = textRef.current
    const bar = barRef.current
    if (!article || !text || !bar) return undefined

    const anchors = new Map(Array.from(article.querySelectorAll('[id]'), (element) => [element.id, element]))
    const targets = items.map(({ id }) => anchors.get(id))
    // 跳到某一节后，标题停在页顶，紧随其后的小节也落进判定区，高亮会滑到下一项。
    // 读者自己滚动之前，高亮留在跳到的那一项；标题整段离开视口时也交还给滚动判定。
    let pinned = outlineIndexOf(items, jumpHash)
    let pinSeen = false
    function release() {
      pinned = -1
      for (const event of READER_TAKEOVER_EVENTS) window.removeEventListener(event, release, true)
    }
    if (pinned >= 0) {
      for (const event of READER_TAKEOVER_EVENTS) {
        window.addEventListener(event, release, { capture: true, passive: true })
      }
    }

    let frame = 0
    function update() {
      frame = 0
      const height = window.innerHeight
      const threshold = Math.min(208, Math.round(height * 0.25))
      const atBottom = window.scrollY > 40 && window.scrollY + height >= document.documentElement.scrollHeight - 3
      let current = 0
      for (const [index, target] of targets.entries()) {
        if (target && target.getBoundingClientRect().top <= threshold) current = index
      }
      if (atBottom) current = items.length - 1
      if (pinned >= 0) {
        const bounds = targets[pinned]?.getBoundingClientRect()
        const visible = Boolean(bounds) && bounds.top < height && bounds.bottom > 0
        if (visible) pinSeen = true
        if (!bounds || (pinSeen && !visible)) release()
        else current = pinned
      }

      const rect = text.getBoundingClientRect()
      const total = Math.max(1, rect.height - height * 0.55)
      const ratio = Math.min(1, Math.max(0, height * 0.22 - rect.top) / total)
      const percent = Math.round(ratio * 100)
      bar.style.transform = `scaleX(${ratio.toFixed(4)})`
      bar.classList.toggle('is-active', window.scrollY > 48 && rect.height > height * 0.8)
      setPosition((previous) => previous.index === current && previous.percent === percent
        ? previous : { index: current, percent })
    }
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update) }
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(schedule)
    observer?.observe(article)
    observer?.observe(text)
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    schedule()
    return () => {
      release()
      cancelAnimationFrame(frame)
      observer?.disconnect()
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
    }
  }, [items, articleRef, textRef, barRef, jumpKey, jumpHash])

  return position
}

export function ArticleContents({ post, wide, frontId, endId, photoStops, articleRef, textRef, backLink }) {
  const { pathname, search, hash, state, key } = useLocation()
  const outlineId = useId()
  const rail = useRef(null)
  const progress = useRef(null)
  const [pinned, setPinned] = useState(false)

  const items = useMemo(() => {
    const headings = normalizeOutline(post.outline)
    return [
      { id: frontId, label: '开头', level: 2 },
      ...(headings.length ? headings : photoStops),
      { id: endId, label: '结尾', level: 2 },
    ]
  }, [post.outline, frontId, endId, photoStops])
  const { index: current, percent } = useArticlePosition(items, articleRef, textRef, progress, key, hash)
  const remaining = Math.max(1, Math.ceil(post.reading_minutes * (100 - percent) / 100))

  // 长目录超出侧栏时，让当前刻度跟着正文留在侧栏视野里；读者正在侧栏里翻看时不抢。
  useEffect(() => {
    const aside = rail.current
    if (!wide || !aside || aside.scrollHeight <= aside.clientHeight + 1) return
    if (aside.matches(':hover') || aside.contains(document.activeElement)) return
    const active = aside.querySelector('.article-outline-links [aria-current="location"]')
    if (!active) return
    const bounds = aside.getBoundingClientRect()
    const { top, bottom } = active.getBoundingClientRect()
    const margin = Math.min(96, bounds.height * 0.2)
    if (top >= bounds.top + margin && bottom <= bounds.bottom - margin) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    aside.scrollTo({
      top: Math.max(0, aside.scrollTop + top - bounds.top - bounds.height * 0.4),
      behavior: reduced ? 'auto' : 'smooth',
    })
  }, [current, wide])

  const links = (
    <nav id={outlineId} className="article-outline-links" aria-label="文章目录">
      <ol>
        {items.map(({ id, label, level }, index) => (
          <li key={id} data-depth={level - 2} data-read={index < current || undefined}>
            <Link
              to={{ pathname, search, hash: `#${encodeURIComponent(id)}` }}
              state={state}
              aria-current={current === index ? 'location' : undefined}
            >
              <span className="article-outline-tick" aria-hidden="true" />
              <span className="article-outline-label">{label}</span>
              {!wide && current === index && <span className="article-directory-now" aria-hidden="true">正在读</span>}
            </Link>
          </li>
        ))}
      </ol>
    </nav>
  )
  const readout = (
    <p className="article-readout">
      <span>已读 {percent}%</span>
      {post.reading_minutes > 0 && <span>{percent >= 98 ? '已读完' : `余 ${remaining} 分钟`}</span>}
    </p>
  )

  return (
    <>
      <div className="article-progress" ref={progress} aria-hidden="true" />
      {wide ? (
        <aside className="article-left-rail" aria-label="文章导览" ref={rail}>
          {backLink}
          <div
            className="article-outline"
            data-pinned={pinned || undefined}
            onKeyDown={(event) => {
              if (event.key !== 'Escape' || !pinned) return
              event.preventDefault()
              setPinned(false)
              event.currentTarget.querySelector('button')?.focus({ preventScroll: true })
            }}
          >
            <button
              className="article-outline-toggle"
              type="button"
              aria-expanded={pinned}
              aria-controls={outlineId}
              onClick={() => setPinned((value) => !value)}
            >
              <span>目录</span><span className="article-outline-chevron" aria-hidden="true">›</span>
            </button>
            {links}
            {readout}
          </div>
          <ArticleSeries post={post} collapsible />
        </aside>
      ) : (
        <MobileArticleDirectory key={key} currentLabel={items[current]?.label} articleRef={articleRef}>
          {links}
          {readout}
          <ArticleSeries post={post} />
        </MobileArticleDirectory>
      )}
    </>
  )
}

export function ArticleReadingSettings({ size, font, setSize, setFont, articleRef }) {
  const panel = useRef(null)
  const anchor = useRef(null)
  const fontGroup = useId()
  const sizeGroup = useId()
  useDismissOnOutsidePress(panel)
  const openedAt = useDismissAfterScroll(panel)

  function keepReadingPlace(update, value) {
    anchor.current = readingAnchor(articleRef?.current, panel.current?.closest('.site-header'))
    update(value)
  }

  useLayoutEffect(() => {
    const saved = anchor.current
    anchor.current = null
    if (!saved || !articleRef?.current) return undefined
    // 正文移回原处不算读者往下读，排版浮层照常开着。
    return holdReadingAnchor(saved, articleRef.current, () => {
      if (openedAt.current !== null) openedAt.current = window.scrollY
    })
  }, [size, font, articleRef, openedAt])

  return (
    <details className="article-typeset" ref={panel} onKeyDown={closeOnEscape}>
      <summary className="site-tool-btn article-typeset-toggle">
        <span aria-hidden="true" className="article-typeset-glyph">Aa</span>
        <span>排版</span>
      </summary>
      <div className="article-typeset-sheet">
        <fieldset className="article-typeset-field">
          <legend>字体</legend>
          {READING_FONTS.map(({ value, label }) => (
            <label key={value} className="article-typeset-opt">
              <input
                type="radio"
                name={fontGroup}
                value={value}
                checked={font === value}
                className="ps-sr-only"
                onChange={() => keepReadingPlace(setFont, value)}
              />
              <span>{label}</span>
            </label>
          ))}
        </fieldset>

        <fieldset className="article-typeset-field">
          <legend>字号</legend>
          {READING_SIZES.map(({ value, label }) => (
            <label key={value} className="article-typeset-opt">
              <input
                type="radio"
                name={sizeGroup}
                value={value}
                checked={size === value}
                className="ps-sr-only"
                onChange={() => keepReadingPlace(setSize, value)}
              />
              <span>{label}</span>
            </label>
          ))}
        </fieldset>
      </div>
    </details>
  )
}
