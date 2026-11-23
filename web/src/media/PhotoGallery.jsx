import { createContext, useCallback, useContext, useRef, useState } from 'react'
import { MediaLightbox } from './MediaLightbox.jsx'
import { PublicImage, publicImagePath } from './PublicImage.jsx'
import '../styles/photo-gallery.css'

const OpenPhotoContext = createContext(null)

export function PhotoGallery({ photos, as: Container = 'div', className, children, onOpenSource }) {
  const root = useRef(null)
  const [session, setSession] = useState(null)

  const open = useCallback((id, event) => {
    setSession({ id, opener: event.currentTarget, animate: event.detail > 0 })
  }, [])
  const close = useCallback(() => setSession(null), [])

  const findTrigger = useCallback((id, opener) => {
    const matches = (button) => button?.isConnected && button.dataset.photoId === String(id)
    if (matches(opener)) return opener
    return Array.from(root.current?.querySelectorAll('[data-photo-id]') ?? []).find(matches)
  }, [])

  const index = session ? photos.findIndex((photo) => photo.media.id === session.id) : -1
  return (
    <OpenPhotoContext value={open}>
      <Container ref={root} className={className}>{children}</Container>
      {index >= 0 && (
        <MediaLightbox photos={photos} initialIndex={index} session={session} findTrigger={findTrigger}
          onClose={close} onOpenSource={onOpenSource} />
      )}
    </OpenPhotoContext>
  )
}

export function GalleryPhoto({ media, alt, className = '', eager = false, thumbnailOnly = false }) {
  const open = useContext(OpenPhotoContext)
  if (!open || !publicImagePath(media)) {
    return <PublicImage media={media} alt={alt} className={className} eager={eager} thumbnailOnly={thumbnailOnly} />
  }
  const description = alt ?? media.alt_text

  return (
    <button type="button" className={`photo-trigger ${className}`} data-photo-id={media.id}
      aria-haspopup="dialog" aria-label={description ? `查看大图：${description}` : '查看大图'}
      onClick={(event) => open(media.id, event)}>
      <PublicImage media={media} alt={alt} eager={eager} thumbnailOnly={thumbnailOnly} />
      <span className="photo-trigger-mark" aria-hidden="true">
        <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M8 4H4v4m8-4h4v4M4 12v4h4m8-4v4h-4" />
        </svg>
      </span>
    </button>
  )
}
