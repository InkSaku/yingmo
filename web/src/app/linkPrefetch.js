import { prefetchNote } from '../data/useNote.js'
import { prefetchPost } from '../data/usePost.js'

// 读者在站内文章或随记链接上停一下、用键盘聚焦或手指按下时，先把内容取好（D-114）。
// 鼠标只是划过不取，停够一小会儿才算想点；手指按下就取，接着滑动列表就撤回。
const HOVER_MS = 90

function prefetchTarget(anchor) {
  if (!anchor || anchor.target === '_blank' || anchor.hasAttribute('download')) return null
  let url
  try {
    url = new URL(anchor.href, window.location.href)
  } catch {
    return null
  }
  if (url.origin !== window.location.origin) return null
  const post = url.pathname.match(/^\/posts\/([^/]+)\/?$/)
  if (post) {
    let slug
    try { slug = decodeURIComponent(post[1]) } catch { return null }
    return () => prefetchPost(slug)
  }
  const note = url.pathname.match(/^\/notes\/(\d+)\/?$/)
  return note ? () => prefetchNote(note[1]) : null
}

const linkOf = (event) => (event.target instanceof Element ? event.target.closest('a[href]') : null)

export function watchReaderLinks() {
  let timer = 0
  let waiting = null
  let touchPrefetch = null

  const cancel = () => {
    window.clearTimeout(timer)
    waiting = null
  }
  const later = (anchor) => {
    if (anchor === waiting) return
    cancel()
    const run = prefetchTarget(anchor)
    if (!run) return
    waiting = anchor
    timer = window.setTimeout(() => {
      waiting = null
      run()
    }, HOVER_MS)
  }

  const onPointerOver = (event) => {
    if (event.pointerType === 'mouse') later(linkOf(event))
  }
  const onPointerOut = (event) => {
    if (waiting && !waiting.contains(event.relatedTarget)) cancel()
  }
  const onPointerDown = (event) => {
    if (event.pointerType !== 'mouse') touchPrefetch = prefetchTarget(linkOf(event))?.() ?? null
  }
  // 浏览器接手滚动时会发 pointercancel：这一下是在滑动，不是点链接。
  const onPointerCancel = () => {
    touchPrefetch?.()
    touchPrefetch = null
  }
  const onPointerUp = () => {
    touchPrefetch = null
  }
  const onFocusIn = (event) => later(linkOf(event))
  const onFocusOut = (event) => {
    if (waiting && event.target === waiting) cancel()
  }

  document.addEventListener('pointerover', onPointerOver, { passive: true })
  document.addEventListener('pointerout', onPointerOut, { passive: true })
  document.addEventListener('pointerdown', onPointerDown, { passive: true })
  document.addEventListener('pointercancel', onPointerCancel, { passive: true })
  document.addEventListener('pointerup', onPointerUp, { passive: true })
  document.addEventListener('focusin', onFocusIn)
  document.addEventListener('focusout', onFocusOut)
  return () => {
    cancel()
    document.removeEventListener('pointerover', onPointerOver)
    document.removeEventListener('pointerout', onPointerOut)
    document.removeEventListener('pointerdown', onPointerDown)
    document.removeEventListener('pointercancel', onPointerCancel)
    document.removeEventListener('pointerup', onPointerUp)
    document.removeEventListener('focusin', onFocusIn)
    document.removeEventListener('focusout', onFocusOut)
  }
}
