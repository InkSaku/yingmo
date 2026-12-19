// iOS 缩放或转屏后 visualViewport.scale 可能出现极小浮点漂移（如 1.000001），按未缩放处理。
export function isUnzoomed(scale) {
  return Math.abs((scale ?? 1) - 1) <= 0.01
}

// 页面留白只跟键盘高度走。可见视口平移时若连留白一起改，页高会变，浏览器夹住滚动位置，正文就跟着跳。
export function keyboardInsets(viewport, layoutHeight) {
  if (!viewport || !isUnzoomed(viewport.scale)) return { keyboard: 0, inset: 0 }
  const keyboard = Math.max(0, Math.round(layoutHeight - viewport.height))
  return { keyboard, inset: Math.max(0, keyboard - Math.round(viewport.offsetTop)) }
}

// 编辑时才让出一到两行，滚动阅读时不要把作者拉回光标。
export function writingScrollDelta(caret, top, bottom) {
  const room = bottom - top - caret.height
  if (room <= 0) return 0
  const gap = Math.min(caret.height * 2, room / 2)
  if (caret.bottom > bottom - gap / 4) return Math.ceil(caret.bottom + gap - bottom)
  if (caret.top < top) return Math.floor(caret.top - gap - top)
  return 0
}

// 有些浏览器会自动保持原句在屏内，只有重新折行把原句移出视口才补偿。
export function reflowScrollDelta(caret, previousCenter, top, bottom) {
  const previousY = caret.top - caret.localTop + previousCenter
  if (previousY < top || previousY > bottom) return 0
  if (caret.top >= top && caret.bottom <= bottom) return 0
  return caret.localTop + caret.height / 2 - previousCenter
}

export function revealWritingCaret(textarea, caret, previousCenter) {
  const editor = textarea.closest('.canvas-editor')
  if (!editor || !caret || document.activeElement !== textarea) return
  const viewport = window.visualViewport
  const start = viewport?.offsetTop ?? 0
  const end = start + (viewport?.height ?? window.innerHeight)
  const bar = editor.querySelector('.canvas-bar')?.getBoundingClientRect()
  const trays = [...editor.querySelectorAll('.studio-dock:not([inert]), .studio-undo')]
    .map(tray => tray.getBoundingClientRect()).filter(tray => tray.height)
  const top = Math.max(start, bar?.bottom ?? 0)
  const bottom = Math.min(end, ...trays.map(tray => tray.top))
  const delta = previousCenter === undefined
    ? writingScrollDelta(caret, top, bottom)
    : reflowScrollDelta(caret, previousCenter, top, bottom)
  if (!delta) return
  window.scrollBy({ top: delta, behavior: 'instant' })
  // 浏览器的 scroll 事件晚一帧才到。当场对齐，工具栏不会先闪到正文中间再回来。
  viewport?.dispatchEvent(new Event('scroll'))
}

export function followWritingCaret(caret, previous, next, barHeight, reserve = 0) {
  if (!caret || !isUnzoomed(previous.scale) || !isUnzoomed(next.scale) || next.height >= previous.height) return false
  const wasVisible = caret.bottom > previous.top + barHeight && caret.top < previous.top + previous.height - reserve
  return wasVisible && (caret.top < next.top + barHeight || caret.bottom > next.top + next.height - reserve)
}
