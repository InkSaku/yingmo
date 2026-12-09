import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import brandCover from '../assets/home/window-sea.webp'
import { useImage } from '../data/useImage.js'
import { preloadImage } from '../media/imageCache.js'
import { publicImagePath } from '../media/PublicImage.jsx'

const INITIAL_STAGE = { active: null, pending: null, slots: [null, null], failed: false }

function CoverPhoto({ photo, slot, visible, pending, onSettled }) {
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
  return (
    <div className={visible ? 'home-cover-photo is-visible' : 'home-cover-photo'}>
      <img ref={element} src={url} alt="" decoding="async" draggable="false" />
    </div>
  )
}

export function HomeCover({ signedIn, photos, onReadInner }) {
  const [stage, setStage] = useState(INITIAL_STAGE)
  const [brandFailed, setBrandFailed] = useState(false)
  // 照片是后到的（不是从缓存直接排出），编号就淡入（D-119）。
  const [photosAtStart] = useState(() => photos.length > 0)
  const activePhoto = stage.slots[stage.active]
  const caption = activePhoto ? activePhoto.caption : brandFailed ? '' : '窗外的海'

  function select(photo) {
    setStage((current) => {
      if (!photo) return { ...current, active: null, pending: null, failed: false }
      if (current.slots[current.active]?.id === photo.id) {
        return { ...current, pending: null, failed: false }
      }
      const existing = current.slots.findIndex((item) => item?.id === photo.id)
      const slot = existing >= 0 ? existing : current.active === 0 ? 1 : 0
      return { ...current, slots: current.slots.with(slot, photo), pending: slot, failed: false }
    })
  }

  const settlePhoto = useCallback((slot, photoId, ready) => {
    setStage((current) => {
      if (current.pending !== slot || current.slots[slot]?.id !== photoId) return current
      if (ready) return { ...current, active: slot, pending: null }
      return { ...current, slots: current.slots.with(slot, null), pending: null, failed: true }
    })
  }, [])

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
            visible={stage.active === slot}
            pending={stage.pending === slot}
            onSettled={settlePhoto}
          />
        ))}
      </div>

      <div className="home-cover-inner">
        <div>
          <h1 className="home-cover-title">映墨</h1>
          <div className="home-cover-actions">
            {signedIn ? (
              <>
                <button type="button" className="home-action" onClick={onReadInner}>读最近一篇 <span aria-hidden="true">↓</span></button>
                <Link className="home-text-link" to="/posts">全部文章 <span aria-hidden="true">→</span></Link>
              </>
            ) : (
              <>
                <Link className="home-action" to="/login">登录阅读 <span aria-hidden="true">→</span></Link>
                <button type="button" className="home-text-link" onClick={onReadInner}>往下看 <span aria-hidden="true">↓</span></button>
              </>
            )}
          </div>
        </div>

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
      </div>
    </>
  )
}
