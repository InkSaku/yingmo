import { createContext, useCallback, useContext, useRef, useState } from 'react'
import { MediaLightbox } from './MediaLightbox.jsx'
import { PublicImage, publicImagePath } from './PublicImage.jsx'
import '../styles/photo-gallery.css'

const OpenPhotoContext = createContext(null)

export function PhotoGallery({ photos, as: Container = 'div', className, children }) {
  const root = useRef(null)
  const [session, setSession] = useState(null)

  const open = useCallback((id, event) => {
    setSession({ id, opener: event.currentTarget, animate: event.detail > 0 })
  }, [])
  const close = useCallback(() => setSession(null), [])

  const findThumbnail = useCallback((id, opener) => {
    const buttons = [...(root.current?.querySelectorAll('[data-photo-id]') ?? [])]
    return [opener, ...buttons].filter((button) => button?.dataset.photoId === String(id))
      .map((button) => button.querySelector('img'))
      .find((image) => {
        if (!image?.complete || !image.naturalWidth) return false
        const rect = image.getBoundingClientRect()
        return rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.top < window.innerHeight
          && rect.right > 0 && rect.left < window.innerWidth
      })
  }, [])

  const index = session ? photos.findIndex((photo) => photo.media.id === session.id) : -1
  return (
    <OpenPhotoContext value={open}>
      <Container ref={root} className={className}>{children}</Container>
      {index >= 0 && (
        <MediaLightbox photos={photos} initialIndex={index} session={session} findThumbnail={findThumbnail} onClose={close} />
      )}
    </OpenPhotoContext>
  )
}

export function GalleryPhoto({ media, alt, className = '', eager = false }) {
  const open = useContext(OpenPhotoContext)
  if (!open || !publicImagePath(media)) return <PublicImage media={media} alt={alt} className={className} eager={eager} />
  const description = alt ?? media.alt_text

  return (
    <button type="button" className={`photo-trigger ${className}`} data-photo-id={media.id}
      aria-haspopup="dialog" aria-label={description ? `查看大图：${description}` : '查看大图'}
      onClick={(event) => open(media.id, event)}>
      <PublicImage media={media} alt={alt} eager={eager} />
      <span className="photo-trigger-mark" aria-hidden="true">
        <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M8 4H4v4m8-4h4v4M4 12v4h4m8-4v4h-4" />
        </svg>
      </span>
    </button>
  )
}
