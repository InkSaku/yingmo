import { useLayoutEffect, useRef, useState } from 'react'
import { Header } from '../app/Shell.jsx'
import { restoreReadingPosition, saveReadingPosition } from '../app/readingPosition.js'
import { dayDetail, dayLabel, groupByDay } from '../data/feedFormat.js'
import { useNotes } from '../data/useNotes.js'
import { useReveal, useSettle } from '../motion/usePaperMotion.js'
import { NoteEntry } from '../ui/NoteEntries.jsx'
import { PaginationButton } from '../ui/PaginationButton.jsx'
import { InkDropSticker, State } from '../ui/Primitives.jsx'
import { SiteFooter } from '../ui/SiteFooter.jsx'

export default function NotesPage() {
  const root = useRef(null)
  const list = useRef(null)
  const title = useRef(null)
  const [position] = useState(() => window.history.state?.yingmoNotes)
  const pendingReturn = useRef(position)
  const page = useNotes(position?.count)
  const { items, error, loading } = page

  useSettle(root)
  useReveal(root)
  useLayoutEffect(() => {
    if (!position) window.scrollTo({ top: 0, behavior: 'instant' })
  }, [position])
  useLayoutEffect(() => {
    const saved = pendingReturn.current
    if (!saved || loading || error) return
    pendingReturn.current = null
    const entry = list.current?.querySelector(`[data-note-id="${saved.noteId}"]`)
    if (entry) restoreReadingPosition(entry, saved.offset)
    else title.current?.focus({ preventScroll: true })
  }, [loading, error])

  function rememberNote(event) {
    const entry = event.currentTarget
    saveReadingPosition(event, 'yingmoNotes', {
      noteId: entry.dataset.noteId, offset: entry.getBoundingClientRect().top, count: items.length,
    })
  }

  return (
    <div className="paper" ref={root}>
      <Header navigation />
      <main className="ps-container notes-page" id="main" tabIndex={-1}>
        <header className="notes-hero">
          <h1 ref={title} tabIndex={-1} className="ps-page-title notes-hero-title">
            <span className="notes-title-top">
              <span>随记</span>
              <InkDropSticker className="notes-sticker" tilt="-7deg" />
            </span>
            <span className="ps-line-mask notes-title-mask">
              <span className="notes-title-bottom ps-rise">零碎的念头</span>
            </span>
          </h1>
          <div className="notes-intro-bar ps-fade-up">
            <p>零碎的想法、随手拍下的光影，和还没长成文章的片段。</p>
            <span className="notes-timezone">按北京时间排列</span>
          </div>
        </header>
        <div className="notes-timeline" ref={list} aria-busy={loading}>
          {groupByDay(items).map((day) => (
            <section className="note-day ps-reveal" key={day.key} aria-labelledby={`noteday-${day.key}`}>
              <div className="note-day-date">
                <h2 id={`noteday-${day.key}`}><time dateTime={day.time}>{dayLabel(day.time)}</time></h2>
                <p>{dayDetail(day.time)}</p>
              </div>
              <ul className="note-day-entries">
                {day.items.map((note) => <li key={note.id}><NoteEntry note={note} onOpen={rememberNote} /></li>)}
              </ul>
            </section>
          ))}
          {loading && !items.length && <p className="ps-muted" role="status">正在翻找随记…</p>}
          {error && <State kind="error">随记加载失败。{error.message}</State>}
          {!loading && !items.length && !error && <State>还没有公开发布的随记。</State>}
          <PaginationButton page={page} count={items.length} areaRef={list}
            entrySelector=".note-entry" titleRef={title} className="notes-more" />
        </div>
        <SiteFooter />
      </main>
    </div>
  )
}
