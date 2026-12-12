import { prefersReducedMotion } from './photoMotion.js'

const DRAG_START = 9
const TURN_DISTANCE = 35
const WHEEL_PAUSE = 320

// 先整批读取本帧相纸的位置、倾角、缩放和透明度，再停掉过渡。
// 手指只移动整组相纸，拖动期间不再量布局。
function holdPrints(stage) {
  const prints = [...stage.querySelectorAll('.album-print')].map((element) => {
    const { transform, opacity } = getComputedStyle(element)
    return { element, transform, opacity }
  })
  for (const { element, transform, opacity } of prints) {
    element.style.setProperty('--album-pose', transform)
    element.style.setProperty('--album-alpha', opacity)
  }
  stage.dataset.held = ''
  const center = stage.querySelector('[data-slot="center"]')
  const first = !center.previousElementSibling
  const last = !center.nextElementSibling
  return {
    move(dx) {
      const edge = dx > 0 ? first : last
      const distance = edge ? dx / (1 + Math.abs(dx) / (2 * TURN_DISTANCE)) : dx
      stage.style.setProperty('--album-drag', distance + 'px')
    },
    release() {
      delete stage.dataset.held
      stage.style.removeProperty('--album-drag')
      for (const { element } of prints) {
        element.style.removeProperty('--album-pose')
        element.style.removeProperty('--album-alpha')
      }
    },
  }
}

export function attachAlbumWheel(stage, onStep, { follow = true } = {}) {
  const controller = new AbortController()
  const options = { signal: controller.signal }
  let pointer
  let lastWheel = -Infinity
  let suppressClick = false

  function down(event) {
    if (!event.isPrimary || event.button !== 0) return
    // 未捕获时可能在舞台外松开，不能让上一次手势锁住下一次。
    if (pointer) reset()
    suppressClick = false
    const prints = follow && !prefersReducedMotion() ? holdPrints(stage) : null
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, dragging: false, prints }
    // 横拖确认前保留原点击目标，指针移出相纸再松开也能收到结束事件。
    if (prints) event.target.setPointerCapture(event.pointerId)
  }

  function move(event) {
    if (pointer?.id !== event.pointerId) return
    const dx = event.clientX - pointer.x
    const dy = event.clientY - pointer.y
    if (!pointer.dragging) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) <= DRAG_START) return
      // 松手还在同一张照片上时，浏览器也可能合成点击。只拦这次手势，下一次按下照常响应。
      suppressClick = true
      if (Math.abs(dy) >= Math.abs(dx)) {
        reset()
        return
      }
      pointer.dragging = true
      stage.setPointerCapture(event.pointerId)
      stage.dataset.dragging = ''
    }

    pointer.prints?.move(dx)
  }

  function end(event) {
    if (pointer?.id !== event.pointerId) return
    // 触屏从按钮的隐式捕获交接给舞台时，按钮的捕获结束事件也会冒泡。
    if (event.type === 'lostpointercapture' && pointer.dragging && event.target !== stage) return
    const dx = event.clientX - pointer.x
    const dragged = pointer.dragging
    reset()
    if (!dragged) return
    if (event.type === 'pointerup' && Math.abs(dx) > TURN_DISTANCE) onStep(dx < 0 ? 1 : -1)
  }

  function reset() {
    pointer?.prints?.release()
    pointer = undefined
    delete stage.dataset.dragging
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
    if (event.detail > 0 && suppressClick) {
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
