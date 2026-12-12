import { useMemo } from 'react'
import { prepareArticle } from '../content/MarkdownContent.jsx'
import { StudioImage } from '../media/StudioImage.jsx'

// 与阅读页共用题图、篇名去重规则。代码示例里的 # 和图片占位不算正文。
function inspectOpening(html, coverId, title) {
  const { template, first, repeatedTitle } = prepareArticle(html, coverId ? { id: coverId } : null, title)
  const ids = new Set(coverId ? [coverId] : [])
  for (const node of template.content.querySelectorAll('img[data-media-id]')) {
    ids.add(Number(node.dataset.mediaId))
  }
  return { doubleTitle: first?.localName === 'h1' && !repeatedTitle, ids: [...ids] }
}

export function StudioPublishChecks({ form, preview, cover, media, edit, leadId, onJumpHeading, outline }) {
  const { html, isCurrent, message, retry } = preview
  const { doubleTitle, ids } = useMemo(
    () => inspectOpening(isCurrent ? html : '', cover?.id, form.title.trim()),
    [isCurrent, html, cover?.id, form.title],
  )
  const images = ids.map(id => media.find(item => item.id === id)).filter(Boolean)
  const missing = images.filter(item => !item.alt_text?.trim()).length
  const emptyLead = !form.summary?.trim()
  const hasChecks = doubleTitle || emptyLead || missing > 0 || message
  if (!hasChecks && !images.length) return null
  return (
    <section className="studio-checks" aria-label="发布前检查">
      {hasChecks && <h3>发布前提醒 <span>不影响提交</span></h3>}
      {doubleTitle && (
        <p>
          正文开头有一级标题，读者会看到两个标题。
          <button type="button" onClick={() => onJumpHeading(outline.find(item => item.level === 1) ?? { charOffset: 0 })}>去正文</button>
        </p>
      )}
      {emptyLead && (
        <p>导语留空，将自动摘取正文。
          <button type="button" onClick={() => document.getElementById(leadId)?.focus()}>写导语</button>
        </p>
      )}
      {message && <p role="status">{message}{retry && <button type="button" onClick={retry}>重试</button>}</p>}
      {images.length > 0 && (
        <details>
          <summary>{missing ? `${missing} 张图片没有替代文字` : '图片替代文字'}</summary>
          <p>描述图片中重要的信息，纯装饰图可留空。</p>
          {images.map((image, index) => (
            <label key={image.id} className="studio-setting-field studio-alt-field">
              <StudioImage media={image} alt="" thumbnail={Boolean(image.manage_thumbnail_path)} />
              <span>{image.id === cover?.id ? '题图' : `正文图 ${index + (cover ? 0 : 1)}`} · {image.original_filename || `图片 ${index + 1}`}</span>
              <input type="text" maxLength={300} value={image.alt_text ?? ''} placeholder="替代文字（选填）"
                onChange={event => edit({ image_alt_texts: { ...form.image_alt_texts, [image.id]: event.target.value } })} />
            </label>
          ))}
        </details>
      )}
    </section>
  )
}
