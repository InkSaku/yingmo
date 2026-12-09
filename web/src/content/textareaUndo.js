const TYPING_TARGET = 'input:not([type=file]):not([type=button]):not([type=submit]), textarea, select, [contenteditable=""], [contenteditable="true"]'

function isHighSurrogate(code) {
  return code >= 0xd800 && code <= 0xdbff
}

function isLowSurrogate(code) {
  return code >= 0xdc00 && code <= 0xdfff
}

// 只找出前后真正变了的那一段，让浏览器把它当成一次输入：撤销记录里就是“一步”。
function changedRange(previous, next) {
  let start = 0
  const shorter = Math.min(previous.length, next.length)
  while (start < shorter && previous[start] === next[start]) start += 1
  if (start > 0 && isHighSurrogate(previous.charCodeAt(start - 1))) start -= 1

  let previousEnd = previous.length
  let nextEnd = next.length
  while (previousEnd > start && nextEnd > start && previous[previousEnd - 1] === next[nextEnd - 1]) {
    previousEnd -= 1
    nextEnd -= 1
  }
  if (previousEnd < previous.length && isLowSurrogate(previous.charCodeAt(previousEnd))) {
    previousEnd += 1
    nextEnd += 1
  }
  return { start, previousEnd, text: next.slice(start, nextEnd) }
}

/** 作者正在别的输入框里打字时不抢焦点：此时改正文只能走状态，不进撤销记录。 */
export function typingElsewhere(textarea) {
  const active = document.activeElement
  return Boolean(active && active !== textarea && active.matches?.(TYPING_TARGET))
}

/**
 * 用浏览器的编辑命令把正文改成 next，保住 ⌘Z / ⌘⇧Z。
 * 直接给受控 textarea 赋值会清空浏览器的撤销记录，连之前打的字也撤不回。
 * 返回 false 时（浏览器不支持、或结果对不上）由调用方改走状态更新。
 */
export function writeTextareaUndoable(textarea, next) {
  if (!textarea || typeof document.execCommand !== 'function') return false
  const previous = textarea.value
  if (previous === next) return true
  const { start, previousEnd, text } = changedRange(previous, next)
  textarea.focus({ preventScroll: true })
  // 被模态框挡住或藏起来时焦点进不来，编辑命令会落到别的输入框上，所以只能放弃。
  if (document.activeElement !== textarea) return false
  textarea.setSelectionRange(start, previousEnd)
  let applied
  try {
    applied = text
      ? document.execCommand('insertText', false, text)
      : document.execCommand('delete', false)
  } catch {
    applied = false
  }
  return applied && textarea.value === next
}
