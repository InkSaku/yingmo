import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react'
import { prefersReducedMotion } from '../motion/photoMotion.js'
import { GalleryPhoto } from './PhotoGallery.jsx'
import { preloadImage } from './imageCache.js'
import { pickImagePath, PublicImage, publicImageAspectRatio, publicImagePath } from './PublicImage.jsx'

const NARROW = '(max-width: 580px)'
const DEFAULT_RATIO = 4 / 3

function watchNarrow(notify) {
  const query = window.matchMedia(NARROW)
  query.addEventListener('change', notify)
  return () => query.removeEventListener('change', notify)
}

function useNarrowPhotos() {
  return useSyncExternalStore(watchNarrow, () => window.matchMedia(NARROW).matches, () => false)
}

function NotePhoto({ media, index, eager = true, imageComponent: Image = GalleryPhoto }) {
  return (
    <Image media={media} eager={eager}
      style={{ '--note-photo-ratio': publicImageAspectRatio(media) }}
      alt={media.alt_text || media.caption || `随记照片 ${index + 1}`} />
  )
}

function slideCenter(slide) {
  return slide.offsetLeft + slide.offsetWidth / 2
}

// 手机上把多张照片排成一条横向照片条：手指横滑由浏览器原生滚动和吸附接住，
// 右缘露出下一张的一窄条。滑过一半就换编号和图注；点编号或用方向键，照片条滚到那一张。
function NotePhotoStrip({ media, index, onSelect, imageComponent }) {
  const strip = useRef(null)
  const shown = useRef(index)
  const heading = useRef(null)
  const placed = useRef(false)
  const select = useRef(onSelect)
  useLayoutEffect(() => { select.current = onSelect })

  useLayoutEffect(() => {
    const element = strip.current
    const slide = element?.children[index]
    if (!slide) return
    // 换片后原来那张变成不可聚焦；焦点在照片上时跟到新的中间那张，键盘可以接着翻。
    if (element.contains(document.activeElement) && !slide.contains(document.activeElement)) {
      slide.querySelector('button')?.focus({ preventScroll: true })
    }
    if (placed.current && shown.current === index) return
    const instant = !placed.current || prefersReducedMotion()
    placed.current = true
    shown.current = index
    heading.current = instant ? null : index
    element.scrollTo({ left: slideCenter(slide) - element.clientWidth / 2, behavior: instant ? 'instant' : 'smooth' })
  }, [index])

  useEffect(() => {
    const element = strip.current
    let frame = 0
    function sync() {
      frame = 0
      const center = element.scrollLeft + element.clientWidth / 2
      let nearest = 0
      let best = Infinity
      Array.from(element.children).forEach((slide, step) => {
        const distance = Math.abs(slideCenter(slide) - center)
        if (distance < best) { best = distance; nearest = step }
      })
      // 点编号滚过去的路上不回写中间经过的照片。
      if (heading.current !== null) {
        if (nearest !== heading.current) return
        heading.current = null
      }
      if (nearest === shown.current) return
      shown.current = nearest
      select.current(nearest)
    }
    const schedule = () => { if (!frame) frame = requestAnimationFrame(sync) }
    const takeOver = () => { heading.current = null }
    const options = { passive: true }
    element.addEventListener('scroll', schedule, options)
    element.addEventListener('pointerdown', takeOver, options)
    element.addEventListener('wheel', takeOver, options)
    return () => {
      cancelAnimationFrame(frame)
      element.removeEventListener('scroll', schedule, options)
      element.removeEventListener('pointerdown', takeOver, options)
      element.removeEventListener('wheel', takeOver, options)
    }
  }, [])

  // 旁边露出的照片不可聚焦，点它就把它滑到中间。
  function pickSlide(event) {
    if (event.target !== event.currentTarget) return
    const step = Array.from(event.currentTarget.children).findIndex((slide) => {
      const { left, right } = slide.getBoundingClientRect()
      return event.clientX >= left && event.clientX <= right
    })
    if (step >= 0 && step !== index) onSelect(step)
  }

  return (
    <div className="note-photo-strip" ref={strip} onClick={pickSlide}>
      {media.map((photo, step) => (
        <div key={photo.id} className="note-photo-slide" inert={step !== index}
          style={{ '--note-photo-ratio': publicImageAspectRatio(photo) }}>
          <NotePhoto media={photo} index={step} eager={Math.abs(step - index) <= 1} imageComponent={imageComponent} />
        </div>
      ))}
    </div>
  )
}

export function NotePhotoSequence({ media, index, onSelect, imageComponent: Image }) {
  const narrow = useNarrowPhotos()
  const count = media.length
  const active = media[index]
  const neighbor = (index + 1) % count
  const stage = useRef(null)
  const nextPhoto = count > 1 && !narrow && !Image && publicImagePath(media[neighbor]) ? media[neighbor] : null

  // 下一张先按它换到主位后的尺寸备好。
  useEffect(() => {
    if (!nextPhoto) return
    const ratio = publicImageAspectRatio(nextPhoto) || DEFAULT_RATIO
    const { offsetWidth, offsetHeight } = stage.current
    const width = Math.min(offsetWidth, offsetHeight * ratio)
    preloadImage(pickImagePath(nextPhoto, width, width / ratio))
  }, [nextPhoto])

  if (count === 1) {
    return (
      <figure className="note-photo-single">
        <NotePhoto media={active} index={index} imageComponent={Image} />
        {active.caption && <figcaption className="note-photo-caption">{active.caption}</figcaption>}
      </figure>
    )
  }

  function handleKey(event) {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    event.preventDefault()
    const direction = event.key === 'ArrowLeft' ? -1 : 1
    onSelect((index + direction + count) % count)
  }

  // 照片条的高度按这一组里最高的一张定，换照片时下面的文字不跟着跳。
  const tallest = Math.max(...media.map((photo) => 1 / (publicImageAspectRatio(photo) || DEFAULT_RATIO)))

  return (
    <figure className="note-photo-sequence" aria-label="随记照片" onKeyDown={handleKey}
      data-strip={narrow || undefined} style={narrow ? { '--note-photo-tallest': tallest } : undefined}>
      {narrow ? (
        <NotePhotoStrip media={media} index={index} onSelect={onSelect} imageComponent={Image} />
      ) : (
        <>
          <div className="note-photo-stage" ref={stage}><NotePhoto media={active} index={index} imageComponent={Image} /></div>
          <button type="button" className="note-photo-neighbor" aria-label={`切换到第 ${neighbor + 1} 张照片`}
            style={{ '--note-photo-ratio': publicImageAspectRatio(media[neighbor]) }}
            onClick={() => onSelect(neighbor)}>
            {Image ? <Image media={media[neighbor]} alt="" thumbnail /> : <PublicImage media={media[neighbor]} alt="" thumbnailOnly />}
          </button>
        </>
      )}
      <div className="note-photo-steps" role="group" aria-label="选择照片">
        {media.map((photo, step) => (
          <button key={photo.id} type="button" className="note-photo-step" aria-pressed={index === step}
            aria-label={`第 ${step + 1} 张照片`} onClick={() => onSelect(step)}>
            <span>{String(step + 1).padStart(2, '0')}</span>
          </button>
        ))}
      </div>
      <figcaption className="note-photo-caption" aria-live="polite">
        <span className="ps-sr-only">第 {index + 1} 张，共 {count} 张照片。</span>
        {active.caption}
      </figcaption>
    </figure>
  )
}
