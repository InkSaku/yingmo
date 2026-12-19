import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { cycleDialogFocus } from '../app/dialogFocus.js'
import { albumIndex, photoCaption } from '../data/albumLayout.js'
import { monthDayPair, photoSourceTitle } from '../data/feedFormat.js'
import { preloadImage } from '../media/imageCache.js'
import { usePhotoGalleryOpen } from '../media/PhotoGallery.jsx'
import { PublicImage, publicImageAspectRatio } from '../media/PublicImage.jsx'
import { attachAlbumWheel } from '../motion/albumWheel.js'
import { turnPhoto } from '../motion/photoTurn.js'
import { AlbumFrameCount, AlbumStepButton } from './AlbumControls.jsx'

/** 一张相片的正反两面。点照片或点背面都翻过去，翻到一半再点就翻回来（D-196）。 */
function TurningPhoto({ photo, back, onTurn, onOpenSource, sourceLinkState }) {
  const card = useRef(null)
  const turning = useRef(null)
  const shown = useRef(back)

  const title = photoSourceTitle(photo.post)
  const caption = photoCaption(photo)
  const name = caption || title
  const date = monthDayPair(photo.created_at)
  const location = photo.post?.location
  const dimensions = photo.width && photo.height ? photo.width + ' × ' + photo.height : ''

  useLayoutEffect(() => {
    if (shown.current === back) return
    shown.current = back
    turning.current = turnPhoto(card.current, back, turning.current)
  }, [back])

  useEffect(() => () => turning.current?.stop(), [])

  return (
    <figure className="album-focus-figure" data-back={back || undefined}>
      <div
        ref={card}
        className="album-focus-card"
        onClick={(event) => { if (!event.target.closest('a, button')) onTurn() }}
      >
        <div className="album-focus-print" data-photo="front">
          {/* 台面上已有这张的小图，先垫着，大图到了再清晰（D-200）。 */}
          <PublicImage media={photo} alt={photo.alt_text || name} eager progressive />
          <span className="album-focus-dim" data-photo="front-dim" />
        </div>
        <section className="album-focus-back" data-photo="back">
          <div className="album-focus-copy">
            <p className="album-focus-facts" data-rise>
              {date && (
                <time dateTime={photo.created_at}>
                  <b>{date.month}.{date.day}</b>
                  <small>{date.year}</small>
                </time>
              )}
              <span>
                {location && <span>{location}</span>}
                {dimensions && <small>{dimensions}</small>}
              </span>
            </p>
            <div className="album-focus-description">
              <h2 className="album-focus-title" data-long={title.length > 42 || undefined} data-rise>{title}</h2>
              {caption && <p className="album-focus-caption" data-rise>{caption}</p>}
            </div>
            {photo.post?.url && (
              <p data-rise>
                <Link
                  className="album-focus-read"
                  to={photo.post.url}
                  state={sourceLinkState}
                  onClick={(event) => onOpenSource(event, photo.id)}
                >
                  读原文 →
                </Link>
              </p>
            )}
          </div>
          <span className="album-focus-dim" data-photo="back-dim" />
        </section>
      </div>
      <figcaption className="album-focus-name" data-long={name.length > 42 || undefined}>{name}</figcaption>
    </figure>
  )
}

export function AlbumFocusCard({ items, index, loop, onIndexChange, onClosed, onOpenSource, sourceLinkState }) {
  const openLightbox = usePhotoGalleryOpen()
  const dialogRef = useRef(null)
  const closeRef = useRef(null)
  const viewRef = useRef(null)
  const [back, setBack] = useState(false)

  const count = items.length
  const canStep = count > 1
  const photo = items[index]
  const ratio = publicImageAspectRatio(photo) ?? 4 / 3

  const step = useCallback((direction) => {
    onIndexChange(albumIndex(index + direction, count, loop))
  }, [index, count, loop, onIndexChange])
  const currentStep = useRef(step)

  useLayoutEffect(() => {
    currentStep.current = step
  }, [step])

  useLayoutEffect(() => {
    dialogRef.current.scrollTop = 0
  }, [index])

  useLayoutEffect(() => {
    const dialog = dialogRef.current
    dialog.showModal()
    closeRef.current.focus({ preventScroll: true })
    return () => { if (dialog.open) dialog.close() }
  }, [])

  // 前后几张可能还没在台面上露过面。先取好它们的小图，接着翻时也有图垫着（D-200）。
  useEffect(() => {
    for (const offset of [1, -1, 2]) preloadImage(items[albumIndex(index + offset, count, loop)]?.thumbnail_path)
  }, [items, index, count, loop])

  useEffect(() => {
    if (!canStep) return undefined
    return attachAlbumWheel(viewRef.current, (direction) => currentStep.current(direction), { follow: false })
  }, [canStep])

  function turn() {
    setBack((value) => !value)
  }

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
      // 点过照片后焦点留在弹窗里，方向键接着能换图。
      tabIndex={-1}
      aria-label="照片"
      onKeyDown={onKeyDown}
      onClick={onBackdropClick}
      onCancel={(event) => { event.preventDefault(); onClosed() }}
    >
      <div className="album-focus-tools">
        <button type="button" onClick={turn}>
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
        <TurningPhoto
          key={photo.id}
          photo={photo}
          back={back}
          onTurn={turn}
          onOpenSource={onOpenSource}
          sourceLinkState={sourceLinkState}
        />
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
