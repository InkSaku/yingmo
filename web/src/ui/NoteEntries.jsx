import { useId } from 'react'
import { Link } from 'react-router-dom'
import { clockTime, dateLabel, noteDayDate, postTime } from '../data/feedFormat.js'
import { isLongTitle, isPortraitMedia, postPlaceLabel } from '../data/postsStream.js'
import { PublicImage, publicImageAspectRatio, publicImagePath } from '../media/PublicImage.jsx'
import { Phrases } from './Phrases.jsx'

function previewPhoto(note) {
  const photo = note.display_media
  return publicImagePath(photo) && !photo.is_illustration && !photo.is_notebook_diagram ? photo : null
}

function noteExcerpt(note, photo) {
  return note.content_excerpt?.trim() || photo?.caption?.trim()
}

function NoteTime({ time }) {
  const clock = clockTime(time)
  return clock && <time className="note-clock" dateTime={time}>{clock}</time>
}

function NoteSummary({ note, photo, variant = 'line', onOpen, linkState }) {
  const label = useId()
  const time = postTime(note)
  const place = postPlaceLabel(note)
  const excerpt = noteExcerpt(note, photo)
  const title = note.title || (!excerpt && '查看随记')
  const photoCount = note.visual_count > 1 || (note.visual_count > 0 && !photo)
  const line = variant === 'line'

  return (
    <Link className={`note-entry note-entry--${variant}`} to={note.url} state={linkState}
      aria-labelledby={label} data-note-id={note.id} onClick={onOpen}>
      {line ? <span className="note-entry-plus" aria-hidden="true">+</span> : <NoteTime time={time} />}
      <div className="note-entry-copy">
        {title && <h3 id={label} className="note-entry-title" data-long={isLongTitle(title) || undefined}><Phrases text={title} /></h3>}
        {excerpt && <p id={title ? undefined : label} className="note-entry-excerpt">{excerpt}</p>}
        {(place || photoCount) && (
          <p className="note-entry-meta">
            {place && <span>{place}</span>}
            {photoCount && <span className="note-photo-count">{note.visual_count} 张照片 <span aria-hidden="true">→</span></span>}
          </p>
        )}
      </div>
      {line && <NoteTime time={time} />}
    </Link>
  )
}

function NoteSpread({ note, photo, featured, companion, onOpen, linkState }) {
  const portrait = isPortraitMedia(photo)
  const photoOnly = !note.title && !noteExcerpt(note, photo)
  const time = postTime(note)
  const place = postPlaceLabel(note)
  const label = photo.alt_text?.trim() || '照片随记'
  const count = note.visual_count

  // 带文字的随记，照片和正文通向同一条：键盘只停在正文上，一条按一次 Tab；读屏照常读到照片链接。
  return (
    <div className="note-spread" data-portrait={portrait || undefined} data-featured={featured || undefined}
      data-photo-only={photoOnly || undefined}>
      <Link className={photoOnly ? 'note-spread-photo note-entry note-entry--photo-only' : 'note-spread-photo'}
        to={note.url} state={linkState} data-note-id={note.id} data-note-photo={!photoOnly || undefined}
        tabIndex={photoOnly ? undefined : -1}
        aria-label={photoOnly ? `${dateLabel(time)} · ${label}` : `查看${note.title ? `《${note.title}》的` : '这条随记的'}照片`}
        onClick={onOpen} style={{ '--note-photo-ratio': publicImageAspectRatio(photo) }}>
        <span className="note-print"><PublicImage media={photo} /></span>
        {photoOnly && (
          <div className="note-entry-meta">
            <NoteTime time={time} />
            {place && <span>{place}</span>}
            {count > 1 && <span className="note-photo-count">{count} 张照片 <span aria-hidden="true">→</span></span>}
          </div>
        )}
      </Link>
      {(!photoOnly || companion) && (
        <div className="note-spread-notes">
          {!photoOnly && <NoteSummary note={note} photo={photo} variant="caption" onOpen={onOpen} linkState={linkState} />}
          {companion && <NoteSummary note={companion} variant="aside" onOpen={onOpen} linkState={linkState} />}
        </div>
      )}
    </div>
  )
}

export function NoteDay({ day, onOpen, linkState }) {
  const date = noteDayDate(day.time)
  const headingId = `noteday-${day.key}`
  const entries = day.items.map((note) => ({ note, photo: previewPhoto(note) }))
  const featured = entries.findIndex(({ photo }) => photo)
  const next = entries[featured + 1]
  const companion = featured >= 0 && next && !next.photo ? next.note : null
  const leadingPortrait = featured === 0 && isPortraitMedia(entries[0].photo)

  return (
    <section className="note-day" data-leading-portrait={leadingPortrait || undefined} aria-labelledby={headingId}>
      <h2 id={headingId} className="note-day-date">
        {date ? (
          <time dateTime={day.time}>
            <span className="ps-sr-only">{date.label}</span>
            <span aria-hidden="true" className="note-day-number">{date.number}</span>
            <span aria-hidden="true" className="note-day-detail">
              {date.year && <span className="note-day-year">{date.year} 年</span>}
              <span>{date.month}</span>
              <span className="note-day-dot"> · </span>
              <span>{date.weekday}</span>
            </span>
          </time>
        ) : '时间未记录'}
      </h2>
      <div className="note-day-entries" data-text-only={featured < 0 || undefined}>
        {entries.map(({ note, photo }, index) => {
          if (note === companion) return null
          return photo
            ? <NoteSpread key={note.id} note={note} photo={photo} featured={index === featured}
              companion={index === featured ? companion : null} onOpen={onOpen} linkState={linkState} />
            : <NoteSummary key={note.id} note={note} onOpen={onOpen} linkState={linkState} />
        })}
      </div>
    </section>
  )
}
