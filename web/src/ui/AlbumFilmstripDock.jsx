import { useCallback, useEffect, useRef, useState } from 'react'
import { frameCode } from '../data/albumLayout.js'
import { monthLabel, photoSourceTitle } from '../data/feedFormat.js'
import { useImage } from '../data/useImage.js'
import { publicImagePath } from '../media/PublicImage.jsx'
import { prefersReducedMotion } from '../motion/photoMotion.js'
import { StudioInkMark } from './StudioInkMarks.jsx'

const DOCK_THUMB_WINDOW = 14

function DockFrame({ photo, index, activeIndex, hoveredIndex, onHover, onJump }) {
  const active = index === activeIndex
  const near = Math.abs(index - activeIndex) <= DOCK_THUMB_WINDOW
    || (hoveredIndex !== null && Math.abs(index - hoveredIndex) <= 6)
  const thumbPath = photo.thumbnail_path || publicImagePath(photo)
  const image = useImage(near ? thumbPath : null)
  const title = photoSourceTitle(photo.post)
  const code = frameCode(index)
  const btnRef = useRef(null)

  useEffect(() => {
    if (!active || !btnRef.current) return
    btnRef.current.scrollIntoView({
      inline: 'nearest',
      block: 'nearest',
      behavior: prefersReducedMotion() ? 'instant' : 'smooth',
    })
  }, [active])

  return (
    <button
      ref={btnRef}
      type="button"
      className="album-dock-frame"
      data-frame-index={index}
      aria-current={active ? 'true' : undefined}
      aria-label={`跳转到 ${code} · ${title}`}
      onMouseEnter={() => onHover(index)}
      onFocus={() => onHover(index)}
      onClick={() => onJump(index)}
    >
      {image?.url ? <img src={image.url} alt="" decoding="async" draggable="false" /> : <span className="album-dock-dot" />}
    </button>
  )
}

export function AlbumFilmstripDock({ items, view, mainRef, footerRef, pureMode, onTogglePure }) {
  const [activeIndex, setActiveIndex] = useState(0)
  const [hoveredIndex, setHoveredIndex] = useState(null)
  const [docked, setDocked] = useState(false)
  const [scrubbing, setScrubbing] = useState(false)
  const stripRef = useRef(null)
  const pingTimer = useRef(0)

  const clampedActive = items.length ? Math.min(activeIndex, items.length - 1) : 0
  const previewIndex = hoveredIndex !== null && hoveredIndex < items.length ? hoveredIndex : clampedActive
  const current = items[previewIndex] ?? items[0] ?? null

  const findPhotoNode = useCallback((photo) => {
    const container = mainRef.current
    if (!container || !photo) return null
    const exact = container.querySelector(`[data-photo-id="${photo.id}"]`)
    if (exact) return exact
    if (photo.post?.id != null) {
      return container.querySelector(`[data-roll-post-id="${photo.post.id}"]`)
    }
    return null
  }, [mainRef])

  const jumpToIndex = useCallback((index, { instant = false } = {}) => {
    const photo = items[index]
    if (!photo) return
    setActiveIndex(index)
    const node = findPhotoNode(photo)
    if (!node) return
    const behavior = instant || prefersReducedMotion() ? 'instant' : 'smooth'
    node.scrollIntoView({ block: 'center', inline: 'nearest', behavior })
    if (!instant && !prefersReducedMotion()) {
      node.classList.remove('is-pinged')
      void node.offsetWidth
      node.classList.add('is-pinged')
      window.clearTimeout(pingTimer.current)
      pingTimer.current = window.setTimeout(() => node.classList.remove('is-pinged'), 900)
    }
  }, [items, findPhotoNode])

  // Track which photo is currently near the reading focal band as the page scrolls
  useEffect(() => {
    if (items.length < 4) return undefined
    let frame = 0
    const idToIndex = new Map(items.map((item, idx) => [String(item.id), idx]))
    const postToFirstIndex = new Map()
    items.forEach((item, idx) => {
      if (item.post?.id != null && !postToFirstIndex.has(String(item.post.id))) {
        postToFirstIndex.set(String(item.post.id), idx)
      }
    })

    function measure() {
      frame = 0
      const container = mainRef.current
      if (!container) return
      const nodes = container.querySelectorAll('[data-photo-id]')
      if (!nodes.length) return
      const focalY = window.innerHeight * 0.36
      let bestIdx = 0
      let bestDist = Infinity
      for (const node of nodes) {
        const rect = node.getBoundingClientRect()
        if (rect.width === 0 && rect.height === 0) continue
        const center = rect.top + rect.height * 0.4
        const dist = Math.abs(center - focalY)
        if (dist < bestDist) {
          bestDist = dist
          const photoIdx = idToIndex.get(node.dataset.photoId)
          if (photoIdx !== undefined) bestIdx = photoIdx
          else if (node.dataset.rollPostId && postToFirstIndex.has(node.dataset.rollPostId)) {
            bestIdx = postToFirstIndex.get(node.dataset.rollPostId)
          }
        }
      }
      setActiveIndex(bestIdx)
    }

    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure)
    }
    measure()
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
    }
  }, [items, view, mainRef])

  // Gently dock out of the way when footer or pagination enters view
  useEffect(() => {
    const footer = footerRef.current
    if (!footer || typeof IntersectionObserver === 'undefined') return undefined
    const io = new IntersectionObserver(
      (entries) => setDocked(Boolean(entries[0]?.isIntersecting)),
      { threshold: 0.05 },
    )
    io.observe(footer)
    return () => io.disconnect()
  }, [footerRef])

  useEffect(() => () => window.clearTimeout(pingTimer.current), [])

  function indexFromPointer(clientX) {
    const strip = stripRef.current
    if (!strip || !items.length) return null
    const rect = strip.getBoundingClientRect()
    if (rect.width <= 0) return null
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width))
    return Math.min(items.length - 1, Math.floor(ratio * items.length))
  }

  function handleStripPointerDown(event) {
    if (event.button !== 0 || event.pointerType === 'touch') return
    if (event.target.closest('button')) return
    setScrubbing(true)
    event.currentTarget.setPointerCapture(event.pointerId)
    const idx = indexFromPointer(event.clientX)
    if (idx !== null) {
      setHoveredIndex(idx)
      jumpToIndex(idx, { instant: true })
    }
  }

  function handleStripPointerMove(event) {
    if (!scrubbing) return
    const idx = indexFromPointer(event.clientX)
    if (idx !== null) {
      setHoveredIndex(idx)
      jumpToIndex(idx, { instant: true })
    }
  }

  function handleStripPointerUp(event) {
    if (!scrubbing) return
    setScrubbing(false)
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
  }

  if (items.length < 4 || !current) return null

  const previewTitle = photoSourceTitle(current.post)
  const previewCode = frameCode(previewIndex)
  const activeMonth = monthLabel(current.created_at)

  return (
    <aside
      className={`album-dock ${docked ? 'is-docked' : ''} ${scrubbing ? 'is-scrubbing' : ''}`}
      aria-label="暗房胶卷快捷导览"
      onMouseLeave={() => { if (!scrubbing) setHoveredIndex(null) }}
    >
      {hoveredIndex !== null && (
        <div className="album-dock-tip" role="status" aria-live="polite">
          <span className="album-dock-tip-code">{previewCode}</span>
          <span className="album-dock-tip-title">{previewTitle}</span>
        </div>
      )}

      <div className="album-dock-tray">
        <div className="album-dock-readout">
          <span className="album-dock-month">{activeMonth}</span>
          <span className="album-dock-code">{previewCode}</span>
        </div>

        <div className="album-dock-sep" aria-hidden="true" />

        <div
          ref={stripRef}
          className="album-dock-strip"
          role="navigation"
          aria-label="缩略胶卷快速定位"
          onPointerDown={handleStripPointerDown}
          onPointerMove={handleStripPointerMove}
          onPointerUp={handleStripPointerUp}
          onPointerCancel={handleStripPointerUp}
        >
          {items.map((photo, index) => (
            <DockFrame
              key={photo.id}
              photo={photo}
              index={index}
              activeIndex={clampedActive}
              hoveredIndex={hoveredIndex}
              onHover={setHoveredIndex}
              onJump={jumpToIndex}
            />
          ))}
        </div>

        <div className="album-dock-sep" aria-hidden="true" />

        <button
          type="button"
          className="album-dock-stamp"
          aria-pressed={pureMode}
          aria-label={pureMode ? '退出沉浸取景' : '开启沉浸取景'}
          title={pureMode ? '退出沉浸取景' : '沉浸取景'}
          onClick={onTogglePure}
        >
          <StudioInkMark name="viewfinder" size={18} />
        </button>
      </div>
    </aside>
  )
}
