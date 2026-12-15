import { createContext, memo, useCallback, useContext, useDeferredValue, useMemo, useRef, useState } from 'react'
import { findReadingAnchor, isPlainLinkClick } from '../app/readingPosition.js'
import { ArticlePhotoCaption, renderMarkdown } from '../content/MarkdownContent.jsx'
import { applyLayout, diagramBlocks } from '../content/studioDiagramBlocks.js'
import { StudioDiagram } from './StudioDiagram.jsx'
import { dateLabel } from '../data/feedFormat.js'
import { alignPreview, previewSection, usePreviewPosition } from './usePreviewPosition.js'
import { StudioImage } from '../media/StudioImage.jsx'
import { PdfViewerProvider } from '../media/PdfViewer.jsx'
import { ContinuationSource } from './ContinuationViews.jsx'
import { FolioMark } from './FolioMark.jsx'
import { StudioPreviewLocate } from './StudioPreviewLocate.jsx'

const PROOF_SIZES = [
  { id: 'sm', label: '小' },
  { id: 'md', label: '中' },
  { id: 'lg', label: '大' },
]

// 等待新校样时只暂停图表编辑，不为切换编辑权限重新解析整篇旧 HTML。
const DiagramEditing = createContext(null)

function PreviewDiagram({ code, index, count }) {
  const editing = useContext(DiagramEditing)
  const block = editing?.blocks.length === count ? editing.blocks[index] : null
  function apply(settings) {
    editing.edit(current => current.body === editing.body
      ? { body: applyLayout(current.body, block, settings) } : {})
  }
  return <StudioDiagram source={code} onApply={block?.source === code ? apply : null} />
}

// renderMarkdown 返回的是节点数组。复用整棵正文，避免更新字数或光标时再次逐项核对。
// 图表仍能单独从 DiagramEditing 取得最新的回写权限。
const PreviewProse = memo(function PreviewProse({ content, onJump }) {
  return (
    <PdfViewerProvider authenticated>
      <div className="markdown-content article-prose studio-preview-prose" data-studio-preview-source
        onClickCapture={onJump}>
        {content}
      </div>
    </PdfViewerProvider>
  )
})

export function StudioPreview({ edit, form, post, media, files, onOpenFile, linkPreviews, cover, preview, outline, cursorOffset, locatedFromProof, stats, isNarrow = false, onLocate }) {
  const { message, pending, retry } = preview
  const html = useDeferredValue(preview.html)
  // 回包到达后，屏幕上可能仍是前一份校样。等新正文提交后再允许反查、跟随和图表回写。
  const isCurrent = preview.isCurrent && html === preview.html
  const [proofSize, setProofSize] = useState('md')
  const headingRef = useRef(null)
  const proofRef = useRef(null)
  const title = form.title.trim()
  // 校样跟着抽屉里正在写的导语走，不等保存。
  const summary = (form.summary ?? post?.summary)?.trim()
  const promoteLead = !summary
  const editableBody = isCurrent && edit && /language-mermaid/i.test(html) ? form.body : null
  const editing = useMemo(() => editableBody === null ? null
    : { edit, body: editableBody, blocks: diagramBlocks(editableBody) }, [edit, editableBody])
  const { content, lead, coverPlate, plateCount, sourceHeadings } = useMemo(() => renderMarkdown({
    html, title, media, files, fileOpener: onOpenFile, linkPreviews, cover, imageComponent: StudioImage, articleLayout: true,
    promoteLead,
    showMathErrors: true,
    diagramRenderer(count) {
      return (code, index, key) => <PreviewDiagram key={key + code} code={code} index={index} count={count} />
    },
  }), [html, title, media, files, onOpenFile, linkPreviews, cover, promoteLead])
  const plain = form.content_format === 'plain'
  const hasText = Boolean(form.body.trim())
  const section = useMemo(() => isCurrent ? previewSection(outline, sourceHeadings, cursorOffset) : null,
    [isCurrent, outline, sourceHeadings, cursorOffset])
  usePreviewPosition(proofRef, section, isNarrow, isCurrent || plain || !hasText, locatedFromProof)
  const source = plain || isCurrent ? form.body.replace(/\r\n?/g, '\n') : null
  const category = post?.category?.id === form.category_id ? post?.category?.name : undefined
  const isEmpty = !title && !hasText && !cover
  const place = form.show_location ? [form.location.trim(), post?.mood].filter(Boolean).join(' · ') : ''
  const dayText = post?.published_at ? dateLabel(post.published_at) : (post?.updated_at ? dateLabel(post.updated_at) : '')
  const kicker = [dayText, category, place].filter(Boolean).join(' · ')

  const jumpWithinPreview = useCallback((event) => {
    if (!isPlainLinkClick(event)) return
    const prose = event.currentTarget
    const link = event.target.closest?.('a[href]')
    if (!link || !prose.contains(link)) return

    let hash = link.getAttribute('href')
    if (!hash.startsWith('#')) {
      if (!link.hash || link.host.replace(/^www\./, '') !== window.location.host.replace(/^www\./, '')) return
      const path = link.pathname.replace(/\/$/, '')
      const isCurrentArticle = [post?.slug, form.slug.trim().toLowerCase()]
        .some((slug) => slug && path === `/posts/${slug}`)
      if (!isCurrentArticle) return
      hash = link.hash
    }

    event.preventDefault()
    const target = hash === '#' ? headingRef.current : findReadingAnchor(prose, hash)
    const pane = prose.closest('.canvas-proof-col')
    if (!target || !pane) return
    target.focus({ preventScroll: true })
    alignPreview(pane, target, isNarrow)
  }, [form.slug, post?.slug, isNarrow])

  return (
    <div className="canvas-proof" ref={proofRef}>
      <div className="canvas-proof-head">
        <h2 ref={headingRef} tabIndex={-1} id="studio-preview-label" className="canvas-proof-eyebrow">
          预览
        </h2>
        <div className="canvas-proof-controls">
          <div className="proof-size-seg" role="group" aria-label="校样字号">
            {PROOF_SIZES.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={proofSize === item.id}
                onClick={() => setProofSize(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
          {stats?.readingMinutes > 0 && <span className="canvas-proof-hint">约 {stats.readingMinutes} 分钟</span>}
        </div>
      </div>

      {message && (pending && html ? (
        <p role="status" className="ps-sr-only">{message}</p>
      ) : (
        <div className="canvas-proof-feedback">
          <p role="status" className="canvas-proof-status">{message}</p>
          {retry && (
            <button type="button" className="lp-btn is-sm" onClick={() => {
              headingRef.current?.focus({ preventScroll: true })
              retry()
            }}>
              重试
            </button>
          )}
        </div>
      ))}

      {isEmpty ? (
        <div className="canvas-proof-empty">
          <p className="studio-preview-empty-title">校样尚未落字</p>
          <p className="studio-preview-empty-copy ps-muted">
            {isNarrow
              ? '切回「写作」写下标题或正文。'
              : '左边写，右边显示读者看到的样子。'}
          </p>
          <FolioMark className="lp-folio-mark" />
        </div>
      ) : (
        <div className="studio-preview-inner" data-size={proofSize}>
          {kicker && <p className="studio-preview-kicker">{kicker}</p>}
          {title && <h3 className="studio-preview-title" data-long={title.length > 26 || undefined}>{title}</h3>}
          {summary ? <p className="studio-preview-lead">{summary}</p>
            : lead && <div className="studio-preview-lead" data-studio-preview-source>{lead}</div>}
          {cover && (
            <figure
              className="studio-preview-cover"
              data-illustration={cover.is_illustration || undefined}
              data-portrait={(!cover.is_illustration && cover.height > cover.width) || undefined}
            >
              <StudioImage media={cover} />
              <ArticlePhotoCaption media={cover} plate={coverPlate} total={plateCount} />
            </figure>
          )}
          {hasText && (plain
            ? <p className="studio-preview-plain" data-studio-preview-source>{source}</p>
            : <DiagramEditing.Provider value={editing}>
                <PreviewProse content={content} onJump={jumpWithinPreview} />
              </DiagramEditing.Provider>)}
          <ContinuationSource post={post} preview />
          <footer className="studio-preview-colophon" aria-hidden="true">
            <span>映墨 · 预览</span>
            <FolioMark className="lp-folio-mark" />
          </footer>
        </div>
      )}
      {onLocate && hasText && (plain || (isCurrent && html)) && (
        <StudioPreviewLocate rootRef={proofRef} source={source} plain={plain} html={html} onLocate={onLocate} />
      )}
    </div>
  )
}
