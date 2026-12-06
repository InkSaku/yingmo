import '@fontsource/noto-serif-sc/200.css'
import '@fontsource/noto-serif-sc/300.css'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { useFocusAfterPending, useReadingListReturn, visitReadingAnchor } from '../app/readingPosition.js'
import { Header } from '../app/Shell.jsx'
import { renderMarkdown } from '../content/MarkdownContent.jsx'
import { clockTime, dateLabel, postTime } from '../data/feedFormat.js'
import { isLongTitle, postPlaceLabel } from '../data/postsStream.js'
import { useNote } from '../data/useNote.js'
import { NotePhotoSequence } from '../media/NotePhotoSequence.jsx'
import { PhotoGallery } from '../media/PhotoGallery.jsx'
import { NoteColophon, NoteFolioState } from '../ui/NoteFolio.jsx'
import { TaxonomyStrip } from '../ui/TaxonomyStrip.jsx'
import '../styles/notes.css'

function NoteReturn({ onClick }) {
  return (
    <Link className="note-text-action" to="/notes" onClick={onClick}>
      <span aria-hidden="true">←</span> 返回随记
    </Link>
  )
}

function NoteContent({ note, onReturn, contentRef, titleRef }) {
  const [photoIndex, setPhotoIndex] = useState(0)
  const timestamp = postTime(note)
  const clock = clockTime(timestamp)
  const place = postPlaceLabel(note)
  const gallery = note.gallery_media
  const { content, photos } = useMemo(() => {
    const markdown = renderMarkdown({ html: note.rendered_html, media: note.bound_media, title: note.title, paperCode: true })
    return { content: markdown.content, photos: [...markdown.photos, ...gallery.map((media) => ({ media }))] }
  }, [note, gallery])

  function selectLightboxPhoto(id) {
    const index = gallery.findIndex((media) => media.id === id)
    if (index >= 0) setPhotoIndex(index)
  }

  const dateStamp = timestamp && (
    <time dateTime={timestamp}>{dateLabel(timestamp)}{clock && <span className="note-clock">{clock}</span>}</time>
  )

  return (
    <div className="notes-reading">
      <Header navigation />
      <main className="note-page" id="main" tabIndex={-1}>
        <PhotoGallery as="article" className="note-content" photos={photos} lightboxVariant="article"
          onClosePhoto={selectLightboxPhoto}>
          <header className="note-detail-front">
            <NoteReturn onClick={onReturn} />
            {note.title ? (
              <>
                <div className="note-detail-meta">{dateStamp}{place && <span>{place}</span>}</div>
                <h1 ref={titleRef} className="note-detail-title" tabIndex={-1}
                  data-long={isLongTitle(note.title) || undefined}>{note.title}</h1>
              </>
            ) : (
              <div className="note-detail-meta">
                <h1 ref={titleRef} className="note-detail-date" tabIndex={-1}>{dateStamp || '随记'}</h1>
                {place && <span>{place}</span>}
              </div>
            )}
          </header>

          <div className="note-detail-body" ref={contentRef}>
            {note.rendered_html ? <div className="markdown-content note-copy">{content}</div> : (
              note.body?.trim() && <p className="note-copy note-copy-plain">{note.body}</p>
            )}
            {gallery.length > 0 && (
              <NotePhotoSequence media={gallery} index={photoIndex} onSelect={setPhotoIndex} />
            )}
            {note.external_video_url && (
              <a className="note-text-action" href={note.external_video_url}
                target="_blank" rel="noopener noreferrer">
                查看附带的视频 <span aria-hidden="true">↗</span>
              </a>
            )}
          </div>
          <TaxonomyStrip tags={note.tags} className="note-taxonomy" label="本条随记的标签" />
        </PhotoGallery>
        <NoteColophon><NoteReturn onClick={onReturn} /></NoteColophon>
      </main>
    </div>
  )
}

export default function NotePage() {
  const { id } = useParams()
  const { hash, key } = useLocation()
  const returnToNotes = useReadingListReturn('/notes')
  const contentRef = useRef(null)
  const titleRef = useRef(null)
  const validId = /^\d+$/.test(id) && Number.isSafeInteger(Number(id)) && Number(id) > 0
  const { note, error, loading, retry } = useNote(validId ? id : null)
  const missing = !validId || error?.status === 404
  const rememberRetryFocus = useFocusAfterPending(loading, titleRef)

  function retryNote(event) {
    rememberRetryFocus(event)
    retry()
  }

  useEffect(() => {
    document.title = `${missing ? '页面不存在' : note?.title || '随记'} · 映墨`
  }, [missing, note])
  useLayoutEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [id])
  useLayoutEffect(() => {
    if (note) visitReadingAnchor(contentRef.current, hash)
  }, [hash, key, note])

  if (note) {
    return <NoteContent key={note.id} note={note} onReturn={returnToNotes} contentRef={contentRef} titleRef={titleRef} />
  }
  return (
    <div className="notes-reading">
      <Header navigation />
      <main className="note-page" id="main" tabIndex={-1}>
        <div className="note-content">
          {loading ? (
            <p className="notes-loading" role="status">正在加载…</p>
          ) : (
            <NoteFolioState kind={missing ? 'missing' : 'error'} heading="h1" onRetry={missing ? undefined : retryNote}>
              <NoteReturn onClick={returnToNotes} />
            </NoteFolioState>
          )}
        </div>
        <NoteColophon><NoteReturn onClick={returnToNotes} /></NoteColophon>
      </main>
    </div>
  )
}
