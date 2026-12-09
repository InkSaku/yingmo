import { useEffect, useState } from 'react'
import { useImage } from '../data/useImage.js'
import { peekImageUrl } from './imageCache.js'
import { useNearViewport } from './useNearViewport.js'

// 上传时生成的缩略图长边 640px（后端 encode_image_derivatives）；最多放大 1.5 倍，再大就换展示图。
const THUMBNAIL_EDGE = 640
const MAX_THUMBNAIL_UPSCALE = 1.5

export function publicImagePath(media) {
  return media?.display_path || media?.read_path || media?.thumbnail_path
}

export function publicImageAspectRatio(media) {
  const { width, height } = media || {}
  if (Number.isFinite(width) && width > 0 && Number.isFinite(height) && height > 0) return width / height
}

function thumbnailIsEnough(widthPx, heightPx, media) {
  if (!widthPx || !heightPx || !media?.width || !media?.height) return true
  const ratio = Math.min(1, THUMBNAIL_EDGE / Math.max(media.width, media.height))
  const scale = Math.max(widthPx / (media.width * ratio), heightPx / (media.height * ratio))
  return scale * (window.devicePixelRatio || 1) <= MAX_THUMBNAIL_UPSCALE
}

function ImageFailure({ label }) {
  const message = '图片暂无法显示'
  return (
    <span className="public-image__error" role="img" aria-label={label ? `${message}：${label}` : message}>
      <span className="public-image__error-mark" aria-hidden="true">◇</span>
      <span className="public-image__error-text" aria-hidden="true">{message}</span>
    </span>
  )
}

function ImageContent({ src, alt, cached, onFail }) {
  const [loadedSrc, setLoadedSrc] = useState(null)

  return (
    <img
      className="public-image__img"
      src={src}
      alt={alt}
      decoding="async"
      data-ready={cached || loadedSrc === src ? 'true' : undefined}
      onLoad={() => setLoadedSrc(src)}
      onError={onFail}
    />
  )
}

export function PublicImage({ media, alt, className = '', eager = false, thumbnailOnly = false, progressive = false, style }) {
  const displayPath = thumbnailOnly ? null : media?.display_path || media?.read_path || null
  const thumbnailPath = media?.thumbnail_path || null
  const adapt = !eager && Boolean(thumbnailPath && displayPath && thumbnailPath !== displayPath)
  const [choice, setChoice] = useState(null)
  const [failedUrl, setFailedUrl] = useState(null)

  const cachedDisplay = adapt ? peekImageUrl(displayPath) : null
  const pickedPath = adapt
    ? (cachedDisplay ? displayPath : (choice?.forDisplay === displayPath ? choice.picked : null))
    : (thumbnailOnly ? (thumbnailPath || publicImagePath(media)) : (displayPath || thumbnailPath))

  const [frame, near] = useNearViewport(eager || Boolean(peekImageUrl(pickedPath)))

  useEffect(() => {
    if (!adapt || pickedPath || !near) return
    const element = frame.current
    if (!element) return
    const pickFromBox = (width, height) => {
      setChoice({
        forDisplay: displayPath,
        picked: thumbnailIsEnough(width, height, media) ? thumbnailPath : displayPath,
      })
    }
    if (typeof ResizeObserver === 'undefined') {
      queueMicrotask(() => {
        const box = element.getBoundingClientRect()
        pickFromBox(box.width, box.height)
      })
      return
    }
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect
      if (!rect || (rect.width === 0 && rect.height === 0)) return
      observer.disconnect()
      pickFromBox(rect.width, rect.height)
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [adapt, pickedPath, near, displayPath, thumbnailPath, media, frame])

  const image = useImage(near ? pickedPath : null)
  // progressive：展示图还没取到、缩略图已经在缓存里时，先把缩略图垫在下面（D-117）。
  const [backdropPath] = useState(() => (progressive && thumbnailPath && thumbnailPath !== pickedPath
    && peekImageUrl(thumbnailPath) && !peekImageUrl(pickedPath) ? thumbnailPath : null))
  const backdrop = useImage(backdropPath)
  const label = alt ?? media?.alt_text ?? ''
  const missingPath = !adapt && !pickedPath
  const failed = missingPath || Boolean(image?.failed) || (Boolean(image?.url) && failedUrl === image.url)

  return (
    <span
      ref={frame}
      className={`public-image ${className}`.trim()}
      data-failed={failed || undefined}
      style={{ aspectRatio: publicImageAspectRatio(media), ...style }}
    >
      {backdrop?.url && !failed && (
        <img className="public-image__backdrop" src={backdrop.url} alt="" aria-hidden="true" decoding="async" />
      )}
      {failed
        ? <ImageFailure label={label} />
        : image?.url
          ? <ImageContent key={image.url} src={image.url} alt={label} cached={image.cached} onFail={() => setFailedUrl(image.url)} />
          : label && <span className="ps-sr-only" role="img" aria-label={label} />}
    </span>
  )
}
