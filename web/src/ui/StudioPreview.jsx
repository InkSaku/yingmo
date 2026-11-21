import { useMemo } from 'react'
import { renderMarkdown } from '../content/MarkdownContent.jsx'
import { useStudioPreview } from '../data/useStudioPreview.js'
import { StudioImage } from '../media/StudioImage.jsx'

export function StudioPreview({ form, post, media, cover, online }) {
  const { html, message } = useStudioPreview(form, post, online)
  const title = form.title.trim()
  const { content } = useMemo(() => renderMarkdown({ html, title, media, cover, imageComponent: StudioImage }),
    [html, title, media, cover])
  const plain = form.content_format === 'plain'
  const hasText = Boolean(form.body.trim())
  const place = form.show_location ? [form.location.trim(), post?.mood].filter(Boolean).join(' · ') : ''

  return (
    <section className="studio-preview" aria-labelledby="studio-preview-label">
      <div className="ps-rule-head studio-pane-head">
        <h2 id="studio-preview-label">预览</h2>
        {message && <p role="status" className="ps-muted">{message}</p>}
      </div>
      <div className="studio-preview-paper">
        {title && <h3 className="studio-preview-title">{title}</h3>}
        {place && <p className="studio-preview-place ps-muted">{place}</p>}
        {cover && <figure className="studio-preview-cover" data-illustration={cover.is_illustration || undefined}>
          <StudioImage media={cover} />
          {cover.caption && <figcaption>{cover.caption}</figcaption>}
        </figure>}
        {hasText && (plain ? <p className="studio-preview-plain">{form.body}</p> : <div className="markdown-content">{content}</div>)}
        {!title && !hasText && !cover && <p className="studio-preview-empty ps-muted">写下正文后，预览会在这里出现。</p>}
      </div>
    </section>
  )
}
