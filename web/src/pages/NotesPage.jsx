import { useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../app/auth/use-auth.js'
import { Header } from '../app/Shell.jsx'
import { readingListLinkState, restoreReadingPosition, saveReadingPosition } from '../app/readingPosition.js'
import { groupByDay } from '../data/feedFormat.js'
import { useNotes } from '../data/useNotes.js'
import { NoteDay } from '../ui/NoteEntries.jsx'
import { NoteColophon, NoteFolioState } from '../ui/NoteFolio.jsx'
import { PaginationButton } from '../ui/PaginationButton.jsx'
import { Soft } from '../ui/Soft.jsx'
import { useArrival } from '../ui/useArrival.js'
import '../styles/notes.css'

// 随记在路上（D-117、D-201）：照着「一天」的版面，日期、照片和两条随记先虚着排好。
function NotesSkeleton() {
  return (
    <div className="wait-skel note-day" aria-hidden="true">
      <div className="note-day-date">
        <time>
          <span className="note-day-number"><Soft chars={2} /></span>
          <span className="note-day-detail"><Soft chars={7} turn={1} /></span>
        </time>
      </div>
      <div className="note-day-entries">
        <div className="note-spread" data-portrait="" data-featured="">
          <div className="note-spread-photo"><span className="note-print"><i className="latent notes-skel-print" /></span></div>
          <div className="note-spread-notes">
            <div className="note-entry note-entry--caption">
              <span className="note-clock"><Soft chars={3} turn={2} /></span>
              <p className="note-entry-title"><Soft chars={9} turn={2} /></p>
              <p className="note-entry-excerpt"><Soft chars={52} turn={3} /></p>
            </div>
          </div>
        </div>
        <div className="note-entry note-entry--line">
          <span className="note-entry-plus">+</span>
          <div className="note-entry-copy">
            <p className="note-entry-title"><Soft chars={11} turn={5} /></p>
            <p className="note-entry-excerpt"><Soft chars={44} turn={6} /></p>
          </div>
        </div>
      </div>
    </div>
  )
}

export default function NotesPage() {
  const list = useRef(null)
  const title = useRef(null)
  const focusAfterRetry = useRef(false)
  const [position] = useState(() => window.history.state?.yingmoNotes)
  const pendingReturn = useRef(position)
  const page = useNotes(position?.count)
  const { items, error, loading } = page
  const linkState = readingListLinkState('/notes')
  const { status, user } = useAuth()
  const isAuthor = status === 'authenticated' && user?.role === 'system_admin'

  useLayoutEffect(() => {
    if (!position) window.scrollTo({ top: 0, behavior: 'instant' })
  }, [position])

  useLayoutEffect(() => {
    const saved = pendingReturn.current
    if (!saved || loading || error) return
    pendingReturn.current = null
    const id = CSS.escape(String(saved.noteId))
    const entry = (saved.photo && list.current?.querySelector(`[data-note-photo][data-note-id="${id}"]`))
      || list.current?.querySelector(`.note-entry[data-note-id="${id}"]`)
    if (entry) restoreReadingPosition(entry, saved.offset)
    else title.current?.focus({ preventScroll: true })
  }, [loading, error])

  useLayoutEffect(() => {
    if (loading || !focusAfterRetry.current) return
    focusAfterRetry.current = false
    if (!error && document.activeElement === document.body) {
      const target = list.current?.querySelector('.note-entry') || title.current
      target?.focus()
    }
  }, [loading, error])

  function retryList(event) {
    if (loading) return
    focusAfterRetry.current = document.activeElement === event.currentTarget
    void page.loadNextPage()
  }

  function rememberNote(event) {
    const entry = event.currentTarget
    saveReadingPosition(event, 'yingmoNotes', {
      noteId: entry.dataset.noteId, photo: entry.hasAttribute('data-note-photo'),
      offset: entry.getBoundingClientRect().top, count: items.length,
    })
  }

  const days = groupByDay(items)
  const initialError = Boolean(error) && items.length === 0
  const countSummary = items.length > 0 ? `已显示 ${items.length} 条随记，按北京时间分天` : ''
  const waiting = loading && !error && !items.length
  const arrived = useArrival(waiting)

  return (
    <div className="notes-reading">
      <Header navigation />
      <main className="notes-page" id="main" tabIndex={-1} aria-busy={waiting || undefined}>
        <header className="notes-masthead">
          <h1 ref={title} tabIndex={-1} className="notes-masthead-title">随记</h1>
        </header>
        <span className="ps-sr-only" role="status">{countSummary}</span>
        <div className="notes-spreads" ref={list} aria-busy={loading} data-arrival={arrived || undefined}>
          {waiting && <p className="ps-sr-only" role="status">正在加载随记…</p>}
          {waiting && <NotesSkeleton />}
          {!loading && !items.length && !error && (
            <NoteFolioState>
              {/* 只有作者看得到的写作入口，是 D-081「后台入口统一放在索引里」的例外（D-107）。 */}
              {isAuthor && (
                <Link className="note-solid-action" to="/studio/notes/new">
                  写一条随记 <span aria-hidden="true">→</span>
                </Link>
              )}
            </NoteFolioState>
          )}
          {initialError && <NoteFolioState kind="error" loading={loading} onRetry={retryList} />}
          {days.map((day) => <NoteDay key={day.key} day={day} onOpen={rememberNote} linkState={linkState} />)}
          {items.length > 0 && (
            <PaginationButton variant="paper" page={page} count={items.length} areaRef={list}
              entrySelector=".note-entry" titleRef={title} className="notes-more" errorPrefix="随记加载失败。" />
          )}
        </div>
        <NoteColophon />
      </main>
    </div>
  )
}
