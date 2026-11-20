import { photoEase, prefersReducedMotion } from '../motion/photoMotion.js'

const REST = { scale: 1, x: 0, y: 0 }
const translation = (x, y) => `translate3d(${x}px, ${y}px, 0)`
const point = (event) => ({ x: event.clientX, y: event.clientY })
const shouldCommit = (distance, velocity, size) => Math.abs(distance) > Math.min(104, size * .2)
  || (Math.abs(distance) > 28 && velocity * Math.sign(distance) > .65)
const resistance = (offset) => offset / (1 + Math.abs(offset) / 180)

function clampPan(offset, photoSize, viewportSize, scale) {
  const limit = Math.max(0, (photoSize * scale - viewportSize) / 2)
  return Math.min(limit, Math.max(-limit, offset))
}

function zoomAround(view, scale, origin, target = origin) {
  const bounded = Math.min(4, Math.max(1, scale))
  const ratio = bounded / view.scale
  return { scale: bounded, x: target.x - (origin.x - view.x) * ratio, y: target.y - (origin.y - view.y) * ratio }
}

export function attachLightboxGestures({ viewport, track, frame, paper, canStep, onStep, onDismiss, onZoom, canInteract, onInput }) {
  const pointers = new Map()
  let gesture = null
  let view = REST
  let slide = { x: 0, y: 0 }
  let motion = null
  let geometry
  const easing = photoEase(viewport)

  function setView(candidate) {
    const zoomed = candidate.scale > 1
    if (zoomed !== (view.scale > 1)) onZoom(zoomed)
    view = zoomed ? {
      scale: candidate.scale,
      x: clampPan(candidate.x, geometry.photoWidth, geometry.width, candidate.scale),
      y: clampPan(candidate.y, geometry.photoHeight, geometry.height, candidate.scale),
    } : REST
    frame.style.transform = `${translation(view.x, view.y)} scale(${view.scale})`
    viewport.dataset.zoomed = String(zoomed)
  }

  function measure() {
    const rect = viewport.getBoundingClientRect()
    geometry = { width: rect.width, height: rect.height, x: rect.left + rect.width / 2, y: rect.top + rect.height / 2,
      photoWidth: frame.offsetWidth, photoHeight: frame.offsetHeight }
    if (view.scale > 1) setView(view)
  }

  function setSlide(x, y) {
    slide = { x, y }
    if (prefersReducedMotion()) {
      track.style.removeProperty('transform')
      paper.style.removeProperty('opacity')
      return
    }
    track.style.transform = translation(x, y)
    paper.style.opacity = String(1 - Math.min(.62, y / Math.max(1, geometry.height)))
  }

  function stopMotion(freeze = false) {
    if (!motion) return
    if (freeze) {
      const transform = getComputedStyle(track).transform
      const matrix = transform === 'none' ? new DOMMatrixReadOnly() : new DOMMatrixReadOnly(transform)
      const opacity = getComputedStyle(paper).opacity
      setSlide(matrix.m41, matrix.m42)
      paper.style.opacity = opacity
    }
    motion.track.cancel()
    motion.paper?.cancel()
    motion = null
  }

  function settle(x = 0, done) {
    stopMotion(true)
    if (prefersReducedMotion() || typeof track.animate !== 'function') {
      setSlide(x, 0)
      done?.()
      return
    }
    const before = track.style.transform || 'none'
    const fade = paper.style.opacity || '1'
    setSlide(x, 0)
    const options = { duration: 180, easing }
    const current = {
      track: track.animate([{ transform: before }, { transform: track.style.transform }], options),
      paper: fade !== '1' ? paper.animate([{ opacity: fade }, { opacity: 1 }], options) : null,
    }
    motion = current
    void current.track.finished.then(() => {
      if (motion !== current) return
      motion = null
      done?.()
    }, () => {})
  }

  function clearPointers() {
    const ids = [...pointers.keys()]
    pointers.clear()
    gesture = null
    for (const id of ids) {
      if (viewport.hasPointerCapture(id)) viewport.releasePointerCapture(id)
    }
  }

  function step(direction, animate = false) {
    if (!canInteract() || !canStep(direction)) return
    onInput()
    clearPointers()
    if (animate && !prefersReducedMotion()) settle(-direction * geometry.width, () => onStep(direction))
    else onStep(direction)
  }

  function beginSingle(pointer, { panOnly = false, backdrop = false } = {}) {
    gesture = { kind: 'single', axis: panOnly || view.scale > 1 ? 'pan' : null, start: pointer, base: view,
      offset: slide, last: pointer, time: performance.now(), vx: 0, vy: 0, backdrop }
  }

  function pinchPosition() {
    const [a, b] = pointers.values()
    return { distance: Math.hypot(a.x - b.x, a.y - b.y),
      center: { x: (a.x + b.x) / 2 - geometry.x, y: (a.y + b.y) / 2 - geometry.y } }
  }

  function down(event) {
    if (!canInteract() || event.button !== 0 || pointers.size >= 2) return
    onInput()
    stopMotion(true)
    measure()
    viewport.setPointerCapture(event.pointerId)
    const current = point(event)
    pointers.set(event.pointerId, current)
    if (pointers.size === 1) beginSingle(current, { backdrop: !event.target.closest('.lightbox-frame') })
    else {
      const pinch = pinchPosition()
      gesture = { kind: 'pinch', base: view, origin: pinch.center, distance: Math.max(1, pinch.distance) }
      setSlide(0, 0)
    }
  }

  function move(event) {
    if (!pointers.has(event.pointerId)) return
    const current = point(event)
    pointers.set(event.pointerId, current)
    if (gesture.kind === 'pinch') {
      const pinch = pinchPosition()
      setView(zoomAround(gesture.base, gesture.base.scale * pinch.distance / gesture.distance, gesture.origin, pinch.center))
      return
    }

    const dx = current.x - gesture.start.x
    const dy = current.y - gesture.start.y
    const now = performance.now()
    const elapsed = Math.max(1, now - gesture.time)
    gesture.vx = (current.x - gesture.last.x) / elapsed
    gesture.vy = (current.y - gesture.last.y) / elapsed
    gesture.last = current
    gesture.time = now
    if (!gesture.axis && Math.hypot(dx, dy) > 8) gesture.axis = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y'

    if (gesture.axis === 'pan') setView({ scale: view.scale, x: gesture.base.x + dx, y: gesture.base.y + dy })
    if (gesture.axis === 'x') {
      const offset = dx + gesture.offset.x
      setSlide(canStep(offset < 0 ? 1 : -1) ? offset : resistance(offset), 0)
    }
    if (gesture.axis === 'y') setSlide(0, Math.max(0, dy + gesture.offset.y))
  }

  function end(event) {
    if (!pointers.has(event.pointerId)) return
    pointers.delete(event.pointerId)
    if (event.type !== 'pointerup') {
      clearPointers()
      settle()
      return
    }
    if (pointers.size === 1) {
      beginSingle(pointers.values().next().value, { panOnly: true })
      return
    }

    const last = gesture
    gesture = null
    const recent = performance.now() - last.time < 80
    const dx = last.last.x - last.start.x
    const dy = last.last.y - last.start.y
    const direction = dx < 0 ? 1 : -1
    if (last.backdrop && !last.axis && Math.hypot(dx, dy) < 8) {
      onDismiss()
    } else if (last.axis === 'x' && canStep(direction) && shouldCommit(dx, recent ? last.vx : 0, geometry.width)) {
      step(direction, true)
    } else if (last.axis === 'y' && dy > 0 && shouldCommit(dy, recent ? last.vy : 0, geometry.height)) {
      onDismiss()
    } else settle()
  }

  const listeners = { pointerdown: down, pointermove: move, pointerup: end, pointercancel: end, lostpointercapture: end }
  for (const [type, handler] of Object.entries(listeners)) viewport.addEventListener(type, handler)
  const resize = new ResizeObserver(measure)
  resize.observe(viewport)
  resize.observe(frame)
  measure()

  return {
    step,
    stop() { stopMotion(true); clearPointers() },
    toggleZoom() {
      if (!canInteract()) return
      onInput()
      stopMotion()
      clearPointers()
      setSlide(0, 0)
      setView(view.scale > 1 ? REST : { scale: 2.5, x: 0, y: 0 })
    },
    zoomed: () => view.scale > 1,
    destroy() {
      stopMotion()
      clearPointers()
      resize.disconnect()
      for (const [type, handler] of Object.entries(listeners)) viewport.removeEventListener(type, handler)
      track.style.removeProperty('transform')
      paper.style.removeProperty('opacity')
      viewport.removeAttribute('data-zoomed')
    },
  }
}
