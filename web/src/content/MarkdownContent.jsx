import { createElement, Fragment } from 'react'
import { Link } from 'react-router-dom'
import { PublicImage, publicImageAspectRatio, publicImagePath } from '../media/PublicImage.jsx'
import { GalleryPhoto } from '../media/PhotoGallery.jsx'
import { CodeBlock } from './CodeBlock.jsx'
import { MathExpression } from './MathExpression.jsx'
import '../styles/content.css'

// 属性按后端 common/markdown.py 的安全 HTML 契约映射。
const ATTRIBUTES = {
  a: ['href', 'title', 'class'], blockquote: [], br: [], code: ['class'], del: [], div: ['class'], em: [],
  h1: ['id'], h2: ['id'], h3: ['id'], h4: ['id'], h5: ['id'], h6: ['id'], hr: [], img: [],
  li: ['id', 'class'], ol: ['start'], p: [], pre: [], span: ['class', 'id'], strong: [], sup: ['id'],
  table: [], tbody: [], td: [], th: [], thead: [], tr: [], ul: [],
}
const TABLE_STRUCTURE = new Set(['table', 'thead', 'tbody', 'tr'])
const EMPTY_MEDIA = []

function renderLink({ key, href, ...props }, children) {
  if (href?.startsWith('#')) return <a key={key} href={href} {...props}>{children}</a>

  if (!href) return <Fragment key={key}>{children}</Fragment>
  let url
  try {
    url = new URL(href, window.location.href)
  } catch {
    return <Fragment key={key}>{children}</Fragment>
  }
  if (!['http:', 'https:'].includes(url.protocol)) {
    return <Fragment key={key}>{children}</Fragment>
  }
  if (url.origin !== window.location.origin) {
    return <a key={key} href={href} target="_blank" rel="noopener noreferrer" {...props}>{children}</a>
  }
  if (url.pathname.startsWith('/posts/') || /^\/notes(?:\/\d+)?\/?$/.test(url.pathname)) {
    return <Link key={key} to={`${url.pathname}${url.search}${url.hash}`} {...props}>{children}</Link>
  }
  return <a key={key} href={href} {...props}>{children}</a>
}

function mediaId(node) {
  const id = node?.getAttribute('data-media-id')
  return /^\d+$/.test(id ?? '') ? Number(id) : null
}

function photoParagraph(node) {
  if (node?.localName !== 'p' || node.childElementCount !== 1 || node.textContent.trim()) return null
  const child = node.firstElementChild
  return child.localName === 'img' ? child : null
}

function renderImage(node, key, { mediaById, photos, imageComponent }, standalone = false) {
  const media = mediaById.get(mediaId(node))
  if (!media) return null

  const alt = node.getAttribute('alt') || undefined
  const canOpen = !imageComponent && !node.closest('a') && publicImagePath(media)
  if (canOpen && !photos.has(media.id)) photos.set(media.id, { media, alt })
  const Photo = imageComponent || (canOpen ? GalleryPhoto : PublicImage)
  if (!standalone) return <Photo key={key} media={media} alt={alt} className="content-inline-image" />

  return (
    <figure key={key} className="content-photo" data-size={media.display_size} data-align={media.alignment}
      data-portrait={media.height > media.width || undefined}
      style={{ '--ps-photo-ratio': publicImageAspectRatio(media) ?? 4 / 3 }}>
      <Photo media={media} alt={alt} />
      {media.caption && <figcaption>{media.caption}</figcaption>}
    </figure>
  )
}

function renderNode(node, key, context, parentTag) {
  if (node.nodeType === Node.TEXT_NODE) {
    return TABLE_STRUCTURE.has(parentTag) && !node.textContent.trim() ? null : node.textContent
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return null
  const tag = node.localName
  if (!Object.hasOwn(ATTRIBUTES, tag)) return null

  if (tag === 'img') return renderImage(node, key, context)
  if (tag === 'pre') {
    const code = node.firstElementChild
    const language = /^language-([-\w+.]+)$/i.exec(code?.getAttribute('class') ?? '')?.[1].toLowerCase()
    return <CodeBlock key={key} code={node.textContent} language={language} />
  }
  const math = node.getAttribute('data-math')
  if (math !== null && ((tag === 'span' && node.classList.contains('math-inline'))
    || (tag === 'div' && node.classList.contains('math-block')))) {
    return <MathExpression key={key} expression={math} displayMode={tag === 'div'} />
  }

  const props = { key }
  for (const name of ATTRIBUTES[tag]) {
    if (node.hasAttribute(name)) props[name === 'class' ? 'className' : name] = node.getAttribute(name)
  }
  const children = node.hasChildNodes() ? renderChildren(node, key, context) : undefined
  if (tag === 'a') return renderLink(props, children)
  if (tag === 'table') {
    return <div key={key} className="content-table" tabIndex={0} role="region" aria-label="表格">{createElement(tag, props, children)}</div>
  }
  if (/^h[1-6]$/.test(tag) && props.id) props.tabIndex = -1
  return createElement(tag, props, children)
}

const headingText = (text) => text.normalize('NFC').replace(/\s+/g, ' ').trim()

function renderChildren(parent, prefix, context, repeatedTitle = null) {
  const children = []
  let figures = []

  function flushPhotos() {
    if (!figures.length) return
    if (figures.length === 1) children.push(figures[0])
    else {
      const rows = []
      for (let index = 0; index < figures.length; index += 2) {
        const row = figures.slice(index, index + 2)
        const totalRatio = row.reduce((total, figure) => total + figure.props.style['--ps-photo-ratio'], 0)
        // A combined flex-grow below one leaves part of the row unfilled.
        const scale = Math.max(1, 1 / totalRatio)
        rows.push(
          <div key={row[0].key} className="content-photo-row" style={{ '--ps-photo-ratio-scale': scale }}>{row}</div>,
        )
      }
      children.push(<div className="content-photo-grid" key={`grid-${figures[0].key}`}>{rows}</div>)
    }
    figures = []
  }

  for (const [index, node] of parent.childNodes.entries()) {
    const key = `${prefix}-${index}`
    const image = photoParagraph(node)
    if (image) {
      const figure = renderImage(image, key, context, true)
      if (figure) figures.push(figure)
      continue
    }
    if (node.nodeType === Node.COMMENT_NODE || (figures.length && node.nodeType === Node.TEXT_NODE && !node.textContent.trim())) continue
    flushPhotos()

    if (node === repeatedTitle) {
      // 卷首已有同名标题，保留正文里的固定锚点及旧链接。
      const anchors = [node, ...node.querySelectorAll('.heading-anchor-alias[id]')]
      children.push(<Fragment key={key}>{anchors.filter((anchor) => anchor.id).map((anchor) => (
        <span key={anchor.id} id={anchor.id} aria-hidden="true" />
      ))}</Fragment>)
    } else children.push(renderNode(node, key, context, parent.localName))
  }
  flushPhotos()
  return children
}

export function renderMarkdown({ html, media = EMPTY_MEDIA, title, cover, imageComponent }) {
  const photos = new Map()
  if (!imageComponent && publicImagePath(cover)) photos.set(cover.id, { media: cover })
  if (!html) return { content: null, photos: [...photos.values()] }

  // 模板的内容保持离线，直到 React 渲染允许的节点。
  const template = document.createElement('template')
  template.innerHTML = html
  if (cover) {
    const coverId = Number(cover.id)
    for (const image of template.content.querySelectorAll('img[data-media-id]')) {
      if (mediaId(image) !== coverId || image.closest('a')) continue
      const parent = image.parentNode
      if (photoParagraph(parent) === image) parent.remove()
      else if (parent === template.content) image.remove()
    }
  }

  const mediaById = new Map(media.map((item) => [Number(item.id), item]))
  const context = { mediaById, photos, imageComponent }
  const first = template.content.firstElementChild
  const repeatedTitle = title && first?.localName === 'h1' && headingText(first.textContent) === headingText(title) ? first : null
  const content = renderChildren(template.content, 'body', context, repeatedTitle)
  return { content, photos: [...photos.values()] }
}
