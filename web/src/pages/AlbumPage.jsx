import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { restoreReadingPosition, saveReadingPosition } from '../app/readingPosition.js'
import { Header } from '../app/Shell.jsx'
import { dateLabel } from '../data/feedFormat.js'
import { useAlbum } from '../data/useAlbum.js'
import { GalleryPhoto, PhotoGallery } from '../media/PhotoGallery.jsx'
import { publicImageAspectRatio } from '../media/PublicImage.jsx'
import { useReveal } from '../motion/usePaperMotion.js'
import { PaginationButton } from '../ui/PaginationButton.jsx'
import { State } from '../ui/Primitives.jsx'
import '../styles/album.css'

function AlbumTile({ photo, onOpenSource }) {
  const ratio = publicImageAspectRatio(photo) ?? 1
  const shape = ratio >= 1.2 ? 'landscape' : ratio <= 1 / 1.2 ? 'portrait' : 'square'
  const title = photo.post.title || '没有标题的文章'

  return (
    <li className="album-tile ps-reveal" data-shape={shape}>
      <GalleryPhoto media={photo} alt={photo.alt_text || photo.caption || title} className="album-photo" />
      <time className="album-date" dateTime={photo.created_at}>{dateLabel(photo.created_at)}</time>
      <Link className="album-source" to={photo.post.url} aria-label={`阅读原文：${title}`}
        onClick={(event) => onOpenSource(event, photo.id)}>
        <span>{title}</span><span aria-hidden="true">→</span>
      </Link>
    </li>
  )
}

export default function AlbumPage() {
  const main = useRef(null)
  const title = useRef(null)
  const [returnPosition] = useState(() => window.history.state?.yingmoAlbum)
  const pendingReturn = useRef(returnPosition)
  const page = useAlbum(returnPosition?.count)
  const { items, error, loading } = page
  const photos = useMemo(() => items.map((media) => ({ media, post: media.post })), [items])
  useReveal(main)

  useLayoutEffect(() => { window.scrollTo({ top: 0, behavior: 'instant' }) }, [])

  useLayoutEffect(() => {
    const position = pendingReturn.current
    if (!position || loading || error) return
    pendingReturn.current = null
    const photo = main.current.querySelector(`[data-photo-id="${position.photoId}"]`)
    if (photo) restoreReadingPosition(photo, position.offset)
    else title.current.focus({ preventScroll: true })
  }, [loading, error])

  function rememberPhoto(event, photoId) {
    const photo = main.current.querySelector(`[data-photo-id="${photoId}"]`)
    if (!photo) return
    const top = photo.getBoundingClientRect().top
    const offset = top >= 0 && top < window.innerHeight ? top : window.innerHeight / 4
    saveReadingPosition(event, 'yingmoAlbum', { photoId, offset, count: items.length })
  }

  return (
    <div className="paper">
      <Header navigation />
      <main ref={main} className="ps-container album-page">
        <header className="album-front settle">
          <h1 ref={title} className="ps-page-title" tabIndex={-1}>相册</h1>
        </header>
        {items.length > 0 && (
          <PhotoGallery as="ul" className="album-wall" photos={photos} onOpenSource={rememberPhoto}>
            {items.map((photo) => <AlbumTile key={photo.id} photo={photo} onOpenSource={rememberPhoto} />)}
          </PhotoGallery>
        )}
        {loading && <State>正在加载照片…</State>}
        {error && <State kind="error">照片加载失败。{error.message}</State>}
        {!loading && !error && items.length === 0 && <State>相册还没有照片。</State>}
        <PaginationButton page={page} count={items.length} areaRef={main}
          entrySelector=".album-photo" titleRef={title} className="album-more" />
      </main>
    </div>
  )
}
