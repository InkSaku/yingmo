import { useEffect } from 'react'
import { GalleryPhoto } from './PhotoGallery.jsx'
import { preloadImage } from './imageCache.js'
import { PublicImage, publicImageAspectRatio, publicImagePath } from './PublicImage.jsx'

function NotePhoto({ media, index, imageComponent: Image = GalleryPhoto }) {
  return (
    <Image media={media} eager
      style={{ '--note-photo-ratio': publicImageAspectRatio(media) }}
      alt={media.alt_text || media.caption || `随记照片 ${index + 1}`} />
  )
}

export function NotePhotoSequence({ media, index, onSelect, imageComponent: Image }) {
  const count = media.length
  const active = media[index]
  const neighbor = (index + 1) % count
  const nextPath = count > 1 && !Image ? publicImagePath(media[neighbor]) : null

  useEffect(() => {
    if (nextPath) preloadImage(nextPath)
  }, [nextPath])

  if (count === 1) {
    return (
      <figure className="note-photo-single">
        <NotePhoto media={active} index={index} imageComponent={Image} />
        {active.caption && <figcaption className="note-photo-caption">{active.caption}</figcaption>}
      </figure>
    )
  }

  function handleKey(event) {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    event.preventDefault()
    const direction = event.key === 'ArrowLeft' ? -1 : 1
    onSelect((index + direction + count) % count)
  }

  return (
    <figure className="note-photo-sequence" aria-label="随记照片" onKeyDown={handleKey}>
      <div className="note-photo-stage"><NotePhoto media={active} index={index} imageComponent={Image} /></div>
      <button type="button" className="note-photo-neighbor" aria-label={`切换到第 ${neighbor + 1} 张照片`}
        style={{ '--note-photo-ratio': publicImageAspectRatio(media[neighbor]) }}
        onClick={() => onSelect(neighbor)}>
        {Image ? <Image media={media[neighbor]} alt="" thumbnail /> : <PublicImage media={media[neighbor]} alt="" thumbnailOnly />}
      </button>
      <div className="note-photo-steps" role="group" aria-label="选择照片">
        {media.map((photo, step) => (
          <button key={photo.id} type="button" className="note-photo-step" aria-pressed={index === step}
            aria-label={`第 ${step + 1} 张照片`} onClick={() => onSelect(step)}>
            <span>{String(step + 1).padStart(2, '0')}</span>
          </button>
        ))}
      </div>
      <figcaption className="note-photo-caption" aria-live="polite">
        <span className="ps-sr-only">第 {index + 1} 张，共 {count} 张照片。</span>
        {active.caption}
      </figcaption>
    </figure>
  )
}
