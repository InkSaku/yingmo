import { prefersReducedMotion, photoEase } from './photoMotion.js'

export function flyPhoto(dialog, frame, thumbnail, { returning = false, duration }) {
  if (!thumbnail || !frame) return null
  const large = frame.getBoundingClientRect()
  const small = thumbnail.getBoundingClientRect()
  if (!large.width || !large.height || !small.width || !small.height) return null

  const loaded = returning && [...frame.querySelectorAll('img')].reverse().find((image) => image.complete && image.naturalWidth)
  const source = loaded || thumbnail
  const image = document.createElement('img')
  image.className = 'lightbox-flight'
  image.alt = ''
  image.setAttribute('aria-hidden', 'true')
  image.src = source.currentSrc || source.src
  Object.assign(image.style, {
    left: `${large.left}px`, top: `${large.top}px`, width: `${large.width}px`, height: `${large.height}px`,
  })

  // 保持原图比例，缩略图有裁切时只改变可见范围。
  const scale = Math.max(small.width / large.width, small.height / large.height)
  const cropX = Math.max(0, (large.width - small.width / scale) / 2)
  const cropY = Math.max(0, (large.height - small.height / scale) / 2)
  const x = small.left + small.width / 2 - large.left - large.width / 2
  const y = small.top + small.height / 2 - large.top - large.height / 2
  const near = { transform: `translate3d(${x}px, ${y}px, 0) scale(${scale})`, clipPath: `inset(${cropY}px ${cropX}px)` }
  const far = { transform: 'none', clipPath: 'inset(0)' }

  dialog.append(image)
  frame.style.visibility = 'hidden'
  const animation = image.animate(returning ? [far, near] : [near, far], { duration, easing: photoEase(dialog), fill: 'both' })
  const cleanup = () => {
    if (!image.isConnected) return
    image.remove()
    frame.style.removeProperty('visibility')
  }
  void animation.finished.then(cleanup, cleanup)
  return { animation, cancel() { animation.cancel(); cleanup() } }
}

export function canFlyPhoto(element) {
  return typeof element?.animate === 'function' && !prefersReducedMotion()
}
