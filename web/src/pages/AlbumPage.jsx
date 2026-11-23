import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { restoreReadingPosition, saveReadingPosition } from '../app/readingPosition.js'
import { Header } from '../app/Shell.jsx'
import { dateLabel, photoSourceTitle } from '../data/feedFormat.js'
import { useAlbum } from '../data/useAlbum.js'
import { GalleryPhoto, PhotoGallery } from '../media/PhotoGallery.jsx'
import { publicImageAspectRatio } from '../media/PublicImage.jsx'
import { useReveal, useSettle } from '../motion/usePaperMotion.js'
import { PaginationButton } from '../ui/PaginationButton.jsx'
import { CameraSticker, State } from '../ui/Primitives.jsx'
import { SiteFooter } from '../ui/SiteFooter.jsx'
import '../styles/album.css'

function AlbumTile({ photo, onOpenSource }) {
  const ratio = publicImageAspectRatio(photo) ?? 1
  const shape = ratio >= 1.2 ? 'landscape' : ratio <= 1 / 1.2 ? 'portrait' : 'square'
  const title = photoSourceTitle(photo.post)

  return (
    <li className="album-tile ps-reveal" data-shape={shape}>
      <GalleryPhoto media={photo} alt={photo.alt_text || photo.caption || title} className="album-photo" thumbnailOnly />
      <div className="album-meta">
        <time className="album-date" dateTime={photo.created_at}>{dateLabel(photo.created_at)}</time>
        <Link className="album-source" to={photo.post.url} aria-label={`阅读原文：${title}`}
          onClick={(event) => onOpenSource(event, photo.id)}>
          <span>{title}</span><span className="album-source-arrow" aria-hidden="true">→</span>
        </Link>
      </div>
    </li>
  )
}

export default function AlbumPage() {
  const root = useRef(null)
  const main = useRef(null)
  const title = useRef(null)
  const [returnPosition] = useState(() => window.history.state?.yingmoAlbum)
  const pendingReturn = useRef(returnPosition)
  const page = useAlbum(returnPosition?.count)
  const { items, error, loading } = page
  const photos = useMemo(() => items.map((media) => ({ media, post: media.post })), [items])

  useSettle(root)
  useReveal(root)

  useLayoutEffect(() => {
    if (!returnPosition) window.scrollTo({ top: 0, behavior: 'instant' })
  }, [returnPosition])

  useLayoutEffect(() => {
    const position = pendingReturn.current
    if (!position || loading || error) return
    pendingReturn.current = null
    const photo = main.current?.querySelector(`[data-photo-id="${position.photoId}"]`)
    if (photo) restoreReadingPosition(photo, position.offset)
    else title.current?.focus({ preventScroll: true })
  }, [loading, error])

  function rememberPhoto(event, photoId) {
    const photo = main.current?.querySelector(`[data-photo-id="${photoId}"]`)
    if (!photo) return
    const top = photo.getBoundingClientRect().top
    const offset = top >= 0 && top < window.innerHeight ? top : window.innerHeight / 4
    saveReadingPosition(event, 'yingmoAlbum', { photoId, offset, count: items.length })
  }

  return (
    <div className="paper" ref={root}>
      <Header navigation />
      <main ref={main} className="ps-container album-page" id="main" tabIndex={-1}>
        <header className="album-hero">
          <h1 ref={title} tabIndex={-1} className="ps-page-title album-hero-title">
            <span className="album-title-top">
              <span>相册</span>
              <CameraSticker className="album-sticker" tilt="-7deg" />
            </span>
            <span className="ps-line-mask album-title-mask">
              <span className="album-title-bottom ps-rise">留下的画面</span>
            </span>
          </h1>
          <div className="album-intro-bar ps-fade-up">
            <p>文章和随记里的照片。点开大图，也能回到写下它的那一篇。</p>
            {items.length > 0 && (
              <span className="album-count" aria-live="polite">
                {page.hasMore ? `已展开 ${items.length} 张` : `共 ${items.length} 张`}
              </span>
            )}
          </div>
        </header>

        <div className="album-content">
          {items.length > 0 && (
            <PhotoGallery as="ul" className="album-wall" photos={photos} onOpenSource={rememberPhoto}>
              {items.map((photo) => <AlbumTile key={photo.id} photo={photo} onOpenSource={rememberPhoto} />)}
            </PhotoGallery>
          )}
          {loading && !items.length && (
            <p className="ps-body ps-muted album-status" role="status">正在展开照片…</p>
          )}
          {error && <div className="album-status"><State kind="error">照片加载失败。{error.message}</State></div>}
          {!loading && !error && items.length === 0 && (
            <div className="album-status"><State>相册还没有照片。</State></div>
          )}
          <PaginationButton page={page} count={items.length} areaRef={main}
            entrySelector=".album-photo" titleRef={title} className="album-more" />
        </div>

        <SiteFooter />
      </main>
    </div>
  )
}
