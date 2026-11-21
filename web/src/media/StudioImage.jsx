import { useStudioImage } from '../data/useStudioImage.js'
import { publicImageAspectRatio } from './PublicImage.jsx'
import { useNearViewport } from './useNearViewport.js'

export function StudioImage({ media, alt, className = '', thumbnail = false }) {
  const [frame, near] = useNearViewport()
  const path = thumbnail ? media?.manage_thumbnail_path : media?.manage_display_path
  const image = useStudioImage(near ? path : null)
  return (
    <span ref={frame} className={`public-image studio-image ${className}`} style={{ aspectRatio: publicImageAspectRatio(media) }}>
      {image?.failed && <span className="studio-image-error">图片暂时打不开</span>}
      {image?.url && <img src={image.url} alt={alt ?? media?.alt_text ?? ''} decoding="async" />}
    </span>
  )
}
