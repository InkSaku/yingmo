import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Header } from '../app/Shell.jsx'
import { renderMarkdown } from '../content/MarkdownContent.jsx'
import { dateLabel } from '../data/feedFormat.js'
import { useNote } from '../data/useNote.js'
import { GalleryPhoto, PhotoGallery } from '../media/PhotoGallery.jsx'
import { useReveal, useSettle } from '../motion/usePaperMotion.js'
import { State } from '../ui/Primitives.jsx'
import { InkArrow } from '../ui/InkArrow.jsx'
import { SiteFooter } from '../ui/SiteFooter.jsx'
import { StudioInkMark } from '../ui/StudioInkMarks.jsx'
import { TaxonomyStrip } from '../ui/TaxonomyStrip.jsx'
import { NotFoundPage } from './NotFoundPage.jsx'
import '../styles/notes.css'

function NoteContent({ note }) {
  const root = useRef(null)
  useSettle(root)
  useReveal(root)
  const date = dateLabel(note.semantic_time)
  const place = note.show_location ? [note.location, note.mood].filter(Boolean).join(' · ') : ''
  const hasTitle = Boolean(note.title)
  const longTitle = (note.title?.length ?? 0) > 70
  const hasBody = Boolean(note.rendered_html || note.body?.trim() || note.gallery_media.length > 0 || note.external_video_url)
  const { content, photos } = useMemo(() => {
    const markdown = renderMarkdown({ html: note.rendered_html, media: note.bound_media, title: note.title })
    return { content: markdown.content, photos: [...markdown.photos, ...note.gallery_media.map((media) => ({ media }))] }
  }, [note])

  return (
    <div className="paper" ref={root}>
      <Header navigation />
      <main className="ps-container note-page" id="main" tabIndex={-1}>
        <PhotoGallery as="article" className="note-content" photos={photos}>
          <header className="note-front settle">
            <Link className="wood-bookmark-link note-back" to="/notes">
              <span className="wood-bookmark-plate" aria-hidden="true">
                <StudioInkMark name="back" size={18} />
              </span>
              <span>返回随记</span>
            </Link>
            {hasTitle ? (
              <>
                <p className="note-meta">
                  <time dateTime={note.semantic_time}>{date}</time>
                  {place && <span aria-hidden="true">·</span>}
                  {place && <span>{place}</span>}
                </p>
                <h1 className="ps-article-title" data-long={longTitle || undefined}>{note.title}</h1>
              </>
            ) : (
              <>
                <h1 className="ps-article-title"><time dateTime={note.semantic_time}>{date}</time></h1>
                {place && <p className="note-meta">{place}</p>}
              </>
            )}
          </header>
          {hasBody && (
            <div className="note-body">
              {note.rendered_html ? <div className="markdown-content note-copy">{content}</div> : (
                note.body?.trim() && <p className="note-copy note-copy-plain">{note.body}</p>
              )}
              {note.gallery_media.length > 0 && (
                <ul className="note-gallery" aria-label="随记照片" data-single={note.gallery_media.length === 1 || undefined}>
                  {note.gallery_media.map((media, index) => (
                    <li key={media.id} className="ps-reveal">
                      <figure>
                        <GalleryPhoto media={media} eager={index === 0}
                          alt={media.alt_text || media.caption || `随记照片 ${index + 1}`} />
                        {media.caption && <figcaption>{media.caption}</figcaption>}
                      </figure>
                    </li>
                  ))}
                </ul>
              )}
              {note.external_video_url && (
                <a className="wood-tool-btn wood-save-btn note-video-link" href={note.external_video_url}
                  target="_blank" rel="noopener noreferrer">
                  <span>查看附带的视频</span>
                  <InkArrow direction="up-right" size={14} />
                </a>
              )}
            </div>
          )}
          <TaxonomyStrip
            tags={note.tags}
            className="note-taxonomy ps-reveal"
            label="本条随记的标签"
          />
        </PhotoGallery>
        <SiteFooter />
      </main>
    </div>
  )
}

export default function NotePage() {
  const { id } = useParams()
  const validId = /^\d+$/.test(id) && Number.isSafeInteger(Number(id)) && Number(id) > 0
  const { note, error, loading, retry } = useNote(validId ? id : null)
  const missing = !validId || error?.status === 404

  useEffect(() => {
    document.title = `${missing ? '页面不存在' : note?.title || '随记'} · 映墨`
  }, [missing, note])
  useLayoutEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [id])

  if (missing) return <NotFoundPage />
  if (note) return <NoteContent key={note.id} note={note} />
  return (
    <div className="paper">
      <Header navigation />
      <main className="ps-container status-page" id="main" tabIndex={-1}>
        {loading ? <p className="ps-muted" role="status">正在打开随记…</p> : (
          <>
            <h1 className="ps-h2">随记暂时打不开</h1>
            <State kind="error">{error?.message}</State>
            <div className="not-found-actions">
              <button className="wood-tool-btn wood-save-btn" type="button" onClick={retry}>重试</button>
              <Link className="wood-bookmark-link note-back" to="/notes">
                <span className="wood-bookmark-plate" aria-hidden="true">
                  <StudioInkMark name="back" size={18} />
                </span>
                <span>返回随记</span>
              </Link>
            </div>
          </>
        )}
      </main>
    </div>
  )
}
