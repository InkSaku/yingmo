import { twoDigits } from '../data/pickerDate.js'
import { prefersReducedMotion } from './photoMotion.js'

const wrap = (n, size) => (n % size + size) % size

export function wheelDigits(position, limit) {
  return twoDigits(wrap(Math.round(position), limit))
}

// 速度单位为 px/ms。慢拖只就近落格，快拨最多再走半圈，停住再松手不续滑。
export function wheelDestination(position, velocity, limit) {
  const speed = Math.max(0, Math.abs(velocity) - .42)
  const distance = Math.min(limit / 2, speed * (6 + speed * 2))
  return Math.round(position + Math.sign(velocity) * distance)
}

export function attachTimeWheel(root, limit, onChange) {
  const input = root.querySelector('input')
  const slots = [...root.querySelector('.picker-reel').children]
  const controller = new AbortController()
  const options = { signal: controller.signal }
  let position = Number(input.value)
  let frame, drag, stepTarget
  let suppressClick = false

  // 只在窗口边缘轮换数字，跟手和滑行时不让整张日历逐帧重绘。
  function paint(next) {
    position = next
    const first = Math.round(position) - Math.floor(slots.length / 2)
    for (let i = first; i < first + slots.length; i++) {
      const slot = slots[wrap(i, slots.length)]
      const offset = i - position
      const distance = Math.min(1.5, Math.abs(offset))
      const digits = wheelDigits(i, limit)
      if (slot.textContent !== digits) slot.textContent = digits
      slot.style.transform = `translateY(${offset * 100}%) scale(${1 - .32 * distance})`
      slot.style.opacity = 1 - .51 * distance
    }
  }

  function stop() {
    cancelAnimationFrame(frame)
    frame = stepTarget = undefined
  }

  function set(value) {
    stop()
    paint(Number(value))
    onChange(value)
  }

  function settle(target, stepping = false) {
    stop()
    const from = position
    const distance = target - from
    const value = wheelDigits(target, limit)
    if (prefersReducedMotion() || Math.abs(distance) < .01) return set(value)
    if (stepping) {
      // 连点、连续滚动按目标累加，刚点完就确认也能拿到新值。
      stepTarget = target
      onChange(value)
    }
    const start = performance.now()
    const duration = Math.min(720, 140 + Math.abs(distance) * 25)
    function tick(now) {
      const t = Math.max(0, (now - start) / duration)
      if (t >= 1) return set(value)
      paint(target - distance * (1 - t) ** 2)
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
  }

  function step(delta) {
    settle((stepTarget ?? Math.round(position)) + delta, true)
  }

  function down(event) {
    if (!event.isPrimary || event.button !== 0 || drag) return
    const braking = frame != null && stepTarget == null
    // 鼠标按下时不抢焦点。触屏留给浏览器合成轻点，否则 WebKit 会连 click 一起取消。
    if (event.pointerType === 'mouse' || braking) event.preventDefault()
    if (event.target !== document.activeElement) root.parentElement.querySelector('input:focus')?.blur()
    suppressClick = braking
    if (braking) stop()
    event.target.setPointerCapture(event.pointerId)
    drag = {
      id: event.pointerId, y: event.clientY, row: root.clientHeight / 3,
      lastY: event.clientY, time: event.timeStamp, velocity: 0, moving: false,
    }
  }

  function move(event) {
    if (drag?.id !== event.pointerId) return
    const dy = drag.y - event.clientY
    if (!drag.moving) {
      if (Math.abs(dy) < 5) return
      stop()
      input.blur()
      drag.start = position
      suppressClick = drag.moving = true
      root.dataset.dragging = ''
    }
    const elapsed = event.timeStamp - drag.time
    if (elapsed > 0) {
      const speed = (drag.lastY - event.clientY) / elapsed
      drag.velocity += (speed - drag.velocity) * Math.min(1, elapsed / 36)
      drag.lastY = event.clientY
      drag.time = event.timeStamp
    }
    paint(drag.start + dy / drag.row)
  }

  function end(event) {
    if (drag?.id !== event.pointerId) return
    const { moving, time, velocity } = drag
    drag = undefined
    delete root.dataset.dragging
    if (!moving && !suppressClick) return
    const flick = event.type === 'pointerup' && !prefersReducedMotion()
    const decay = Math.max(0, Math.min(1, (90 - (event.timeStamp - time)) / 60))
    settle(wheelDestination(position, flick ? velocity * decay : 0, limit))
  }

  let delta = 0, lastWheel = 0
  function wheel(event) {
    if (event.ctrlKey || !event.deltaY || drag) return
    event.preventDefault()
    if (event.timeStamp - lastWheel > 150 || delta * event.deltaY < 0) delta = 0
    lastWheel = event.timeStamp
    delta += event.deltaMode ? Math.sign(event.deltaY) * 40 : event.deltaY
    if (Math.abs(delta) < 40) return
    input.blur()
    step(Math.sign(delta))
    delta = 0
  }

  paint(position)
  root.addEventListener('pointerdown', down, options)
  root.addEventListener('pointermove', move, options)
  root.addEventListener('pointerup', end, options)
  root.addEventListener('pointercancel', end, options)
  root.addEventListener('lostpointercapture', end, options)
  root.addEventListener('wheel', wheel, { ...options, passive: false })
  root.addEventListener('click', event => {
    if (suppressClick && event.detail > 0) {
      event.preventDefault()
      event.stopPropagation()
    }
  }, { ...options, capture: true })

  return {
    step, set,
    // 滑行中按「确定」，取中线当下的读数。
    read: () => wheelDigits(stepTarget ?? position, limit),
    dispose() {
      stop()
      controller.abort()
    },
  }
}
