import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { READING_FONTS, READING_SIZES } from '../data/useReadingSettings.js'
import { StudioInkMark } from './StudioInkMarks.jsx'

const wideQuery = '(min-width: 1170px)'
const isWide = () => window.matchMedia(wideQuery).matches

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
    const label = typeof item?.label === 'string' ? item.label.trim() : ''
    const level = Number(item?.level)
    if (!id || !label || ![2, 3, 4].includes(level) || seen.has(id)) continue
    seen.add(id)
    items.push({ id, label, level })
  }
  return items
}

function closeOnEscape(event) {
  const details = event.currentTarget
  if (event.key === 'Escape' && details.open) {
    event.preventDefault()
    details.open = false
    details.querySelector('summary').focus()
  }
}

function collapseOutline(event) {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  const details = event.currentTarget.closest('details')
  if (details) details.open = false
}

function useActiveHeading(items, enabled) {
  const [activeId, setActiveId] = useState('')
  const ids = useMemo(() => items.map(({ id }) => id), [items])

  useEffect(() => {
    if (!enabled || !ids.length) return undefined
    let frame = 0
    function update() {
      frame = 0
      const threshold = Math.min(240, Math.round(window.innerHeight * 0.28))
      const atBottom = window.scrollY > 40
        && window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 24
      let current = ''
      let lastVisible = ''
      for (const id of ids) {
        const element = document.getElementById(id)
        if (!element) continue
        const top = element.getBoundingClientRect().top
        if (top <= window.innerHeight) lastVisible = id
        if (top <= threshold) current = id
      }
      if (atBottom && lastVisible) current = lastVisible
      setActiveId((previous) => (previous === current ? previous : current))
    }
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update) }
    schedule()
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
    }
  }, [ids, enabled])

  return enabled ? activeId : ''
}

export function ArticleOutline({ outline }) {
  const { pathname, search, hash } = useLocation()
  const wide = useSyncExternalStore(watchWidth, isWide)
  const items = useMemo(() => normalizeOutline(outline), [outline])
  const scrolledId = useActiveHeading(items, wide)
  if (!items.length) return null

  const firstLevel = Math.min(...items.map(({ level }) => level))
  const links = (
    <nav aria-label="文章目录" className="article-outline-links">
      <ul>
        {items.map(({ id, label, level }) => {
          const fragment = `#${encodeURIComponent(id)}`
          const current = scrolledId ? scrolledId === id : hash === fragment
          return (
            <li key={id} data-depth={level - firstLevel}>
              <Link to={{ pathname, search, hash: fragment }} onClick={collapseOutline}
                aria-current={current ? 'location' : undefined}>{label}</Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )

  return wide
    ? <aside className="article-outline"><p>目录</p>{links}</aside>
    : <details className="article-outline" onKeyDown={closeOnEscape}>
        <summary className="wood-tool-btn article-tool-toggle">
          <StudioInkMark name="list" size={19} />
          <span>目录</span>
        </summary>
        {links}
      </details>
}

function ReadingChoice({ label, options, selected, onSelect }) {
  const name = useId()
  return (
    <fieldset>
      <legend>{label}</legend>
      <div className="wood-seg">
        {options.map(({ value, label }) => (
          <label className="wood-seg-btn article-setting-option" key={value} data-value={value}>
            <input type="radio" name={name} value={value} checked={selected === value}
              className="ps-sr-only" onChange={() => onSelect(value)} />
            <span>{label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

export function ReadingProgress({ targetRef }) {
  const barRef = useRef(null)

  useEffect(() => {
    let frame = 0
    function update() {
      frame = 0
      const bar = barRef.current
      const target = targetRef?.current
      if (!bar || !target) return
      const rect = target.getBoundingClientRect()
      const total = Math.max(1, target.offsetHeight - window.innerHeight * 0.55)
      const scrolled = Math.max(0, window.innerHeight * 0.2 - rect.top)
      const ratio = Math.min(1, scrolled / total)
      const visible = window.scrollY > 48 && target.offsetHeight > window.innerHeight * 0.8
      bar.style.transform = `scaleX(${ratio.toFixed(4)})`
      bar.classList.toggle('is-active', visible)
    }
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update) }
    schedule()
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
    }
  }, [targetRef])

  return <div className="article-progress" ref={barRef} aria-hidden="true" />
}

export function ReadingSettings({ size, font, setSize, setFont }) {
  return (
    <details className="article-settings" onKeyDown={closeOnEscape}>
      <summary className="wood-tool-btn article-tool-toggle">
        <StudioInkMark name="settings" size={19} />
        <span>阅读设置</span>
      </summary>
      <div className="article-setting-panel">
        <ReadingChoice label="字号" options={READING_SIZES} selected={size} onSelect={setSize} />
        <ReadingChoice label="字形" options={READING_FONTS} selected={font} onSelect={setFont} />
      </div>
    </details>
  )
}
