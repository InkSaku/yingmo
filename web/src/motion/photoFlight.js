import { prefersReducedMotion, photoEase } from './photoMotion.js'

// The same photograph can fill frames of different proportions without stretching.
export function photoFrameKeyframe(photo, frame) {
  const scale = Math.max(frame.width / photo.width, frame.height / photo.height)
  const cropX = Math.max(0, (photo.width - frame.width / scale) / 2)
  const cropY = Math.max(0, (photo.height - frame.height / scale) / 2)
  const x = frame.left + frame.width / 2 - photo.left - photo.width / 2
  const y = frame.top + frame.height / 2 - photo.top - photo.height / 2
  return { transform: `translate3d(${x}px, ${y}px, 0) scale(${scale})`, clipPath: `inset(${cropY}px ${cropX}px)` }
}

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

  const near = photoFrameKeyframe(large, small)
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
