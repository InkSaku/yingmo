import { isPlainLinkClick } from '../app/readingPosition.js'
import { canFlyPhoto, photoFrameKeyframe } from './photoFlight.js'

const HANDOFF_MS = 400
let journey = null
let flight = null

function photoFrame(root, mediaId) {
  const plate = root?.querySelector('[data-reading-photo]')
  return plate && (mediaId == null || plate.dataset.readingPhoto === mediaId)
    ? plate.querySelector('.public-image') : null
}

function visibleBox(frame) {
  const box = frame?.getBoundingClientRect()
  if (!box?.width || !box.height || box.bottom <= 54 || box.top >= window.innerHeight) return null
  return box
}

function takePhoto(frame, mediaId) {
  if (flight?.mediaId === mediaId) {
    flight.animation.pause()
    const { transform, clipPath } = getComputedStyle(flight.image)
    return { src: flight.image.src, base: flight.base, keyframe: { transform, clipPath } }
  }

  const box = visibleBox(frame)
  const image = Array.from(frame?.querySelectorAll('img') || []).reverse()
    .find((item) => item.complete && item.naturalWidth && item.naturalHeight)
  return box && image ? {
    box, src: image.currentSrc || image.src, ratio: image.naturalWidth / image.naturalHeight,
  } : null
}

function stopFlight() {
  flight?.stop()
}

function clearJourney() {
  if (journey?.timer) window.clearTimeout(journey.timer)
  journey = null
}

function waitForPage(handoff, source) {
  clearJourney()
  const pending = { ...handoff, source, timer: 0 }
  pending.timer = window.setTimeout(() => {
    if (journey === pending) {
      clearJourney()
      stopFlight()
    }
  }, HANDOFF_MS)
  journey = pending
}

function setDestination(current, frame) {
  current.restoreDestination?.()
  frame.closest('.article-cover-early')?.setAttribute('data-shared-photo-reveal', '')
  const visibility = frame.style.visibility
  frame.style.visibility = 'hidden'
  current.destination = frame
  current.restoreDestination = () => { frame.style.visibility = visibility }
}

function movePhoto(source, frame, mediaId) {
  stopFlight()
  const end = visibleBox(frame)
  if (!source || !end || !frame.querySelector('img') || !canFlyPhoto(frame)) return
  const height = source.base ? null : end.width / source.ratio
  const base = source.base ?? { left: end.left, top: end.top + (end.height - height) / 2, width: end.width, height }
  const image = document.createElement('img')
  image.className = 'reading-photo-flight'
  image.alt = ''
  image.setAttribute('aria-hidden', 'true')
  image.src = source.src
  Object.assign(image.style, {
    left: `${base.left}px`, top: `${base.top}px`, width: `${base.width}px`, height: `${base.height}px`,
  })
  document.body.append(image)
  const animation = image.animate([source.keyframe ?? photoFrameKeyframe(base, source.box), photoFrameKeyframe(base, end)], {
    duration: window.matchMedia('(max-width: 720px)').matches ? 260 : 220,
    easing: getComputedStyle(frame).getPropertyValue('--mono-ease-lens').trim(),
    fill: 'both',
  })
  const scroll = window.scrollY
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
  const current = { mediaId, image, animation, base, end, stop }
  function keepInView() {
    if (Math.abs(window.scrollY - scroll) > 1) stop()
  }
  function stop() {
    if (flight !== current) return
    flight = null
    animation.cancel()
    image.remove()
    current.restoreDestination?.()
    window.removeEventListener('scroll', keepInView)
    window.removeEventListener('resize', stop)
    motion.removeEventListener?.('change', stop)
  }
  flight = current
  setDestination(current, frame)
  window.addEventListener('scroll', keepInView, { passive: true })
  window.addEventListener('resize', stop)
  motion.addEventListener?.('change', stop)
  void animation.finished.then(stop, stop)
}

function pointerNavigation(event) {
  return isPlainLinkClick(event) && event.detail > 0 && canFlyPhoto(event.currentTarget)
}

export function leavePostListPhoto(event, listKey) {
  if (!isPlainLinkClick(event)) return
  const link = event.currentTarget
  const frame = photoFrame(link)
  const mediaId = frame?.closest('[data-reading-photo]')?.dataset.readingPhoto
  const source = mediaId && pointerNavigation(event) ? takePhoto(frame, mediaId) : null
  if (source && link.pathname.startsWith('/posts/') && !link.hash) {
    waitForPage({ direction: 'article', listKey, path: link.pathname, mediaId }, source)
  } else {
    clearJourney()
    stopFlight()
  }
}

export function arriveAtArticlePhoto(path, articleKey, hash, page) {
  if (journey?.articleKey === articleKey && journey.direction === 'inside' && flight) {
    const frame = photoFrame(page, journey.mediaId)
    if (frame === flight.destination) return
    const box = visibleBox(frame)
    if (box && ['left', 'top', 'width', 'height'].every((part) => Math.abs(flight.end[part] - box[part]) < 1)) {
      setDestination(flight, frame)
    } else stopFlight()
    return
  }
  if (journey?.direction !== 'article' || journey.path !== path) return

  const { source, listKey, mediaId } = journey
  clearJourney()
  if (hash || !page) {
    stopFlight()
    return
  }
  const frame = photoFrame(page, mediaId)
  journey = { direction: 'inside', listKey, articleKey, mediaId }
  movePhoto(source, frame, mediaId)
}

export function leaveArticlePhoto(event, articleKey, page) {
  if (journey?.articleKey !== articleKey || journey.direction !== 'inside' || !isPlainLinkClick(event)) return
  const { listKey, mediaId } = journey
  const frame = photoFrame(page, mediaId)
  const source = pointerNavigation(event) ? takePhoto(frame, mediaId) : null
  if (source) waitForPage({ direction: 'list', listKey, mediaId }, source)
  else {
    clearJourney()
    stopFlight()
  }
}

export function clearArticlePhoto(articleKey) {
  if (journey?.direction !== 'inside' || journey.articleKey !== articleKey) return
  clearJourney()
  stopFlight()
}

export function arriveAtPostListPhoto(listKey, entry) {
  const returning = journey?.direction === 'list' && journey.listKey === listKey ? journey : null
  clearJourney()
  if (returning) movePhoto(returning.source, photoFrame(entry, returning.mediaId), returning.mediaId)
  else stopFlight()
}
