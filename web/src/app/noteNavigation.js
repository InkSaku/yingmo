// BrowserRouter 在 window 上处理同页后退。先于它注册，避免编辑器在询问前就被卸载。
let pending = null

export function guardNoteHistory(event) {
  if (!pending) return
  const delta = pending.index - event.state?.idx
  if (!delta || window.confirm(pending.message)) return
  event.stopImmediatePropagation()
  window.history.go(delta)
}

export function warnBeforeLeavingNote(message) {
  pending = { index: window.history.state?.idx, message }
  const warn = event => event.preventDefault()
  window.addEventListener('beforeunload', warn)
  return () => {
    pending = null
    window.removeEventListener('beforeunload', warn)
  }
}
