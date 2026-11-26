import { Link } from 'react-router-dom'
import { dateLabel, dayOfMonthLabel, postTime } from '../data/feedFormat.js'
import '../styles/browse.css'

export function entryDisplayTitle(entry, time) {
  if (entry.title) return { text: entry.title, isFallback: false }
  if (entry.post_type === 'note') {
    const firstLine = entry.content_excerpt?.split('\n').map((line) => line.trim()).find(Boolean)
    if (firstLine) {
      const clipped = firstLine.length > 64 ? `${firstLine.slice(0, 64)}…` : firstLine
      return { text: clipped, isFallback: true }
    }
    return { text: `${dateLabel(time)}的随记`, isFallback: true }
  }
  return { text: '没有标题的文章', isFallback: false }
}

export function entryExcerpt(entry, titleInfo) {
  const raw = entry.content_excerpt?.trim()
  if (!raw) {
    return entry.post_type === 'note' && !entry.title ? '只留了照片的随记' : ''
  }
  // 无标题随记已把首行当标题，避免下一行立刻重复同一句话。
  if (titleInfo.isFallback) {
    const lines = raw.split('\n').map((line) => line.trim()).filter(Boolean)
    if (lines.length <= 1 && raw.length <= 64) return ''
    if (lines.length > 1) return lines.slice(1).join(' ')
    return raw.slice(64).trim()
  }
  return raw
}

export function BrowseEntry({ entry, compactDate = false, onOpen }) {
  const time = postTime(entry)
  const isNote = entry.post_type === 'note'
  const titleInfo = entryDisplayTitle(entry, time)
  const excerpt = entryExcerpt(entry, titleInfo)
  const place = entry.show_location ? [entry.location, entry.mood].filter(Boolean).join(' · ') : ''
  const longTitle = titleInfo.text.length > 56

  return (
    <Link
      className="browse-entry"
      to={entry.url}
      data-entry-id={entry.id}
      data-kind={entry.post_type}
      onClick={onOpen}
    >
      <div className="browse-entry-date" data-compact={compactDate || undefined}>
        <time dateTime={time || undefined}>
          {compactDate ? dayOfMonthLabel(time) : dateLabel(time)}
        </time>
        <span className={`browse-entry-kind${isNote ? ' is-note' : ''}`}>
          {isNote ? '随记' : '文章'}
        </span>
      </div>

      <div className="browse-entry-body">
        <h3 className="browse-entry-title" data-long={longTitle || undefined} data-serif={titleInfo.isFallback || undefined}>
          {titleInfo.text}
        </h3>
        {excerpt && <p className="browse-entry-excerpt">{excerpt}</p>}
        {place && <p className="browse-entry-place">{place}</p>}
      </div>

      <span className="browse-entry-arrow" aria-hidden="true">→</span>
    </Link>
  )
}

export function BrowseEntryList({ items, compactDate = false, onOpen, className = '' }) {
  if (!items?.length) return null
  return (
    <ul className={`browse-list ${className}`.trim()}>
      {items.map((entry) => (
        <li key={`${entry.post_type}-${entry.id}`}>
          <BrowseEntry entry={entry} compactDate={compactDate} onOpen={onOpen} />
        </li>
      ))}
    </ul>
  )
}
