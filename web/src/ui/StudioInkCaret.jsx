import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react'
import { measureTextareaRange } from '../content/markdownEditing.js'

const FINE_POINTER_QUERY = '(hover: hover) and (pointer: fine)'
const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)'

function subscribeMedia(query, callback) {
  if (typeof window === 'undefined' || !window.matchMedia) return () => {}
  const list = window.matchMedia(query)
  list.addEventListener('change', callback)
  return () => list.removeEventListener('change', callback)
}

function getFinePointer() {
  if (typeof window === 'undefined' || !window.matchMedia) return false
  return window.matchMedia(FINE_POINTER_QUERY).matches
}

function getReducedMotion() {
  if (typeof window === 'undefined' || !window.matchMedia) return false
  return window.matchMedia(REDUCED_MOTION_QUERY).matches
}

export function StudioInkCaret({ textareaRef, value, disabled = false }) {
  const caretRef = useRef(null)
  const composingRef = useRef(false)
  const idleTimerRef = useRef(0)
  const rafRef = useRef(0)

  const finePointer = useSyncExternalStore(
    useCallback((cb) => subscribeMedia(FINE_POINTER_QUERY, cb), []),
    getFinePointer,
    () => false,
  )
  const reducedMotion = useSyncExternalStore(
    useCallback((cb) => subscribeMedia(REDUCED_MOTION_QUERY, cb), []),
    getReducedMotion,
    () => false,
  )

  const shouldUse = !disabled && finePointer && !reducedMotion

  const hideCaret = useCallback(() => {
    window.clearTimeout(idleTimerRef.current)
    const ta = textareaRef?.current
    if (ta) delete ta.dataset.inkCaret
    const el = caretRef.current
    if (el) {
      el.dataset.visible = 'false'
      el.dataset.idle = 'false'
    }
  }, [textareaRef])

  const syncCaret = useCallback(
    (immediate = false) => {
      const ta = textareaRef?.current
      const el = caretRef.current
      if (!ta || !el) return

      if (
        !shouldUse ||
        composingRef.current ||
        document.activeElement !== ta ||
        ta.selectionStart !== ta.selectionEnd
      ) {
        hideCaret()
        return
      }

      const coords = measureTextareaRange(ta, ta.selectionStart, ta.selectionStart)
      if (!coords) {
        hideCaret()
        return
      }

      const height = Math.round(Math.max(16, Math.min(28, coords.height * 0.84)))
      const top = Math.round(coords.localTop + (coords.height - height) / 2)
      const left = Math.round(coords.localLeft)

      if (top < -height || top > ta.clientHeight + 8) {
        hideCaret()
        return
      }

      ta.dataset.inkCaret = 'active'
      if (immediate) {
        el.dataset.snap = 'true'
      }
      el.style.transform = `translate3d(${left}px, ${top}px, 0)`
      el.style.height = `${height}px`
      el.dataset.visible = 'true'
      el.dataset.idle = 'false'

      if (immediate) {
        window.requestAnimationFrame(() => {
          window.requestAnimationFrame(() => {
            if (caretRef.current) delete caretRef.current.dataset.snap
          })
        })
      }

      window.clearTimeout(idleTimerRef.current)
      idleTimerRef.current = window.setTimeout(() => {
        if (caretRef.current && caretRef.current.dataset.visible === 'true') {
          caretRef.current.dataset.idle = 'true'
        }
      }, 480)
    },
    [textareaRef, shouldUse, hideCaret],
  )

  const scheduleSync = useCallback(
    (immediate = false) => {
      window.cancelAnimationFrame(rafRef.current)
      rafRef.current = window.requestAnimationFrame(() => syncCaret(immediate))
    },
    [syncCaret],
  )

  useEffect(() => {
    const ta = textareaRef?.current
    if (!ta) return undefined

    const onFocus = () => scheduleSync(true)
    const onBlur = () => hideCaret()
    const onScroll = () => scheduleSync(true)
    const onInput = () => scheduleSync(false)
    const onClick = () => scheduleSync(false)
    const onKeyUp = (event) => {
      if (event.isComposing) return
      scheduleSync(false)
    }
    const onCompositionStart = () => {
      composingRef.current = true
      hideCaret()
    }
    const onCompositionUpdate = () => {
      composingRef.current = true
    }
    const onCompositionEnd = () => {
      composingRef.current = false
      scheduleSync(true)
    }
    const onSelectionChange = () => {
      if (document.activeElement === ta) {
        scheduleSync(false)
      }
    }

    ta.addEventListener('focus', onFocus)
    ta.addEventListener('blur', onBlur)
    ta.addEventListener('scroll', onScroll, { passive: true })
    ta.addEventListener('input', onInput)
    ta.addEventListener('click', onClick)
    ta.addEventListener('keyup', onKeyUp)
    ta.addEventListener('compositionstart', onCompositionStart)
    ta.addEventListener('compositionupdate', onCompositionUpdate)
    ta.addEventListener('compositionend', onCompositionEnd)
    document.addEventListener('selectionchange', onSelectionChange)

    let ro = null
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => {
        if (document.activeElement === ta) scheduleSync(true)
      })
      ro.observe(ta)
    }

    return () => {
      window.cancelAnimationFrame(rafRef.current)
      window.clearTimeout(idleTimerRef.current)
      ro?.disconnect()
      ta.removeEventListener('focus', onFocus)
      ta.removeEventListener('blur', onBlur)
      ta.removeEventListener('scroll', onScroll)
      ta.removeEventListener('input', onInput)
      ta.removeEventListener('click', onClick)
      ta.removeEventListener('keyup', onKeyUp)
      ta.removeEventListener('compositionstart', onCompositionStart)
      ta.removeEventListener('compositionupdate', onCompositionUpdate)
      ta.removeEventListener('compositionend', onCompositionEnd)
      document.removeEventListener('selectionchange', onSelectionChange)
      delete ta.dataset.inkCaret
    }
  }, [textareaRef, scheduleSync, hideCaret])

  useEffect(() => {
    const ta = textareaRef?.current
    if (!ta) return
    if (!shouldUse) {
      hideCaret()
      return
    }
    if (document.activeElement === ta) {
      scheduleSync(false)
    }
  }, [value, shouldUse, textareaRef, scheduleSync, hideCaret])

  if (!shouldUse) return null
  return <span ref={caretRef} className="canvas-ink-caret" data-visible="false" aria-hidden="true" />
}
