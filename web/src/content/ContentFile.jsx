// 正文里的附件（D-179、D-181）：单独成段的 [[ym-file:ID]] 排成与链接预览同构的左文右图预览块；
// PDF 点开进站内暗房阅览层逐页翻看，保留新标签打开与下载；夹在句子里的附件留在句中。

import { useImage } from '../data/useImage.js'
import { usePdfViewer } from '../media/PdfViewer.jsx'
import { useNearViewport } from '../media/useNearViewport.js'

const UNITS = ['B', 'KB', 'MB', 'GB']

export function fileSizeLabel(bytes) {
  let value = Number(bytes) || 0
  let unit = 0
  while (value >= 1024 && unit < UNITS.length - 1) {
    value /= 1024
    unit += 1
  }
  const digits = unit === 0 || value >= 100 ? 0 : 1
  return `${value.toFixed(digits).replace(/\.0$/, '')} ${UNITS[unit]}`
}

export function fileTypeLabel(file) {
  if (file.mime_type === 'application/pdf') return 'PDF'
  const extension = /\.([a-z0-9]{1,5})$/i.exec(file.filename ?? '')?.[1]
  return extension ? extension.toUpperCase() : '文件'
}

function linkProps(file) {
  return file.opens_inline
    ? { href: file.path, target: '_blank', rel: 'noopener' }
    : { href: file.path, download: file.filename }
}

function hasRichPreview(file) {
  return Boolean(
    file.opens_inline
    || file.thumbnail
    || file.preview_title
    || file.preview_excerpt
    || file.preview_meta
    || file.page_count,
  )
}

function FileThumbnail({ file, studio, onClick }) {
  const [frame, near] = useNearViewport()
  const thumb = file.thumbnail
  const path = studio ? (file.manage_thumbnail_path || thumb?.path) : thumb?.path
  const image = useImage(near && path ? path : null)
  if (!thumb || !path || image?.failed) return null
  const landscape = thumb.width > thumb.height * 1.05
  const inner = image?.url
    ? <img src={image.url} width={thumb.width} height={thumb.height} alt="" decoding="async"
      data-fresh={image.cached ? undefined : ''} />
    : null

  if (onClick) {
    return (
      <button
        ref={frame}
        type="button"
        tabIndex={-1}
        aria-hidden="true"
        className="content-file-thumb latent latent--page"
        data-landscape={landscape || undefined}
        data-ready={image?.url ? '' : undefined}
        onClick={onClick}
      >
        {inner}
      </button>
    )
  }
  return (
    <a
      ref={frame}
      tabIndex={-1}
      aria-hidden="true"
      className="content-file-thumb latent latent--page"
      data-landscape={landscape || undefined}
      data-ready={image?.url ? '' : undefined}
      {...linkProps(file)}
    >
      {inner}
    </a>
  )
}

export function ContentFile({ file, id, inline = false, onOpen }) {
  const viewer = usePdfViewer()

  if (!file) {
    // 读者看不到的附件不留痕迹；写作后台的校样提示作者保存。
    if (!onOpen) return null
    return (
      <span className={inline ? 'content-file-inline' : 'content-file'} data-missing="">
        {!inline && <span className="content-file-type">文件</span>}
        <span className="content-file-name">附件 #{id}</span>
        {!inline && <span className="content-file-meta">保存后显示文件名</span>}
      </span>
    )
  }

  const studio = Boolean(onOpen)
  const type = fileTypeLabel(file)
  const size = fileSizeLabel(file.byte_size)
  const canViewPdf = Boolean(file.opens_inline && viewer)

  if (inline) {
    if (canViewPdf) {
      return (
        <button
          type="button"
          className="content-file-inline"
          onClick={(event) => viewer.openPdf(file, event.currentTarget)}
        >
          <span className="content-file-name">{file.filename}</span>
          <span className="content-file-meta">{type} · {size}</span>
        </button>
      )
    }
    const Tag = studio ? 'button' : 'a'
    const props = studio
      ? { type: 'button', onClick: () => onOpen(file), title: `下载「${file.filename}」核对` }
      : linkProps(file)
    return (
      <Tag className="content-file-inline" {...props}>
        <span className="content-file-name">{file.filename}</span>
        <span className="content-file-meta">{type} · {size}</span>
      </Tag>
    )
  }

  // 无任何预览信息的普通二进制附件沿用两行安静排印。
  if (!hasRichPreview(file)) {
    const action = file.opens_inline ? '打开' : '下载'
    const Tag = studio ? 'button' : 'a'
    const props = studio
      ? { type: 'button', onClick: () => onOpen(file), title: `下载「${file.filename}」核对` }
      : linkProps(file)
    return (
      <Tag className="content-file" {...props}>
        <span className="content-file-type">{type}</span>
        <span className="content-file-name">{file.filename}</span>
        <span className="content-file-meta">
          {size} · {action}<span aria-hidden="true"> {file.opens_inline ? '↗' : '↓'}</span>
        </span>
      </Tag>
    )
  }

  const title = file.preview_title || file.filename
  const showFileHint = Boolean(file.preview_title && file.preview_title !== file.filename)
  const hasThumb = Boolean(file.thumbnail?.path && (!studio || file.manage_thumbnail_path || file.thumbnail.path))
  const metaItems = [type]
  if (file.page_count) metaItems.push(`${file.page_count} 页`)
  if (file.preview_meta) metaItems.push(file.preview_meta)
  metaItems.push(size)

  const openPdfFromButton = (event) => viewer.openPdf(file, event.currentTarget)
  const thumbClick = canViewPdf ? openPdfFromButton : (studio ? () => onOpen(file) : undefined)

  const textBlock = (
    <span className="content-file-text">
      <span className="content-file-eyebrow">
        {metaItems.map((item, index) => (
          <span key={item} className="content-file-eyebrow-item">
            {index > 0 && <span className="content-file-dot" aria-hidden="true">·</span>}
            <span>{item}</span>
          </span>
        ))}
        {showFileHint && (
          <>
            <span className="content-file-dot" aria-hidden="true">·</span>
            <span className="content-file-filehint">{file.filename}</span>
          </>
        )}
      </span>
      <span className="content-file-title">{title}</span>
      {file.preview_excerpt && (
        <span className="content-file-excerpt" data-code={file.preview_is_code || undefined}>
          {file.preview_excerpt}
        </span>
      )}
    </span>
  )

  return (
    <div className="content-file-card" data-no-thumb={!hasThumb || undefined}>
      <div className="content-file-body">
        {canViewPdf ? (
          <button type="button" className="content-file-main" onClick={openPdfFromButton}>
            {textBlock}
          </button>
        ) : studio ? (
          <button type="button" className="content-file-main" onClick={() => onOpen(file)}>
            {textBlock}
          </button>
        ) : (
          <a className="content-file-main" {...linkProps(file)}>
            {textBlock}
          </a>
        )}

        <span className="content-file-actions">
          {file.opens_inline ? (
            <>
              {canViewPdf && (
                <button type="button" className="content-file-act" onClick={openPdfFromButton}>
                  <span>站内翻看</span>
                </button>
              )}
              {studio ? (
                <button type="button" className="content-file-act" onClick={() => onOpen(file, { newTab: true })}>
                  <span>新标签打开</span><span aria-hidden="true">↗</span>
                </button>
              ) : (
                <a className="content-file-act" href={file.path} target="_blank" rel="noopener">
                  <span>新标签打开</span><span aria-hidden="true">↗</span>
                </a>
              )}
              {studio ? (
                <button type="button" className="content-file-act" onClick={() => onOpen(file)}>
                  <span>下载</span><span aria-hidden="true">↓</span>
                </button>
              ) : (
                <a className="content-file-act" href={file.path} download={file.filename}>
                  <span>下载</span><span aria-hidden="true">↓</span>
                </a>
              )}
            </>
          ) : studio ? (
            <button type="button" className="content-file-act" onClick={() => onOpen(file)}>
              <span>下载附件</span><span aria-hidden="true">↓</span>
            </button>
          ) : (
            <a className="content-file-act" href={file.path} download={file.filename}>
              <span>下载附件</span><span aria-hidden="true">↓</span>
            </a>
          )}
        </span>
      </div>

      {hasThumb && <FileThumbnail file={file} studio={studio} onClick={thumbClick} />}
    </div>
  )
}
