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
  if (delta) window.scrollBy({ top: delta, behavior: 'instant' })
}
