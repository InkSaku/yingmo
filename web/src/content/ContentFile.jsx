// 正文里的附件（D-179）：[[ym-file:ID]] 渲染成一行文件名。PDF 在新标签页用浏览器自带的阅读器打开，其余直接下载。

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

export function ContentFile({ file, id, inline = false, onOpen }) {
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

  const type = fileTypeLabel(file)
  const size = fileSizeLabel(file.byte_size)
  const action = file.opens_inline ? '打开' : '下载'
  const Tag = onOpen ? 'button' : 'a'
  const props = onOpen
    ? { type: 'button', onClick: () => onOpen(file), title: `下载「${file.filename}」核对` }
    : linkProps(file)

  if (inline) {
    return (
      <Tag className="content-file-inline" {...props}>
        <span className="content-file-name">{file.filename}</span>
        <span className="content-file-meta">{type} · {size}</span>
      </Tag>
    )
  }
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
