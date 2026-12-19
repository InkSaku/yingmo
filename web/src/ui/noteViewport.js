import { isUnzoomed } from './writingCaret.js'

// 软键盘可能只缩小可见视口，布局视口仍与原来一样高。捏合放大时让浏览器自行平移。
// top 和 bottom 随平移变，给书眉和提示用。页面留白用 keyboard，平移时页高不变，正文不跳。
export function noteInsets(viewport, layoutHeight) {
  if (!viewport || !isUnzoomed(viewport.scale)) return { top: 0, bottom: 0, keyboard: 0 }
  const top = Math.max(0, viewport.offsetTop)
  const keyboard = Math.max(0, layoutHeight - viewport.height)
  return { top, bottom: Math.max(0, keyboard - top), keyboard }
}
