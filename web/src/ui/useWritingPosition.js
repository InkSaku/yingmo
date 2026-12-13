import { useLayoutEffect, useRef, useState } from 'react'
import { measureTextareaRange } from '../content/markdownEditing.js'
import { resumeWritingPosition, saveWritingPosition } from '../data/writingPosition.js'

const NO_HEADINGS = []

export function useWritingPosition({ ownerId, studio, outline = NO_HEADINGS, bodyRef, setCursorOffset }) {
  const { form, conflict, loading, loadError } = studio
  const post = studio.post ?? studio.initialPosition
  const ready = !loading && !loadError
  const [suggestion, setSuggestion] = useState(null)
  const latest = useRef(null)
  useLayoutEffect(() => {
    latest.current = { post, body: form.body, outline, conflict }
  }, [post, form.body, outline, conflict])

  // 只在首次载入时恢复。新稿分配编号、解决冲突和恢复修订都不能抢走当前光标。
  useLayoutEffect(() => {
    const input = bodyRef.current
    if (!ready || !input) return
    const { post, body, outline, conflict } = latest.current
    if (!post || conflict || window.location.hash || document.activeElement !== document.body) return
    const position = resumeWritingPosition(ownerId, post, body, outline)
    if (!position) return
    if (position.heading) {
      setSuggestion(position.heading)
      return
    }
    const { offset } = position
    input.setSelectionRange(offset, offset)
    input.focus({ preventScroll: true })
    setCursorOffset?.(offset)
    function align() {
      if (document.activeElement !== input || input.selectionStart !== offset || input.value !== body) return
      const caret = measureTextareaRange(input, offset)
      if (caret) window.scrollBy({ top: caret.top - window.innerHeight * 0.32, behavior: 'instant' })
    }
    align()
    // 首次加载中文字体会重新折行。作者一旦开始操作就不再校正。
    const controller = new AbortController()
    const stop = () => controller.abort()
    for (const type of ['pointerdown', 'wheel', 'touchstart', 'keydown', 'input']) {
      window.addEventListener(type, stop, { passive: true, signal: controller.signal })
    }
    document.fonts.ready.then(() => {
      if (!controller.signal.aborted) align()
      stop()
    })
    return stop
  }, [ready, bodyRef, ownerId, setCursorOffset])

  useLayoutEffect(() => {
    const input = bodyRef.current
    if (!ready || !input) return
    let timer
    let pending = false
    function flush() {
      clearTimeout(timer)
      const { post, body, outline, conflict } = latest.current
      if (!pending || !post || conflict || input.value !== body) return
      pending = false
      const offset = post.post_type === 'note' && input.selectionDirection !== 'backward' ? input.selectionEnd : input.selectionStart
      saveWritingPosition(ownerId, post, body, outline, offset)
    }
    function record() {
      if (document.activeElement !== input) return
      setSuggestion(null)
      pending = true
      clearTimeout(timer)
      timer = setTimeout(flush, 350)
    }
    const controller = new AbortController()
    const options = { signal: controller.signal }
    for (const type of ['input', 'select', 'click', 'keyup']) input.addEventListener(type, record, options)
    input.addEventListener('blur', flush, options)
    window.addEventListener('pagehide', flush, options)
    document.addEventListener('visibilitychange', flush, options)
    return () => {
      controller.abort()
      flush()
    }
  }, [ready, ownerId, bodyRef])

  function dismiss() {
    if (post) saveWritingPosition(ownerId, post, form.body, outline, 0)
    setSuggestion(null)
  }
  return { suggestion: conflict ? null : suggestion, dismiss }
}
