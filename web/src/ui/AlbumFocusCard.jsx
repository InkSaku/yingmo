import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { cycleDialogFocus } from '../app/dialogFocus.js'
import { albumIndex, photoCaption } from '../data/albumLayout.js'
import { dotDateLabel, photoSourceTitle } from '../data/feedFormat.js'
import { usePhotoGalleryOpen } from '../media/PhotoGallery.jsx'
import { PublicImage, publicImageAspectRatio } from '../media/PublicImage.jsx'
import { attachAlbumWheel } from '../motion/albumWheel.js'
import { AlbumFrameCount, AlbumStepButton } from './AlbumControls.jsx'

export function AlbumFocusCard({ items, index, loop, onIndexChange, onClosed, onOpenSource, sourceLinkState }) {
  const openLightbox = usePhotoGalleryOpen()
  const dialogRef = useRef(null)
  const closeRef = useRef(null)
  const viewRef = useRef(null)
  const [back, setBack] = useState(false)

  const count = items.length
  const canStep = count > 1
  const photo = items[index]
  const title = photoSourceTitle(photo.post)
  const caption = photoCaption(photo)
  const name = caption || title
  const ratio = publicImageAspectRatio(photo) ?? 4 / 3
  const dimensions = photo.width && photo.height ? photo.width + ' × ' + photo.height : ''
  const location = photo.post?.location
  const date = photo.created_at

  const step = useCallback((direction) => {
    onIndexChange(albumIndex(index + direction, count, loop))
  }, [index, count, loop, onIndexChange])
  const currentStep = useRef(step)

  useLayoutEffect(() => {
    currentStep.current = step
  }, [step])

  useLayoutEffect(() => {
    dialogRef.current.scrollTop = 0
  }, [index, back])

  useLayoutEffect(() => {
    const dialog = dialogRef.current
    dialog.showModal()
    closeRef.current.focus({ preventScroll: true })
    return () => { if (dialog.open) dialog.close() }
  }, [])

  useEffect(() => {
    if (!canStep) return undefined
    return attachAlbumWheel(viewRef.current, (direction) => currentStep.current(direction), { follow: false })
  }, [canStep])

  function onKeyDown(event) {
    if (event.key === 'Tab') {
      cycleDialogFocus(event)
      return
    }
    if (event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    event.preventDefault()
    step(event.key === 'ArrowLeft' ? -1 : 1)
  }

  function onBackdropClick(event) {
    if (event.currentTarget !== event.target) return
    const rect = event.currentTarget.getBoundingClientRect()
    const { clientX: x, clientY: y } = event
    if (x < rect.left || x > rect.right || y < rect.top || y > rect.bottom) onClosed()
  }

  return (
    <dialog
      className="album-focus"
      ref={dialogRef}
      aria-label="照片"
      onKeyDown={onKeyDown}
      onClick={onBackdropClick}
      onCancel={(event) => { event.preventDefault(); onClosed() }}
    >
      <div className="album-focus-tools">
        <button type="button" onClick={() => setBack((value) => !value)}>
          {back ? '← 看照片' : '看背面 →'}
        </button>
        <div className="album-focus-actions">
          <button type="button" aria-haspopup="dialog" onClick={(event) => openLightbox?.(photo.id, event)}>
            全屏
          </button>
          <button ref={closeRef} type="button" onClick={onClosed}>关闭 <span aria-hidden="true">×</span></button>
        </div>
      </div>

      <div className="album-focus-view" ref={viewRef} style={{ '--album-ratio': ratio }}>
        {back ? (
          <section key={photo.id} className="album-focus-back">
            <div className="album-focus-copy">
              {(date || dimensions || location) && (
                <p className="album-focus-facts">
                  {date && <time className="album-date" dateTime={date}>{dotDateLabel(date)}</time>}
                  {dimensions && <span className="album-date">{dimensions}</span>}
                  {location && <span>{location}</span>}
                </p>
              )}
              <h2 className="album-focus-title" data-long={title.length > 42 || undefined}>{title}</h2>
              {caption && <p className="album-focus-caption">{caption}</p>}
              {photo.post?.url && (
                <Link
                  className="album-focus-read"
                  to={photo.post.url}
                  state={sourceLinkState}
                  onClick={(event) => onOpenSource(event, photo.id)}
                >
                  读原文 →
                </Link>
              )}
            </div>
            <PublicImage className="album-focus-note-image" media={photo} alt="" thumbnailOnly eager />
          </section>
        ) : (
          <figure key={photo.id} className="album-focus-front">
            <div className="album-focus-print">
              <PublicImage media={photo} alt={photo.alt_text || name} eager />
            </div>
            <figcaption className="album-focus-name" data-long={name.length > 42 || undefined}>{name}</figcaption>
          </figure>
        )}
      </div>

      {canStep && (
        <div className="album-focus-pager">
          <AlbumStepButton direction={-1} index={index} count={count} loop={loop} onStep={step} />
          <span role="status"><AlbumFrameCount index={index} count={count} /></span>
          <AlbumStepButton direction={1} index={index} count={count} loop={loop} onStep={step} />
        </div>
      )}
    </dialog>
  )
}
