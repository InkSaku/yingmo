import { useCallback, useEffect, useLayoutEffect, useRef } from 'react'
import { albumIndex, photoCaption } from '../data/albumLayout.js'
import { dotDateLabel, photoSourceTitle } from '../data/feedFormat.js'
import { PublicImage, publicImageAspectRatio, publicImagePath } from '../media/PublicImage.jsx'
import { attachAlbumWheel } from '../motion/albumWheel.js'
import { AlbumFrameCount, AlbumStepButton } from './AlbumControls.jsx'

export function AlbumArcStage({ items, loop, activeIndex, onActiveChange, onOpen, paused }) {
  const sectionRef = useRef(null)
  const stageRef = useRef(null)
  const focusNext = useRef(false)
  const count = items.length
  const canStep = count > 1

  const select = useCallback((index) => {
    if (index === activeIndex) return
    focusNext.current = stageRef.current.contains(document.activeElement)
    onActiveChange(index)
  }, [activeIndex, onActiveChange])

  const step = useCallback((direction) => {
    select(albumIndex(activeIndex + direction, count, loop))
  }, [activeIndex, count, loop, select])
  const currentStep = useRef(step)

  useLayoutEffect(() => {
    currentStep.current = step
    if (!focusNext.current) return
    focusNext.current = false
    stageRef.current.querySelector('[data-slot="center"]')?.focus({ preventScroll: true })
  }, [activeIndex, step])

  useEffect(() => {
    if (paused || !canStep) return undefined
    const section = sectionRef.current
    const detach = attachAlbumWheel(stageRef.current, (direction) => currentStep.current(direction))
    function keyDown(event) {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
      const focused = document.activeElement
      if (focused !== document.body && !section.contains(focused)) return
      if (document.querySelector('dialog[open], .site-header[data-sheet-open="true"]')) return
      event.preventDefault()
      currentStep.current(event.key === 'ArrowLeft' ? -1 : 1)
    }
    document.addEventListener('keydown', keyDown)
    return () => {
      detach()
      document.removeEventListener('keydown', keyDown)
    }
  }, [canStep, paused])

  const slots = []
  for (let offset = -2; offset <= 2; offset += 1) {
    const candidate = activeIndex + offset
    if (!loop && (candidate < 0 || candidate >= count)) continue
    const index = albumIndex(candidate, count, loop)
    slots.push({ photo: items[index], index, offset })
  }

  const active = items[activeIndex]
  const activeName = photoCaption(active) || photoSourceTitle(active.post)
  return (
    <section className="album-turning" ref={sectionRef} aria-label="逐张翻看">
      <div className="album-wheel" ref={stageRef}>
        {slots.map(({ photo, index, offset }) => {
          const center = offset === 0
          const away = Math.abs(offset) > 1
          const name = photoCaption(photo) || photoSourceTitle(photo.post)
          const highResolution = photo.thumbnail_path && publicImagePath(photo) !== photo.thumbnail_path
          return (
            <button
              key={photo.id}
              type="button"
              className="album-print"
              data-slot={center ? 'center' : away ? 'away' : 'side'}
              data-index={index}
              data-photo-id={photo.id}
              tabIndex={center ? 0 : -1}
              aria-hidden={away || undefined}
              aria-haspopup={center ? 'dialog' : undefined}
              aria-label={(center ? '查看照片，' : '翻到照片，') + name}
              style={{
                '--album-ratio': publicImageAspectRatio(photo) ?? 4 / 3,
                '--album-offset': offset,
                '--album-distance': Math.abs(offset),
              }}
              onClick={() => center ? onOpen(index) : select(index)}
            >
              <PublicImage media={photo} alt="" thumbnailOnly eager />
              {center && highResolution && (
                <PublicImage media={photo} alt="" className="album-print-display" eager />
              )}
            </button>
          )
        })}
      </div>
      <div className="album-wheel-caption">
        {canStep && <AlbumStepButton direction={-1} index={activeIndex} count={count} loop={loop} onStep={step} />}
        <div className="album-caption-text" aria-live="polite" aria-atomic="true">
          <AlbumFrameCount index={activeIndex} count={count} />
          <span className="album-wheel-name" data-long={activeName.length > 42 || undefined}>{activeName}</span>
          {active.created_at && <time className="album-date" dateTime={active.created_at}>{dotDateLabel(active.created_at)}</time>}
        </div>
        {canStep && <AlbumStepButton direction={1} index={activeIndex} count={count} loop={loop} onStep={step} />}
      </div>
    </section>
  )
}
