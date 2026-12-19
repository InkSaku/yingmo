import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigationType, useParams } from 'react-router-dom'
import { replaceReadingPosition, useFocusAfterPending, useReadingReturn, visitReadingAnchor } from '../app/readingPosition.js'
import { Header } from '../app/Shell.jsx'
import { renderMarkdown } from '../content/MarkdownContent.jsx'
import { useSearchHitLanding } from '../content/searchHitLanding.js'
import { clockTime, dateLabel, postTime } from '../data/feedFormat.js'
import { isLongTitle, postPlaceLabel } from '../data/postsStream.js'
import { useNote } from '../data/useNote.js'
import { NotePhotoSequence } from '../media/NotePhotoSequence.jsx'
import { PhotoGallery } from '../media/PhotoGallery.jsx'
import { NoteColophon, NoteFolioState } from '../ui/NoteFolio.jsx'
import { TaxonomyStrip } from '../ui/TaxonomyStrip.jsx'
import { Phrases } from '../ui/Phrases.jsx'
import { Soft } from '../ui/Soft.jsx'
import '../styles/notes.css'

function NoteReturn({ back }) {
  return (
    <Link className="note-text-action" to={back.to} onClick={back.onClick}>
      <span aria-hidden="true">←</span> {back.label}
    </Link>
  )
}

function NoteFront({ note, back, titleRef }) {
  const timestamp = postTime(note)
  const clock = clockTime(timestamp)
  const place = postPlaceLabel(note)
  const dateStamp = timestamp && (
    <time dateTime={timestamp}>{dateLabel(timestamp)}{clock && <span className="note-clock">{clock}</span>}</time>
  )
  return (
    <header className="note-detail-front">
      <NoteReturn back={back} />
      {note.title ? (
        <>
          <div className="note-detail-meta">{dateStamp}{place && <span>{place}</span>}</div>
          <h1 ref={titleRef} className="note-detail-title" tabIndex={-1}
            data-long={isLongTitle(note.title) || undefined}><Phrases text={note.title} /></h1>
        </>
      ) : (
        <div className="note-detail-meta">
          <h1 ref={titleRef} className="note-detail-date" tabIndex={-1}>{dateStamp || '随记'}</h1>
          {place && <span>{place}</span>}
        </div>
      )}
    </header>
  )
}

// 正文在路上（D-117、D-201）：列表里有这一条时，日期、地点和标题先排在原位；没有时连卷首一起虚着排。
function NoteWaiting({ preview, back }) {
  const photos = !preview || preview.visual_count > 0 || Boolean(preview.display_media)
  return (
    <div className="notes-reading">
      <Header navigation />
      <main className="note-page" id="main" tabIndex={-1} aria-busy="true" data-waiting={preview ? 'preview' : 'skeleton'}>
        <p className="ps-sr-only" role="status">正在加载随记…</p>
        <div className="note-content">
          {preview ? <NoteFront note={preview} back={back} /> : (
            <header className="note-detail-front">
              <NoteReturn back={back} />
              <div className="wait-skel note-skel" aria-hidden="true">
                <div className="note-detail-meta"><Soft chars={13} /></div>
                <div className="note-detail-title"><Soft chars={8} turn={1} /></div>
              </div>
            </header>
          )}
          <div className="note-detail-body">
            <div className="wait-skel note-skel" aria-hidden="true">
              <p className="note-copy"><Soft chars={96} turn={2} block /></p>
              {photos && <i className="latent note-skel-photo" />}
            </div>
          </div>
        </div>
        <NoteColophon><NoteReturn back={back} /></NoteColophon>
      </main>
    </div>
  )
}

function NoteContent({ note, back, contentRef, titleRef, arrival, searchHit, landingKey }) {
  useSearchHitLanding(contentRef, searchHit, landingKey, '.note-copy')
  const gallery = note.gallery_media
  const navigation = useNavigationType()
  const [photoId, setPhotoId] = useState(() => navigation === 'POP' ? window.history.state?.notePhoto : null)
  const photoIndex = Math.max(0, gallery.findIndex(media => media.id === photoId))
  function selectPhoto(index) {
    const id = gallery[index]?.id
    if (id == null) return
    setPhotoId(id)
    replaceReadingPosition('notePhoto', id)
  }

  const { content, photos } = useMemo(() => {
    const markdown = renderMarkdown({
      html: note.rendered_html, media: note.bound_media, linkPreviews: note.link_previews, title: note.title, paperCode: true,
    })
    return { content: markdown.content, photos: [...markdown.photos, ...gallery.map((media) => ({ media }))] }
  }, [note, gallery])

  function selectLightboxPhoto(id) {
    const index = gallery.findIndex((media) => media.id === id)
    if (index >= 0) selectPhoto(index)
  }

  return (
    <div className="notes-reading">
      <Header navigation />
      <main className="note-page" id="main" tabIndex={-1} data-arrival={arrival}>
        <PhotoGallery as="article" className="note-content" photos={photos} lightboxVariant="article"
          onClosePhoto={selectLightboxPhoto}>
          <NoteFront note={note} back={back} titleRef={titleRef} />

          <div className="note-detail-body" ref={contentRef}>
            {note.rendered_html ? <div className="markdown-content note-copy">{content}</div> : (
              note.body?.trim() && <p className="note-copy note-copy-plain">{note.body}</p>
            )}
            {gallery.length > 0 && (
              <NotePhotoSequence media={gallery} index={photoIndex} onSelect={selectPhoto} />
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
        <NoteColophon><NoteReturn back={back} /></NoteColophon>
      </main>
    </div>
  )
}

export default function NotePage() {
  const { id } = useParams()
  const { hash, key, state } = useLocation()
  const navigationType = useNavigationType()
  const searchHit = navigationType === 'PUSH' && !hash && typeof state?.searchHit === 'string' ? state.searchHit : null
  const back = useReadingReturn('/notes', '随记')
  const contentRef = useRef(null)
  const titleRef = useRef(null)
  const validId = /^\d+$/.test(id) && Number.isSafeInteger(Number(id)) && Number(id) > 0
  const { note, error, loading, retry, preview } = useNote(validId ? id : null)
  const missing = !validId || error?.status === 404
  const rememberRetryFocus = useFocusAfterPending(loading, titleRef)
  // 等过的随记，正文到了要显影；卷首先排出来的，卷首不再动（D-117）。
  const [waited, setWaited] = useState(null)
  if (loading && waited?.id !== id) setWaited({ id, preview: Boolean(preview) })
  else if (!loading && waited && waited.id !== id) setWaited(null)

  function retryNote(event) {
    rememberRetryFocus(event)
    retry()
  }

  const shownTitle = note?.title || preview?.title
  useEffect(() => {
    document.title = `${missing ? '页面不存在' : shownTitle || '随记'} · 映墨`
  }, [missing, shownTitle])
  useLayoutEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [id])
  useLayoutEffect(() => {
    if (note) visitReadingAnchor(contentRef.current, hash)
  }, [hash, key, note])

  if (note) {
    const arrival = waited?.id === id ? (waited.preview ? 'front' : 'all') : undefined
    return (
      <NoteContent key={note.id} note={note} back={back} contentRef={contentRef} titleRef={titleRef}
        arrival={arrival} searchHit={searchHit} landingKey={key} />
    )
  }
  if (loading) return <NoteWaiting key={id} preview={preview} back={back} />
  return (
    <div className="notes-reading">
      <Header navigation />
      <main className="note-page" id="main" tabIndex={-1}>
        <div className="note-content">
          <NoteFolioState kind={missing ? 'missing' : 'error'} heading="h1" onRetry={missing ? undefined : retryNote}>
            <NoteReturn back={back} />
          </NoteFolioState>
        </div>
        <NoteColophon><NoteReturn back={back} /></NoteColophon>
      </main>
    </div>
  )
}
