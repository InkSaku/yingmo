// 软键盘可能只缩小可见视口，布局视口仍与原来一样高。捏合放大时让浏览器自行平移。
export function noteInsets(viewport, layoutHeight) {
  if (!viewport || viewport.scale !== 1) return { top: 0, bottom: 0 }
  const top = Math.max(0, viewport.offsetTop)
  const bottom = Math.max(0, layoutHeight - viewport.height - top)
  return { top, bottom }
}

export function followNoteCaret(caret, previous, next, barHeight) {
  if (!caret || previous.scale !== 1 || next.scale !== 1 || next.height >= previous.height) return false
  const wasVisible = caret.bottom > previous.top + barHeight && caret.top < previous.top + previous.height
  return wasVisible && (caret.top < next.top + barHeight || caret.bottom > next.top + next.height)
}
