import { useMemo } from 'react'
import proofEmptyArt from '../assets/illustration/studio-proof-empty.webp'
import { renderMarkdown } from '../content/MarkdownContent.jsx'
import { useStudioPreview } from '../data/useStudioPreview.js'
import { StudioImage } from '../media/StudioImage.jsx'

export function StudioPreview({ form, post, media, cover, online, stats }) {
  const { html, message } = useStudioPreview(form, post, online)
  const title = form.title.trim()
  const { content } = useMemo(() => renderMarkdown({ html, title, media, cover, imageComponent: StudioImage }),
    [html, title, media, cover])
  const plain = form.content_format === 'plain'
  const hasText = Boolean(form.body.trim())
  const isEmpty = !title && !hasText && !cover
  const place = form.show_location ? [form.location.trim(), post?.mood].filter(Boolean).join(' · ') : ''
  const meta = [
    post?.status === 'published' ? '已发布' : '草稿校样',
    stats?.readingMinutes ? `约 ${stats.readingMinutes} 分钟阅读` : '',
    place,
  ].filter(Boolean).join(' · ')

  return (
    <section className="canvas-proof" aria-labelledby="studio-preview-label">
      <div className="canvas-proof-head">
        <h2 id="studio-preview-label" className="canvas-proof-eyebrow">校样</h2>
        {message
          ? <p role="status" className="canvas-proof-status">{message}</p>
          : !isEmpty && <span className="canvas-proof-hint">{plain ? '纯文本' : '宋体 · 阅读版式'}</span>}
      </div>

      {isEmpty ? (
        <div className="canvas-proof-empty">
          <figure className="studio-preview-empty-art">
            <img
              src={proofEmptyArt}
              alt="一把手工油墨滚筒停在纸面中央，蓝底字符滚轴正将墨迹顺势展成摊开的书页"
              width="960"
              height="720"
              decoding="async"
            />
          </figure>
          <p className="studio-preview-empty-title">校样在这里落字</p>
          <p className="studio-preview-empty-copy ps-muted">在左侧写下标题或正文，这里会按阅读页版式实时呈现。</p>
        </div>
      ) : (
        <div className="studio-preview-inner">
          {(title || place || stats?.readingMinutes > 0) && (
            <header className="studio-preview-front">
              {meta && <p className="studio-preview-meta ps-muted">{meta}</p>}
              {title && <h3 className="studio-preview-title" data-long={title.length > 48 || undefined}>{title}</h3>}
            </header>
          )}
          {cover && (
            <figure
              className="studio-preview-cover"
              data-illustration={cover.is_illustration || undefined}
              data-portrait={(!cover.is_illustration && cover.height > cover.width) || undefined}
            >
              <StudioImage media={cover} />
              {cover.caption && <figcaption>{cover.caption}</figcaption>}
            </figure>
          )}
          {hasText && (plain
            ? <p className="studio-preview-plain">{form.body}</p>
            : <div className="markdown-content studio-preview-prose">{content}</div>)}
        </div>
      )}
    </section>
  )
}
