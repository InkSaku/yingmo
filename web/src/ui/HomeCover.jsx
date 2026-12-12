import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import brandCover from '../assets/home/window-sea.webp'
import { useImage } from '../data/useImage.js'
import { peekImageUrl, preloadImage } from '../media/imageCache.js'
import { publicImagePath } from '../media/PublicImage.jsx'
import { prefersReducedMotion } from '../motion/photoMotion.js'
import { PenArrow } from './PenArrow.jsx'

const INITIAL_STAGE = { active: null, overlay: null, pending: null, slots: [null, null], failed: false }

function CoverPhoto({ photo, slot, active, overlay, pending, onSettled, onCovered }) {
  const image = useImage(publicImagePath(photo))
  const element = useRef(null)
  const url = image?.url
  const failed = image?.failed

  useEffect(() => {
    if (!pending) return
    if (failed) {
      onSettled(slot, photo.id, false)
      return
    }
    if (!url || !element.current) return

    let current = true
    element.current.decode().then(
      () => { if (current) onSettled(slot, photo.id, true) },
      () => { if (current) onSettled(slot, photo.id, false) },
    )
    return () => { current = false }
  }, [failed, onSettled, pending, photo.id, slot, url])

  if (!url) return null
  const underneath = overlay !== null && overlay !== slot
  return (
    <div
      className={active || underneath ? 'home-cover-photo is-visible' : 'home-cover-photo'}
      data-layer={overlay === null ? undefined : underneath ? 'base' : 'overlay'}
      onTransitionEnd={(event) => {
        if (overlay === slot && event.propertyName === 'opacity') onCovered(slot)
      }}
    >
      <img ref={element} src={url} alt="" decoding="async" draggable="false" />
    </div>
  )
}

function initialCover(photos, id) {
  const photo = photos.find((item) => item.id === id)
  if (!photo) return INITIAL_STAGE
  // 上次解码过且仍在缓存中的照片直接入版。缓存已释放时走正常加载与失败兜底。
  const cached = peekImageUrl(publicImagePath(photo))
  return { ...INITIAL_STAGE, slots: [photo, null], active: cached ? 0 : null, pending: cached ? null : 0 }
}

export function HomeCover({ photos, loading, initialPhotoId, onPhotoChange, onReadInner }) {
  const [stage, setStage] = useState(() => initialCover(photos, initialPhotoId))
  const awaitingPhotos = useRef(loading && initialPhotoId != null)
  const [brandFailed, setBrandFailed] = useState(false)
  // 照片是后到的（不是从缓存直接排出），编号就淡入（D-119）。
  const [photosAtStart] = useState(() => photos.length > 0)
  const activePhoto = stage.slots[stage.active]
  const caption = activePhoto ? activePhoto.caption : brandFailed ? '' : '窗外的海'

  useLayoutEffect(() => {
    if (loading) return
    if (awaitingPhotos.current) {
      awaitingPhotos.current = false
      setStage(initialCover(photos, initialPhotoId))
      return
    }
    // 后台校验后，选中的照片可能已不在封面候选中。
    if (activePhoto && !photos.some((photo) => photo.id === activePhoto.id)) {
      setStage(INITIAL_STAGE)
      return
    }
    if (stage.pending === null) onPhotoChange(activePhoto?.id)
  }, [loading, photos, initialPhotoId, onPhotoChange, activePhoto, stage.pending])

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
      if (current.pending !== slot || current.slots[slot]?.id !== photoId) return current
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
      // 上层完全到位才释放旧图，避免两张相册照片之间透出海窗。
      return { ...current, overlay: null, slots: current.slots.map((photo, i) => i === current.active ? photo : null) }
    })
  }

  return (
    <>
      <div className="home-cover-media" aria-hidden="true">
        {!brandFailed && (
          <img
            className="home-cover-brand-image"
            src={brandCover}
            width={2048}
            height={1365}
            alt=""
            fetchPriority="high"
            draggable="false"
            onError={() => setBrandFailed(true)}
          />
        )}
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

        {(photos.length > 0 || caption) && (
          <div className="home-cover-meta">
            {photos.length > 0 && (
              <div className="home-plate-controls" role="group" aria-label="封面照片" aria-busy={stage.pending !== null}
                data-late={!photosAtStart || undefined}>
                <button type="button" className="home-plate-tick" aria-label={brandFailed ? '首张封面' : '窗外的海'} aria-pressed={!activePhoto} onClick={() => select(null)}>
                  01
                </button>
                {photos.map((photo, index) => (
                  <button
                    key={photo.id}
                    type="button"
                    className="home-plate-tick"
                    aria-label={photo.caption || photo.alt_text || `封面照片 ${index + 2}`}
                    aria-pressed={activePhoto?.id === photo.id}
                    data-pending={stage.slots[stage.pending]?.id === photo.id || undefined}
                    onFocus={() => preloadImage(publicImagePath(photo))}
                    onPointerEnter={() => preloadImage(publicImagePath(photo))}
                    onClick={() => select(photo)}
                  >
                    {String(index + 2).padStart(2, '0')}
                  </button>
                ))}
              </div>
            )}
            <p className="home-cover-caption" role="status">{stage.failed ? '这张照片暂时打不开' : caption}</p>
          </div>
        )}

        <button type="button" className="home-cover-down" aria-label="往下，最近写的" onClick={onReadInner}>
          <PenArrow className="home-cover-pen" />
        </button>
      </div>
    </>
  )
}
