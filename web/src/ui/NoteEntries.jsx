import { Link } from 'react-router-dom'
import { dateLabel } from '../data/feedFormat.js'
import { PublicImage } from '../media/PublicImage.jsx'
import { State } from './Primitives.jsx'
import '../styles/notes.css'

export function NoteEntry({ note, compact = false, onOpen }) {
  const { title, content_excerpt: excerpt, visual_count: count, display_media: photo } = note
  const photoCount = count ? `${count} 张照片` : ''

  if (compact) {
    return (
      <Link className="note-entry note-entry--compact" to={note.url} data-note-id={note.id} onClick={onOpen}>
        <div className="note-entry-top">
          <time dateTime={note.semantic_time}>{dateLabel(note.semantic_time)}</time>
          <span className="note-entry-arrow" aria-hidden="true">→</span>
        </div>
        <div className="note-entry-copy">
          {title && <h3>{title}</h3>}
          {excerpt ? <p className="note-entry-excerpt">{excerpt}</p> : !title && <h3>{photoCount || '查看随记'}</h3>}
        </div>
        {(title || excerpt) && photoCount && <p className="note-entry-meta">{photoCount}</p>}
      </Link>
    )
  }

  return (
    <Link className="note-entry" to={note.url} data-note-id={note.id} onClick={onOpen}>
      <div className="note-entry-copy">
        {title && <h3>{title}</h3>}
        {excerpt ? <p className="note-entry-excerpt">{excerpt}</p> : !title && <h3>{photoCount || '查看随记'}</h3>}
        {(title || excerpt) && photoCount && <p className="note-entry-meta">{photoCount}</p>}
      </div>
      {photo && (
        <div className="note-entry-photo">
          <PublicImage media={photo} alt="" thumbnailOnly />
        </div>
      )}
      <span className="note-entry-arrow" aria-hidden="true">→</span>
    </Link>
  )
}

export function RecentNotes({ page }) {
  const { items, error, reload } = page
  if (!items.length && !error) return null
  return (
    <section className="recent-notes" aria-labelledby="recent-notes-heading">
      <div className="ps-rule-head recent-notes-head">
        <h2 id="recent-notes-heading" className="ps-eyebrow">最近的随记</h2>
        <Link className="recent-notes-all" to="/notes">
          <span>全部随记</span>
          <span className="recent-notes-all-arrow" aria-hidden="true">→</span>
        </Link>
      </div>
      {error ? (
        <State kind="error">随记加载失败。 <button className="wood-mini-btn" type="button" onClick={() => void reload()}>重试</button></State>
      ) : (
        <ul className="recent-notes-list">
          {items.map((note) => <li key={note.id}><NoteEntry note={note} compact /></li>)}
        </ul>
      )}
    </section>
  )
}
