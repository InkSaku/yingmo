export function saveReadingPosition(event, key, position) {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
  // 历史条目只记录列表篇数和位置，内容由后端重新读取。
  window.history.replaceState({ ...window.history.state, [key]: position }, '')
}

export function restoreReadingPosition(entry, offset) {
  const top = Math.min(offset, window.innerHeight - 40)
  window.scrollBy({ top: entry.getBoundingClientRect().top - top, behavior: 'instant' })
  entry.focus({ preventScroll: true })
}
