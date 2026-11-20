import { useState } from 'react'
import { useNearViewport } from './useNearViewport.js'

// 长边上限与后端生成的两种 WebP 对齐。
const THUMBNAIL_EDGE = 640
const DISPLAY_EDGE = 2560

export function publicImagePath(media) {
  return media?.display_path || media?.read_path || media?.thumbnail_path
}

export function publicImageAspectRatio(media) {
  const { width, height } = media || {}
  if (Number.isFinite(width) && width > 0 && Number.isFinite(height) && height > 0) return width / height
}

function variantWidth(width, height, edge) {
  return Math.max(1, Math.round(width * Math.min(1, edge / Math.max(width, height))))
}

function ImageContent({ src, srcSet, eager, alt }) {
  const [failed, setFailed] = useState(false)
  if (failed) return alt ? <span className="ps-sr-only" role="img" aria-label={alt} /> : null

  return (
    <img
      src={src}
      srcSet={srcSet}
      sizes={srcSet ? (eager ? '100vw' : 'auto, 100vw') : undefined}
      alt={alt}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      onError={() => setFailed(true)}
    />
  )
}

export function PublicImage({ media, alt, className = '', eager = false, thumbnailOnly = false }) {
  const [frame, near] = useNearViewport(eager)
  const aspectRatio = publicImageAspectRatio(media)
  const display = thumbnailOnly ? null : media?.display_path || media?.read_path
  const thumbnail = media?.thumbnail_path
  const src = display || thumbnail
  const label = alt ?? media?.alt_text ?? ''
  let srcSet
  if (aspectRatio && thumbnail && display && thumbnail !== display) {
    const { width, height } = media
    const small = variantWidth(width, height, THUMBNAIL_EDGE)
    const large = variantWidth(width, height, DISPLAY_EDGE)
    if (small < large) srcSet = `${thumbnail} ${small}w, ${display} ${large}w`
  }

  return (
    <span ref={frame} className={`public-image ${className}`} style={{ aspectRatio }}>
      {(eager || near) && src
        ? <ImageContent key={srcSet || src} src={src} srcSet={srcSet} eager={eager} alt={label} />
        : label && <span className="ps-sr-only" role="img" aria-label={label} />}
    </span>
  )
}
