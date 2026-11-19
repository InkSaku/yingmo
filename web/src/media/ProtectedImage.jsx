import { useLayoutEffect, useState } from 'react'
import { useNearViewport } from './useNearViewport.js'
import { useProtectedMedia } from './useProtectedMedia.js'
import { peekProtectedMediaUrl } from './protectedMedia.js'

// 上传时生成的缩略图长边 640px（后端 encode_image_derivatives）；最多放大 1.5 倍，再大就换展示图。
const THUMBNAIL_EDGE = 640
const MAX_THUMBNAIL_UPSCALE = 1.5

function thumbnailIsEnough(element, media) {
  if (!element || !media?.width || !media?.height) return true
  const box = element.getBoundingClientRect()
  if (!box.width || !box.height) return true
  const ratio = Math.min(1, THUMBNAIL_EDGE / Math.max(media.width, media.height))
  const scale = Math.max(box.width / (media.width * ratio), box.height / (media.height * ratio))
  return scale * (window.devicePixelRatio || 1) <= MAX_THUMBNAIL_UPSCALE
}

/*
 * 受保护图片：接近视口（600px）才排队读取，读到前显示纸色占位，读不到就留占位。
 * 尺寸由外层容器决定（外层先按图片比例占好位置，图片出现时页面不跳）。
 * 移植自旧前端 components/ProtectedImage.jsx 的选图逻辑：同时有缩略图和展示图时，按占位框大小选一张。
 */
export function ProtectedImage({ media, alt, className = '', eager = false }) {
  const thumbnailPath = media?.thumbnail_path || null
  const displayPath = media?.read_path || null
  const adapt = Boolean(thumbnailPath && displayPath)
  const basePath = thumbnailPath || displayPath
  const [choice, setChoice] = useState(() => (adapt && peekProtectedMediaUrl(displayPath) ? displayPath : null))
  const sourcePath = adapt ? choice : basePath
  const [frameRef, near] = useNearViewport(eager || !basePath || Boolean(peekProtectedMediaUrl(sourcePath || basePath)))
  const state = useProtectedMedia(sourcePath, { defer: !near })

  useLayoutEffect(() => {
    if (!adapt || choice || !near) return
    setChoice(thumbnailIsEnough(frameRef.current, media) ? thumbnailPath : displayPath)
  }, [adapt, choice, near, media, thumbnailPath, displayPath, frameRef])

  const ready = Boolean(state.src) && !state.loading && !state.error
  return (
    <span ref={frameRef} className={`protected-image ${ready ? 'is-ready' : ''} ${className}`}>
      {ready
        ? <img src={state.src} alt={alt ?? media?.alt_text ?? ''} decoding="async" />
        : <span className="ps-sr-only" role="status">{state.error ? '图片暂时读不到' : '正在读取图片'}</span>}
    </span>
  )
}
