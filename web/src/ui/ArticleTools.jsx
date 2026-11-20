import { useId, useSyncExternalStore } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { READING_FONTS, READING_SIZES } from '../data/useReadingSettings.js'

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

export function ArticleOutline({ outline }) {
  const { pathname, search, hash } = useLocation()
  const wide = useSyncExternalStore(watchWidth, isWide)
  const items = normalizeOutline(outline)
  if (!items.length) return null

  const firstLevel = Math.min(...items.map(({ level }) => level))
  const links = (
    <nav aria-label="文章目录" className="article-outline-links">
      <ul>
        {items.map(({ id, label, level }) => {
          const fragment = `#${encodeURIComponent(id)}`
          return (
            <li key={id} data-depth={level - firstLevel}>
              <Link to={{ pathname, search, hash: fragment }} onClick={collapseOutline}
                aria-current={hash === fragment ? 'location' : undefined}>{label}</Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )

  return wide
    ? <aside className="article-outline"><p>目录</p>{links}</aside>
    : <details className="article-outline" onKeyDown={closeOnEscape}>
        <summary className="ps-chip article-tool-toggle">目录</summary>
        {links}
      </details>
}

function ReadingChoice({ label, options, selected, onSelect }) {
  const name = useId()
  return (
    <fieldset>
      <legend>{label}</legend>
      <div className="ps-tabs">
        {options.map(({ value, label }) => (
          <label className="ps-tab article-setting-option" key={value} data-value={value}>
            <input type="radio" name={name} value={value} checked={selected === value}
              className="ps-sr-only" onChange={() => onSelect(value)} />
            <span>{label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

export function ReadingSettings({ size, font, setSize, setFont }) {
  return (
    <details className="article-settings" onKeyDown={closeOnEscape}>
      <summary className="ps-chip article-tool-toggle">阅读设置</summary>
      <div className="article-setting-panel">
        <ReadingChoice label="字号" options={READING_SIZES} selected={size} onSelect={setSize} />
        <ReadingChoice label="字形" options={READING_FONTS} selected={font} onSelect={setFont} />
      </div>
    </details>
  )
}
