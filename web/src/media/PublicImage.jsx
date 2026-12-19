import { useLayoutEffect, useState } from 'react'
import { useImage } from '../data/useImage.js'
import { peekImageUrl } from './imageCache.js'
import { useNearViewport } from './useNearViewport.js'

// 上传时生成三档图（后端 encode_image_derivatives）：长边 640、1280、2560。
// 前两档在高清屏上按设备像素最多放大 1.25 倍，再大就换更大的一档；展示图兜底（D-185）。
const SMALLER_SIZES = [
  { field: 'thumbnail_path', edge: 640 },
  { field: 'medium_path', edge: 1280 },
]
const MAX_UPSCALE = 1.25

export function publicImagePath(media) {
  return media?.display_path || media?.read_path || media?.thumbnail_path
}

export function publicImageAspectRatio(media) {
  const { width, height } = media || {}
  if (Number.isFinite(width) && width > 0 && Number.isFinite(height) && height > 0) return width / height
}

// 已经在缓存里的中间图或展示图，先挑大的。
function cachedLargePath(media) {
  return [publicImagePath(media), media?.medium_path].find((path) => peekImageUrl(path)) ?? null
}

// 按图片框的 CSS 尺寸挑够用的最小一档；够用的里面已经缓存了哪张就用哪张，不再下载。
export function pickImagePath(media, width, height) {
  const ratio = publicImageAspectRatio(media)
  const natural = ratio ? Math.max(media.width, media.height) : Infinity
  const scale = ratio ? Math.max(width / media.width, height / media.height) * natural : Math.max(width, height)
  const density = window.devicePixelRatio || 1
  // 普通屏不放大：每个 CSS 像素至少有一个图片像素，封面不会发虚。
  const upscale = Math.min(MAX_UPSCALE, density)
  const enough = SMALLER_SIZES
    .filter(({ field, edge }) => media[field] && scale * density <= Math.min(edge, natural) * upscale)
    .map(({ field }) => media[field])
  enough.push(publicImagePath(media))
  return [...enough].reverse().find((path) => peekImageUrl(path)) ?? enough[0]
}

// 图框量好之前、或大图还在路上时垫在下面的图：有清楚的中间图就用它，否则用柔化的缩略图（D-117）。
function pickBackdrop(media, progressive) {
  const cached = cachedLargePath(media)
  if (cached) return cached === publicImagePath(media) ? null : cached
  return progressive && peekImageUrl(media?.thumbnail_path) ? media.thumbnail_path : null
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

// fresh：刚从网上取回来的照片由模糊显影到清晰，显完撤掉标记，之后显示隐藏都不再重演（D-201）。
function ImageContent({ src, alt, cached, onFail }) {
  const [loadedSrc, setLoadedSrc] = useState(null)
  const [developed, setDeveloped] = useState(cached)

  return (
    <img
      className="public-image__img"
      src={src}
      alt={alt}
      decoding="async"
      data-ready={cached || loadedSrc === src ? 'true' : undefined}
      data-fresh={!developed && loadedSrc === src ? '' : undefined}
      onAnimationEnd={() => setDeveloped(true)}
      onLoad={() => setLoadedSrc(src)}
      onError={onFail}
    />
  )
}

// eager 只决定要不要等图框接近视口，图的大小照样按图框挑。
// cachedOnly 给内容还在路上的卷首用：缓存里有大图就排大图，没有就排缩略图，不另外下载大图。
export function PublicImage({
  media, alt, className = '', eager = false, thumbnailOnly = false, cachedOnly = false, progressive = false, style,
}) {
  const fullPath = publicImagePath(media) || null
  const thumbnailPath = media?.thumbnail_path || fullPath
  const adapt = !thumbnailOnly && !cachedOnly && thumbnailPath !== fullPath
  const [choice, setChoice] = useState(null)
  const [failedUrl, setFailedUrl] = useState(null)

  const chosen = adapt && choice?.fullPath === fullPath ? choice.path : null
  const cachedPath = thumbnailOnly ? null : cachedLargePath(media)
  const pickedPath = chosen ?? cachedPath ?? (adapt ? null : thumbnailPath)

  const [frame, near] = useNearViewport(eager || Boolean(peekImageUrl(pickedPath)))

  // 旋转屏幕或改变栏宽时只升级。保留原图，直到新档位完成解码。
  useLayoutEffect(() => {
    if (!adapt || !near || (chosen && chosen === fullPath)) return
    const element = frame.current
    const pick = () => {
      const { offsetWidth: width, offsetHeight: height } = element
      if (!width || !height) return
      const path = pickImagePath(media, width, height)
      const sizes = [thumbnailPath, media.medium_path, fullPath]
      if (chosen && sizes.indexOf(path) <= sizes.indexOf(chosen)) return
      setChoice({ fullPath, path, previous: peekImageUrl(chosen) ? chosen : null })
    }
    pick()
    const observer = new ResizeObserver(pick)
    observer.observe(element)
    return () => observer.disconnect()
  }, [adapt, chosen, near, fullPath, thumbnailPath, media, frame])

  const image = useImage(near ? pickedPath : null)
  const [initialBackdrop] = useState(() => (adapt ? pickBackdrop(media, progressive) : null))
  const previous = chosen ? choice.previous : null
  const backdropPath = previous || initialBackdrop
  // 切换照片时，上一张的底图不能透到下一张。
  const backdrop = useImage(backdropPath && [fullPath, media?.medium_path, thumbnailPath].includes(backdropPath) ? backdropPath : null)
  const label = alt ?? media?.alt_text ?? ''
  const missingPath = !adapt && !pickedPath
  const failed = missingPath || Boolean(image?.failed) || (Boolean(image?.url) && failedUrl === image.url)
  const keepPrevious = Boolean(previous && backdrop?.url && previous !== pickedPath)

  return (
    <span
      ref={frame}
      className={`public-image ${className}`.trim()}
      data-failed={(failed && !keepPrevious) || undefined}
      data-image-pending={near && !image?.url && !failed ? '' : undefined}
      style={{ aspectRatio: publicImageAspectRatio(media), ...style }}
    >
      {backdrop?.url && backdropPath !== pickedPath && (!failed || keepPrevious) && (
        <img className="public-image__backdrop" src={backdrop.url} alt="" aria-hidden="true" decoding="async"
          data-sharp={keepPrevious || backdropPath !== thumbnailPath || undefined}
          onTransitionEnd={keepPrevious ? () => setChoice(current =>
            current === choice ? { ...current, previous: null } : current) : undefined} />
      )}
      {failed
        ? (keepPrevious ? <span className="ps-sr-only" role="img" aria-label={label} /> : <ImageFailure label={label} />)
        : image?.url
          ? <ImageContent key={image.url} src={image.url} alt={label} cached={image.cached} onFail={() => setFailedUrl(image.url)} />
          : label && <span className="ps-sr-only" role="img" aria-label={label} />}
    </span>
  )
}
