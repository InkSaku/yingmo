import { createElement, Fragment, useMemo } from 'react'
import { Link } from 'react-router-dom'
import { PublicImage } from '../media/PublicImage.jsx'
import { GalleryPhoto, PhotoGallery } from '../media/PhotoGallery.jsx'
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
  if (url.pathname.startsWith('/posts/')) {
    return <Link key={key} to={`${url.pathname}${url.search}${url.hash}`} {...props}>{children}</Link>
  }
  return <a key={key} href={href} {...props}>{children}</a>
}

function renderImage(node, key, { mediaById, photos }, standalone = false) {
  const id = node.getAttribute('data-media-id')
  const media = /^\d+$/.test(id ?? '') ? mediaById.get(Number(id)) : null
  if (!media) return null

  const alt = node.getAttribute('alt') || undefined
  const canOpen = photos && !node.closest('a') && (media.display_path || media.read_path || media.thumbnail_path)
  if (canOpen && !photos.has(media.id)) photos.set(media.id, { media, alt })
  const Photo = canOpen ? GalleryPhoto : PublicImage
  if (!standalone) return <Photo key={key} media={media} alt={alt} className="content-inline-image" />

  return (
    <figure key={key} className="content-photo" data-size={media.display_size} data-align={media.alignment}
      data-portrait={media.height > media.width || undefined}>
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
  if (tag === 'p' && node.childElementCount === 1 && node.firstElementChild.localName === 'img' && !node.textContent.trim()) {
    return renderImage(node.firstElementChild, key, context, true)
  }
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
  const children = node.hasChildNodes()
    ? Array.from(node.childNodes, (child, index) => renderNode(child, `${key}-${index}`, context, tag))
    : undefined
  if (tag === 'a') return renderLink(props, children)
  if (tag === 'table') {
    return <div key={key} className="content-table" tabIndex={0} role="region" aria-label="表格">{createElement(tag, props, children)}</div>
  }
  if (/^h[1-6]$/.test(tag) && props.id) props.tabIndex = -1
  return createElement(tag, props, children)
}

const headingText = (text) => text.normalize('NFC').replace(/\s+/g, ' ').trim()

export function MarkdownContent({ html, media = EMPTY_MEDIA, title, lightbox = false }) {
  const { content, photos } = useMemo(() => {
    if (!html) return { content: null, photos: [] }
    // 模板的内容保持离线，直到 React 渲染允许的节点。
    const template = document.createElement('template')
    template.innerHTML = html
    const mediaById = new Map(media.map((item) => [Number(item.id), item]))
    // 按安全 HTML 的渲染顺序收集正文图片。
    const photoIndex = lightbox ? new Map() : null
    const context = { mediaById, photos: photoIndex }
    const first = template.content.firstElementChild
    const content = Array.from(template.content.childNodes, (node, index) => {
      if (title && node === first && node.localName === 'h1' && headingText(node.textContent) === headingText(title)) {
        // 卷首已有同名标题，保留正文里的固定锚点及旧链接。
        const anchors = [node, ...node.querySelectorAll('.heading-anchor-alias[id]')]
        return <Fragment key={index}>{anchors.filter((anchor) => anchor.id).map((anchor) => (
          <span key={anchor.id} id={anchor.id} aria-hidden="true" />
        ))}</Fragment>
      }
      return renderNode(node, String(index), context)
    })
    return { content, photos: photoIndex ? [...photoIndex.values()] : [] }
  }, [html, media, title, lightbox])

  if (photos.length) return <PhotoGallery photos={photos} className="markdown-content">{content}</PhotoGallery>
  return <div className="markdown-content">{content}</div>
}
