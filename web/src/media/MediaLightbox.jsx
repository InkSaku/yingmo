import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { frameCode, ratioLabel } from '../data/albumLayout.js'
import { dateLabel, photoSourceTitle } from '../data/feedFormat.js'
import { useImage } from '../data/useImage.js'
import { canFlyPhoto, flyPhoto } from '../motion/photoFlight.js'
import { photoEase, prefersReducedMotion } from '../motion/photoMotion.js'
import { InkArrow } from '../ui/InkArrow.jsx'
import { preloadImage } from './imageCache.js'
import { attachLightboxGestures } from './lightboxGestures.js'
import { publicImagePath } from './PublicImage.jsx'

const ENTER_MS = 260
const EXIT_MS = 210
const RAIL_LOAD_WINDOW = 10

function LightboxFrame({ photo, preview = false, frameRef }) {
  const { media, alt } = photo
  const thumbnail = media.thumbnail_path
  const display = publicImagePath(media)
  const preferred = useImage(preview ? thumbnail || display : display)
  const fallback = useImage(!preview && thumbnail !== display ? thumbnail : null)
  const [loaded, setLoaded] = useState(null)
  const [broken, setBroken] = useState([])
  const [naturalSize, setNaturalSize] = useState(null)
  const width = naturalSize?.width || media.width || 800
  const height = naturalSize?.height || media.height || 600
  const large = broken.includes(preferred?.url) ? null : preferred?.url
  const small = broken.includes(fallback?.url) ? null : fallback?.url
  const source = large || small
  const instantReady = Boolean((source && source === large && preferred?.cached) || (source && source === small && fallback?.cached))
  const failed = !display || (
    (preferred?.failed || broken.includes(preferred?.url)) &&
    (!thumbnail || thumbnail === display || fallback?.failed || broken.includes(fallback?.url))
  )

  return (
    <div className="lightbox-frame" ref={frameRef} data-illustration={media.is_illustration || undefined}
      style={{ '--ps-image-ratio': width / height, '--ps-image-width': `${width}px` }}>
      {large && small && loaded !== large && !instantReady && (
        <img src={small} alt="" decoding="async" draggable="false" onError={() => setBroken((urls) => [...urls, small])} />
      )}
      {source ? (
        <img className="lightbox-image" src={source} alt={preview ? '' : alt ?? media.alt_text ?? ''}
          data-loaded={loaded === source || instantReady} decoding="async" draggable="false"
          onLoad={(event) => {
            const image = event.currentTarget
            if (!media.width || !media.height) setNaturalSize({ width: image.naturalWidth, height: image.naturalHeight })
            setLoaded(source)
          }}
          onError={() => setBroken((urls) => [...urls, source])} />
      ) : !preview && failed && <p className="lightbox-image-error" role="status">照片暂时无法显示。</p>}
    </div>
  )
}

function LightboxRailThumb({ photo, itemIndex, activeIndex, onSelect }) {
  const active = itemIndex === activeIndex
  const inWindow = Math.abs(itemIndex - activeIndex) <= RAIL_LOAD_WINDOW
  const thumbPath = photo.media.thumbnail_path || publicImagePath(photo.media)
  const image = useImage(inWindow ? thumbPath : null)
  const buttonRef = useRef(null)
  const label = photo.media.caption || photo.alt || photo.media.alt_text || (photo.post ? photoSourceTitle(photo.post) : `第 ${itemIndex + 1} 张`)

  useEffect(() => {
    if (!active || !buttonRef.current) return
    buttonRef.current.scrollIntoView({
      block: 'nearest',
      inline: 'nearest',
      behavior: prefersReducedMotion() ? 'instant' : 'smooth',
    })
  }, [active])

  return (
    <button
      ref={buttonRef}
      type="button"
      className="lightbox-thumb"
      aria-current={active ? 'true' : undefined}
      aria-label={`切换到第 ${itemIndex + 1} 张：${label}`}
      data-illustration={photo.media.is_illustration || undefined}
      onClick={() => onSelect(itemIndex)}
    >
      <span className="lightbox-thumb-pointer" aria-hidden="true" />
      <span className="lightbox-thumb-box">
        {image?.url ? <img src={image.url} alt="" decoding="async" draggable="false" /> : <span className="lightbox-thumb-code">{frameCode(itemIndex)}</span>}
      </span>
    </button>
  )
}

function stopMotion(ref) {
  ref.current?.flight?.cancel()
  ref.current?.animations.forEach((animation) => animation.cancel())
  ref.current = null
}

function visibleThumbnail(trigger) {
  const image = trigger?.querySelector('img')
  if (!image?.complete || !image.naturalWidth) return null
  const { width, height, top, bottom, left, right } = image.getBoundingClientRect()
  return width > 0 && height > 0 && bottom > 0 && top < window.innerHeight
    && right > 0 && left < window.innerWidth ? image : null
}

export function MediaLightbox({ photos, initialIndex, session, findTrigger, onClose, onOpenSource }) {
  const [index, setIndex] = useState(initialIndex)
  const [zoomed, setZoomed] = useState(false)
  const dialogRef = useRef(null)
  const closeRef = useRef(null)
  const layoutRef = useRef(null)
  const paperRef = useRef(null)
  const viewportRef = useRef(null)
  const trackRef = useRef(null)
  const frameRef = useRef(null)
  const gestures = useRef(null)
  const motion = useRef(null)
  const closing = useRef(false)
  const returnTo = useRef(null)
  const photo = photos[index]
  const previous = photos[index - 1]
  const next = photos[index + 1]
  const description = photo.alt ?? photo.media.alt_text
  const caption = photo.media.caption || photo.alt || photo.media.alt_text
  const sourceTitle = photo.post ? photoSourceTitle(photo.post) : ''
  const ratioText = ratioLabel(photo.media)
  const dimensions = photo.media.width && photo.media.height ? `${photo.media.width} × ${photo.media.height}` : ''
  const dateText = photo.media.created_at ? dateLabel(photo.media.created_at) : ''
  const locationText = photo.post?.location || ''
  const hasFooter = Boolean(caption || photo.post || dimensions || ratioText)

  const jumpTo = useCallback((targetIndex) => {
    if (closing.current || targetIndex === index || targetIndex < 0 || targetIndex >= photos.length) return
    stopMotion(motion)
    gestures.current?.stop()
    setZoomed(false)
    setIndex(targetIndex)
  }, [index, photos.length])

  const dismiss = useCallback((animate) => {
    function closeAtPhoto() {
      returnTo.current = photo.media.id
      onClose()
    }

    const dialog = dialogRef.current
    if (!animate || !canFlyPhoto(dialog)) {
      closeAtPhoto()
      return
    }
    if (closing.current) return
    closing.current = true
    const opacity = getComputedStyle(paperRef.current).opacity
    stopMotion(motion)
    gestures.current?.stop()

    const trigger = findTrigger(photo.media.id, session.opener)
    const thumbnail = gestures.current?.zoomed() ? null : visibleThumbnail(trigger)
    const flight = flyPhoto(dialog, frameRef.current, thumbnail, { returning: true, duration: EXIT_MS })
    const options = { duration: EXIT_MS, easing: photoEase(dialog), fill: 'forwards' }
    const group = {
      flight,
      animations: [
        paperRef.current.animate([{ opacity }, { opacity: 0 }], options),
        layoutRef.current.animate([{ opacity: 1 }, { opacity: 0 }], options),
      ],
    }
    motion.current = group
    void Promise.allSettled(group.animations.map((animation) => animation.finished)).then(() => {
      if (motion.current === group) closeAtPhoto()
    })
  }, [onClose, photo.media.id, findTrigger, session.opener])

  useLayoutEffect(() => {
    const dialog = dialogRef.current
    dialog.showModal()
    closeRef.current.focus({ preventScroll: true })
    if (session.animate && canFlyPhoto(dialog)) {
      const thumbnail = visibleThumbnail(session.opener)
      motion.current = {
        flight: flyPhoto(dialog, frameRef.current, thumbnail, { duration: ENTER_MS }),
        animations: [paperRef.current.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ENTER_MS, easing: photoEase(dialog) })],
      }
    }
    return () => {
      stopMotion(motion)
      if (dialog.open) dialog.close()
      const id = returnTo.current
      const trigger = (id !== null && findTrigger(id, session.opener)) || session.opener
      if (!trigger.isConnected) return
      trigger.focus({ preventScroll: true })
      if (id !== null) trigger.scrollIntoView({
        block: 'nearest', inline: 'nearest', behavior: prefersReducedMotion() ? 'instant' : 'smooth',
      })
    }
  }, [session, findTrigger])

  useEffect(() => {
    for (const item of [previous, next]) {
      const target = item && publicImagePath(item.media)
      if (target) preloadImage(target)
    }
  }, [previous, next])

  useLayoutEffect(() => {
    const handler = attachLightboxGestures({
      viewport: viewportRef.current, track: trackRef.current, frame: frameRef.current, paper: paperRef.current,
      canStep: (direction) => direction > 0 ? Boolean(next) : Boolean(previous),
      canInteract: () => !closing.current,
      onInput: () => stopMotion(motion),
      onDismiss: () => dismiss(true),
      onZoom: setZoomed,
      onStep: (direction) => {
        setZoomed(false)
        setIndex(index + direction)
      },
    })
    gestures.current = handler
    return handler.destroy
  }, [index, previous, next, dismiss])

  function handleKey(event) {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault()
      gestures.current?.step(event.key === 'ArrowLeft' ? -1 : 1)
    } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
      if (photos.length > 1) {
        event.preventDefault()
        gestures.current?.step(event.key === 'ArrowUp' ? -1 : 1)
      }
    } else if (event.key === 'Tab') {
      const controls = Array.from(event.currentTarget.querySelectorAll('button, a[href], [tabindex="0"]'))
        .filter((el) => el.offsetParent !== null)
      const first = controls[0]
      const last = controls[controls.length - 1]
      if (!first || !last) return
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus({ preventScroll: true })
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus({ preventScroll: true })
      }
    }
  }

  return createPortal(
    <dialog ref={dialogRef} className="photo-lightbox" aria-label="照片灯箱" onKeyDown={handleKey}
      onCancel={(event) => { event.preventDefault(); dismiss(false) }}>
      <div ref={paperRef} className="lightbox-paper" aria-hidden="true" onClick={() => dismiss(true)} />
      <div ref={layoutRef} className="lightbox-layout" data-multi={photos.length > 1 || undefined}>
        <header className="lightbox-header">
          <p className="lightbox-count" role="status" aria-atomic="true">
            <span className="ps-sr-only">第 {index + 1} 张，共 {photos.length} 张{description && `，${description}`}</span>
            <span aria-hidden="true">
              <strong className="lightbox-frame-code">{frameCode(index)}</strong>
              <span className="lightbox-count-sep">·</span>
              {index + 1} <span>/</span> {photos.length}
            </span>
          </p>
          <div className="lightbox-tools">
            <button type="button" className="wood-tool-btn wood-save-btn lightbox-control" onClick={() => gestures.current?.toggleZoom()}>
              {zoomed ? '还原' : '放大'}
            </button>
            <button ref={closeRef} type="button" className="wood-tool-btn wood-save-btn lightbox-control lightbox-close"
              onClick={(event) => dismiss(event.detail > 0)}>关闭 <span aria-hidden="true">×</span></button>
          </div>
        </header>

        {photos.length > 1 && (
          <nav className="lightbox-rail" aria-label="缩略图快速跳转">
            {photos.map((item, itemIndex) => (
              <LightboxRailThumb
                key={item.media.id}
                photo={item}
                itemIndex={itemIndex}
                activeIndex={index}
                onSelect={jumpTo}
              />
            ))}
          </nav>
        )}

        {photos.length > 1 && <button type="button" className="wood-tool-btn lightbox-control lightbox-arrow lightbox-previous"
          aria-label="上一张照片" aria-disabled={!previous} onClick={() => gestures.current?.step(-1)}>
          <InkArrow direction="left" size={22} carved />
        </button>}

        <div ref={viewportRef} className="lightbox-viewport">
          <div ref={trackRef} className="lightbox-track">
            <div className="lightbox-slide lightbox-slide-before" aria-hidden="true">
              {previous && <LightboxFrame key={previous.media.id} photo={previous} preview />}
            </div>
            <div className="lightbox-slide lightbox-slide-current">
              <LightboxFrame key={photo.media.id} photo={photo} frameRef={frameRef} />
            </div>
            <div className="lightbox-slide lightbox-slide-after" aria-hidden="true">
              {next && <LightboxFrame key={next.media.id} photo={next} preview />}
            </div>
          </div>
        </div>

        {photos.length > 1 && <button type="button" className="wood-tool-btn lightbox-control lightbox-arrow lightbox-next"
          aria-label="下一张照片" aria-disabled={!next} onClick={() => gestures.current?.step(1)}>
          <InkArrow direction="right" size={22} carved />
        </button>}

        {hasFooter && (
          <footer className="lightbox-footer">
            <div className="lightbox-footer-meta">
              {(caption || sourceTitle) && (
                <p className="lightbox-caption">{caption || sourceTitle}</p>
              )}
              {(dateText || locationText || (caption && sourceTitle)) && (
                <p className="lightbox-submeta">
                  {caption && sourceTitle && <span>{sourceTitle}</span>}
                  {caption && sourceTitle && (dateText || locationText) && <span aria-hidden="true">·</span>}
                  {dateText && <time dateTime={photo.media.created_at}>{dateText}</time>}
                  {locationText && (
                    <>
                      {dateText && <span aria-hidden="true">·</span>}
                      <span>{locationText}</span>
                    </>
                  )}
                </p>
              )}
            </div>

            <div className="lightbox-footer-actions">
              {(ratioText || dimensions) && (
                <div className="lightbox-specs" aria-label="画面规格">
                  {ratioText && <span className="lightbox-spec-pill">{ratioText}</span>}
                  {dimensions && <span className="lightbox-spec-pill">{dimensions}</span>}
                </div>
              )}
              {photo.post && (
                <Link className="wood-tool-btn wood-save-btn lightbox-control" to={photo.post.url}
                  aria-label={`阅读原文：${sourceTitle}`}
                  onClick={(event) => onOpenSource?.(event, photo.media.id)}>
                  <span>阅读原文</span>
                  <InkArrow direction="right" size={14} />
                </Link>
              )}
            </div>
          </footer>
        )}
      </div>
    </dialog>, document.body,
  )
}
