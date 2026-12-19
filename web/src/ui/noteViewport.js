// 软键盘可能只缩小可见视口，布局视口仍与原来一样高。捏合放大时让浏览器自行平移。
// top 和 bottom 随平移变，给书眉和提示用。页面留白用 keyboard，平移时页高不变，正文不跳。
export function noteInsets(viewport, layoutHeight) {
  if (!viewport || viewport.scale !== 1) return { top: 0, bottom: 0, keyboard: 0 }
  const top = Math.max(0, viewport.offsetTop)
  const keyboard = Math.max(0, layoutHeight - viewport.height)
  return { top, bottom: Math.max(0, keyboard - top), keyboard }
}

export function followNoteCaret(caret, previous, next, barHeight) {
  if (!caret || previous.scale !== 1 || next.scale !== 1 || next.height >= previous.height) return false
  const wasVisible = caret.bottom > previous.top + barHeight && caret.top < previous.top + previous.height
  return wasVisible && (caret.top < next.top + barHeight || caret.bottom > next.top + next.height)
}
