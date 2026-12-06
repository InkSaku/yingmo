import { prefersReducedMotion } from './photoMotion.js'

const DRAG_START = 9
const TURN_DISTANCE = 35
const WHEEL_PAUSE = 320

export function attachAlbumWheel(stage, onStep, { follow = true } = {}) {
  const controller = new AbortController()
  const options = { signal: controller.signal }
  let pointer
  let lastWheel = -Infinity
  let lastDrag = -Infinity

  function down(event) {
    if (!event.isPrimary || event.button !== 0) return
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, dragging: false }
  }

  function move(event) {
    if (pointer?.id !== event.pointerId) return
    const dx = event.clientX - pointer.x
    const dy = event.clientY - pointer.y
    if (!pointer.dragging) {
      if (Math.abs(dy) > DRAG_START && Math.abs(dy) >= Math.abs(dx)) {
        pointer = undefined
        return
      }
      if (Math.abs(dx) <= DRAG_START) return
      pointer.dragging = true
      stage.setPointerCapture(event.pointerId)
      stage.dataset.dragging = ''
    }

    if (follow && !prefersReducedMotion()) {
      const offset = Math.min(135, Math.max(-135, dx * .7))
      stage.style.setProperty('--album-drag', offset + 'px')
    }
  }

  function end(event) {
    if (pointer?.id !== event.pointerId) return
    // 触屏从按钮的隐式捕获交接给舞台时，按钮的捕获结束事件也会冒泡。
    if (event.type === 'lostpointercapture' && event.target !== stage) return
    const dx = event.clientX - pointer.x
    const dragged = pointer.dragging
    pointer = undefined
    reset()
    if (!dragged) return
    lastDrag = performance.now()
    if (event.type === 'pointerup' && Math.abs(dx) > TURN_DISTANCE) onStep(dx < 0 ? 1 : -1)
  }

  function reset() {
    delete stage.dataset.dragging
    stage.style.removeProperty('--album-drag')
  }

  function wheel(event) {
    if (event.ctrlKey || Math.abs(event.deltaX) < Math.max(10, Math.abs(event.deltaY))) return
    event.preventDefault()
    const now = performance.now()
    if (now - lastWheel < WHEEL_PAUSE) return
    lastWheel = now
    onStep(event.deltaX > 0 ? 1 : -1)
  }

  function preventDragClick(event) {
    if (event.detail > 0 && performance.now() - lastDrag < 100) {
      event.preventDefault()
      event.stopPropagation()
    }
  }

  stage.addEventListener('pointerdown', down, options)
  stage.addEventListener('pointermove', move, options)
  stage.addEventListener('pointerup', end, options)
  stage.addEventListener('pointercancel', end, options)
  stage.addEventListener('lostpointercapture', end, options)
  stage.addEventListener('wheel', wheel, { ...options, passive: false })
  stage.addEventListener('click', preventDragClick, { ...options, capture: true })
  return () => {
    controller.abort()
    if (pointer && stage.hasPointerCapture(pointer.id)) stage.releasePointerCapture(pointer.id)
    reset()
  }
}
