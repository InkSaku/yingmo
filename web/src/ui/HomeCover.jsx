import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import waterside from '../assets/home/waterside.webp'
import waterside1280 from '../assets/home/waterside-1280.webp'
import sailboat from '../assets/home/sailboat.webp'
import sailboat1280 from '../assets/home/sailboat-1280.webp'
import meadow from '../assets/home/meadow.webp'
import meadow1280 from '../assets/home/meadow-1280.webp'
import { prefersReducedMotion } from '../motion/photoMotion.js'
import { PenArrow } from './PenArrow.jsx'

const COVER_SIZES = '100vw'
const BRAND = {
  id: 'waterside',
  src: waterside,
  srcSet: `${waterside1280} 1280w, ${waterside} 2048w`,
  caption: '水边',
}
const PHOTOS = [
  { id: 'sailboat', src: sailboat, srcSet: `${sailboat1280} 1280w, ${sailboat} 2048w`, caption: '水面上的帆' },
  { id: 'meadow', src: meadow, srcSet: `${meadow1280} 1280w, ${meadow} 2048w`, caption: '云隙下的草地' },
]
const INITIAL_STAGE = { active: null, overlay: null, pending: null, slots: [null, null], failed: false }

// 普通图片请求可与切图共用浏览器缓存，失败后也能重试（WebKit 会保留失败的 preload）。
function warmCover(photo) {
  const image = new Image()
  image.sizes = COVER_SIZES
  if (photo.srcSet) image.srcset = photo.srcSet
  image.src = photo.src
}

function CoverPhoto({ photo, slot, active, overlay, pending, onSettled, onCovered }) {
  const element = useRef(null)

  useEffect(() => {
    if (!pending) return
    let current = true
    element.current.decode().then(
      () => { if (current) onSettled(slot, photo.id, true) },
      () => { if (current) onSettled(slot, photo.id, false) },
    )
    return () => { current = false }
  }, [onSettled, pending, photo.id, slot])

  const underneath = overlay !== null && overlay !== slot
  return (
    <div
      className={active || underneath ? 'home-cover-photo is-visible' : 'home-cover-photo'}
      data-photo={photo.id}
      data-layer={overlay === null ? undefined : underneath ? 'base' : 'overlay'}
      onTransitionEnd={(event) => {
        if (overlay === slot && event.propertyName === 'opacity') onCovered(slot)
      }}
    >
      <img ref={element} src={photo.src} srcSet={photo.srcSet} sizes={COVER_SIZES} alt="" decoding="async" draggable="false"
        onError={() => onSettled(slot, photo.id, false)} />
    </div>
  )
}

function initialCover(id) {
  const photo = PHOTOS.find((item) => item.id === id)
  if (!photo) return INITIAL_STAGE
  // 后退直接排上次的图，避免先闪首图再播放切换动画。
  return { ...INITIAL_STAGE, slots: [photo, null], active: 0 }
}

export function HomeCover({ initialPhotoId, onPhotoChange, onReadInner }) {
  const [stage, setStage] = useState(() => initialCover(initialPhotoId))
  const [brandFailed, setBrandFailed] = useState(false)
  const activePhoto = stage.slots[stage.active]
  const caption = activePhoto ? activePhoto.caption : brandFailed ? '' : BRAND.caption

  useLayoutEffect(() => {
    if (stage.pending === null) onPhotoChange(activePhoto?.id)
  }, [onPhotoChange, activePhoto, stage.pending])

  function select(photo) {
    setStage((current) => {
      if (!photo) return { ...current, active: null, overlay: null, pending: null, failed: false }
      if (current.slots[current.active]?.id === photo.id) {
        return { ...current, pending: null, failed: false }
      }
      const existing = current.slots.findIndex((item) => item?.id === photo.id)
      // 交接途中反向，保持上下层顺序，只反转上层的过渡。
      if (current.overlay !== null && existing >= 0) {
        return { ...current, active: existing, pending: null, failed: false }
      }
      const slot = existing >= 0 ? existing : current.active === 0 ? 1 : 0
      return { ...current, slots: current.slots.with(slot, photo), pending: slot, failed: false }
    })
  }

  const settlePhoto = useCallback((slot, photoId, ready) => {
    const reduce = prefersReducedMotion()
    setStage((current) => {
      if (current.slots[slot]?.id !== photoId) return current
      if (!ready && current.active === slot) return { ...INITIAL_STAGE, failed: true }
      if (current.pending !== slot) return current
      if (ready) {
        const overlay = current.active === null || reduce ? null : slot
        return { ...current, active: slot, overlay, pending: null }
      }
      return { ...current, slots: current.slots.with(slot, null), pending: null, failed: true }
    })
  }, [])

  function finishCover(slot) {
    setStage((current) => {
      if (current.overlay !== slot) return current
      // 上层完全到位才释放旧图，避免 02、03 交接时透出首图。
      return { ...current, overlay: null, slots: current.slots.map((photo, i) => i === current.active ? photo : null) }
    })
  }

  return (
    <>
      <div className="home-cover-media" aria-hidden="true">
        <div className="home-cover-brand" data-photo={BRAND.id}>
          {!brandFailed && (
            <img
              className="home-cover-brand-image"
              src={BRAND.src}
              srcSet={BRAND.srcSet}
              sizes={COVER_SIZES}
              width={2048}
              height={1536}
              alt=""
              fetchPriority="high"
              draggable="false"
              onError={() => setBrandFailed(true)}
            />
          )}
        </div>
        {stage.slots.map((photo, slot) => photo && (
          <CoverPhoto
            key={photo.id}
            photo={photo}
            slot={slot}
            active={stage.active === slot}
            overlay={stage.overlay}
            pending={stage.pending === slot}
            onSettled={settlePhoto}
            onCovered={finishCover}
          />
        ))}
      </div>

      {/* 封面不放按钮，只在右侧留一支笔迹箭头，点它到「最近写的」（D-145）。 */}
      <div className="home-cover-inner">
        <h1 className="home-cover-title">映墨</h1>

        <div className="home-cover-meta">
          <div className="home-plate-controls" role="group" aria-label="封面照片" aria-busy={stage.pending !== null}>
            <button type="button" className="home-plate-tick" aria-label={brandFailed ? '首张封面' : BRAND.caption} aria-pressed={!activePhoto} onClick={() => select(null)}>
              01
            </button>
            {PHOTOS.map((photo, index) => (
              <button
                key={photo.id}
                type="button"
                className="home-plate-tick"
                aria-label={photo.caption}
                aria-pressed={activePhoto === photo}
                data-pending={stage.slots[stage.pending] === photo || undefined}
                onFocus={() => warmCover(photo)}
                onPointerEnter={(event) => { if (event.pointerType === 'mouse') warmCover(photo) }}
                onClick={() => select(photo)}
              >
                {String(index + 2).padStart(2, '0')}
              </button>
            ))}
          </div>
          <p className="home-cover-caption" role="status">{stage.failed ? '这张照片暂时打不开' : caption}</p>
        </div>

        <button type="button" className="home-cover-down" aria-label="往下，最近写的" onClick={onReadInner}>
          <PenArrow className="home-cover-pen" />
        </button>
      </div>
    </>
  )
}
