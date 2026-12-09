import { createContext, useCallback, useContext, useRef, useState } from 'react'
import { StudioInkMark } from '../ui/StudioInkMarks.jsx'
import { MediaLightbox } from './MediaLightbox.jsx'
import { PublicImage, publicImagePath } from './PublicImage.jsx'
import '../styles/photo-gallery.css'

const OpenPhotoContext = createContext(null)

export function usePhotoGalleryOpen() {
  return useContext(OpenPhotoContext)
}

export function PhotoGallery({ photos, as: Container = 'div', className, children, onOpenSource, onClosePhoto, sourceLinkState, lightboxVariant }) {
  const root = useRef(null)
  const [session, setSession] = useState(null)

  const findTrigger = useCallback((id, opener) => {
    // 相册的灯箱叠在相纸上。关掉灯箱时回到相纸上的入口，即使灯箱里已经换过图。
    if (lightboxVariant === 'album') return opener?.isConnected ? opener : undefined
    const matches = (button) => button?.isConnected && button.dataset.photoId === String(id)
    if (matches(opener)) return opener
    return Array.from(root.current?.querySelectorAll('[data-photo-id]') ?? []).find(matches)
  }, [lightboxVariant])

  const open = useCallback((id, event, photoIds) => {
    const target = event?.currentTarget
    const trigger = findTrigger(id, target) || target
    setSession({ id, opener: trigger, animate: lightboxVariant !== 'album' && (event?.detail ?? 0) > 0, photoIds })
  }, [findTrigger, lightboxVariant])
  const close = useCallback((id) => {
    setSession(null)
    onClosePhoto?.(id)
  }, [onClosePhoto])

  const gallery = session?.photoIds
    ? photos.filter(({ media }) => session.photoIds.includes(media.id))
    : photos
  const index = session ? gallery.findIndex(({ media }) => media.id === session.id) : -1
  return (
    <OpenPhotoContext value={open}>
      <Container ref={root} className={className}>{children}</Container>
      {index >= 0 && (
        <MediaLightbox photos={gallery} initialIndex={index} session={session} findTrigger={findTrigger}
          onClose={close} onOpenSource={onOpenSource} sourceLinkState={sourceLinkState} variant={lightboxVariant} />
      )}
    </OpenPhotoContext>
  )
}

export function GalleryPhoto({ media, alt, className = '', eager = false, thumbnailOnly = false, progressive = false, style }) {
  const open = useContext(OpenPhotoContext)
  if (!open || !publicImagePath(media)) {
    return (
      <PublicImage
        media={media}
        alt={alt}
        className={className}
        eager={eager}
        thumbnailOnly={thumbnailOnly}
        progressive={progressive}
        style={style}
      />
    )
  }
  return (
    <button type="button" className={`photo-trigger ${className}`} data-photo-id={media.id} style={style}
      aria-haspopup="dialog" onClick={(event) => open(media.id, event)}>
      <span className="ps-sr-only">查看大图</span>
      <PublicImage media={media} alt={alt} eager={eager} thumbnailOnly={thumbnailOnly} progressive={progressive} />
      <span className="photo-trigger-mark" aria-hidden="true">
        <StudioInkMark name="viewfinder" size={20} />
      </span>
    </button>
  )
}
