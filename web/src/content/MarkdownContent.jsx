import { cloneElement, createElement, Fragment } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { PublicImage, publicImageAspectRatio, publicImagePath } from '../media/PublicImage.jsx'
import { GalleryPhoto } from '../media/PhotoGallery.jsx'
import { CodeBlock } from './CodeBlock.jsx'
import { ContentFile } from './ContentFile.jsx'
import { ContentLinkPreview, hasLinkPreview, standaloneLink } from './ContentLinkPreview.jsx'
import { MathExpression } from './MathExpression.jsx'
import { MermaidDiagram } from './MermaidDiagram.jsx'
import { scrollArticleContent } from './scrollArticleContent.js'
import '../styles/content.css'

// 属性按后端 common/markdown.py 的安全 HTML 契约映射。
const ATTRIBUTES = {
  a: ['href', 'title', 'class', 'id'], blockquote: [], br: [], code: ['class'], del: [], div: ['class'], em: [],
  h1: ['id'], h2: ['id'], h3: ['id'], h4: ['id'], h5: ['id'], h6: ['id'], hr: [], img: [],
  li: ['id', 'class'], ol: ['start'], p: [], pre: [], span: ['class', 'id'], strong: [], sup: ['id'],
  table: [], tbody: [], td: [], th: [], thead: [], tr: [], ul: [],
}
const TABLE_STRUCTURE = new Set(['table', 'thead', 'tbody', 'tr'])
const HEADINGS = 'h1, h2, h3, h4, h5, h6'
const WIDE_CHARACTER = /[ᄀ-ᅟ⺀-꓏가-힣豈-﫿︰-﹏＀-｠￠-￦]/u

function cellText(node) {
  let text = ''
  for (const child of node.childNodes) {
    if (child.nodeType === Node.TEXT_NODE) text += child.textContent
    else if (child.nodeType === Node.ELEMENT_NODE && !child.hasAttribute('data-math')) text += cellText(child)
  }
  return text
}

// 窄屏表格按单元格长短给列宽（D-141）：短的不折行，长的留出能读的行宽。公式不计长度，按自身宽度撑开。
function tableCellFit(cell) {
  let width = 0
  for (const character of cellText(cell).replace(/\s+/g, ' ').trim()) width += WIDE_CHARACTER.test(character) ? 1 : .55
  if (width <= 8) return 'short'
  if (width > 24) return 'long'
  return undefined
}
const EMPTY_MEDIA = []

function FragmentLink({ href, routeFragments, ...props }) {
  const { pathname, search, state } = useLocation()
  if (href === '#' || (!routeFragments && !state?.readingList)) return <a href={href} {...props} />
  return <Link to={{ pathname, search, hash: href }} state={state} {...props} />
}

function renderLink({ key, href, ...props }, children, routeFragments) {
  const fragment = hash => (
    <FragmentLink key={key} href={hash} routeFragments={routeFragments} {...props}>{children}</FragmentLink>
  )
  if (href?.startsWith('#')) return fragment(href)

  if (!href) {
    if (props.id) return <a key={key} tabIndex={-1} {...props}>{children}</a>
    return <Fragment key={key}>{children}</Fragment>
  }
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
  if (url.hash && url.pathname === window.location.pathname && url.search === window.location.search) {
    return fragment(url.hash)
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

function fileId(node) {
  const id = node?.getAttribute('data-file-id')
  return /^\d+$/.test(id ?? '') ? Number(id) : null
}

// 自成一段的附件排成一行文件；夹在句子里的附件留在句中。
function fileParagraph(node) {
  if (node?.localName !== 'p' || node.childElementCount !== 1 || node.textContent.trim()) return null
  const child = node.firstElementChild
  return child.localName === 'a' && fileId(child) !== null ? child : null
}

function renderFile(node, key, { filesById, fileOpener }, inline) {
  const id = fileId(node)
  return <ContentFile key={key} id={id} file={filesById.get(id)} inline={inline} onOpen={fileOpener} />
}

function photoParagraph(node) {
  if (node?.localName !== 'p' || node.childElementCount !== 1 || node.textContent.trim()) return null
  const child = node.firstElementChild
  return child.localName === 'img' ? child : null
}

export function isPhotograph(media) {
  return Boolean(publicImagePath(media) && !media.is_illustration && !media.is_notebook_diagram)
}

function plateNumber(number) {
  return String(number).padStart(2, '0')
}

export function ArticlePhotoCaption({ media, plate, total }) {
  const caption = media.caption || (plate && total > 1 ? media.alt_text : null)
  const numbered = plate && total > 1
  if (!caption && !numbered) return null
  return (
    <figcaption className="article-photo-caption" data-numbered={numbered || undefined}>
      {numbered && (
        <span className="article-photo-number" aria-label={`第 ${plate} 张，共 ${total} 张`}>
          {plateNumber(plate)}<span>/</span>{plateNumber(total)}
        </span>
      )}
      {caption && <span>{caption}</span>}
    </figcaption>
  )
}

function renderImage(node, key, { mediaById, photos, imageComponent, article }, standalone = false) {
  const media = mediaById.get(mediaId(node))
  if (!media) return null

  const alt = node.getAttribute('alt') || undefined
  const canOpen = !imageComponent && !node.closest('a') && publicImagePath(media)
  if (canOpen && !photos.has(media.id)) photos.set(media.id, { media, alt })
  const Photo = imageComponent || (canOpen ? GalleryPhoto : PublicImage)
  if (!standalone) return <Photo key={key} media={media} alt={alt} className="content-inline-image" />

  const plate = article?.plates.get(node)
  return (
    <figure key={key} className="content-photo" data-size={media.display_size} data-align={media.alignment}
      data-portrait={media.height > media.width || undefined} data-article-plate={plate}
      style={{ '--ps-photo-ratio': publicImageAspectRatio(media) ?? 4 / 3 }}>
      <Photo media={media} alt={alt} />
      {article ? <ArticlePhotoCaption media={media} plate={plate} total={article.total} />
        : media.caption && <figcaption>{media.caption}</figcaption>}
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
  if (tag === 'a' && fileId(node) !== null) return renderFile(node, key, context, true)
  if (tag === 'pre') {
    const code = node.firstElementChild
    const language = /^language-([-\w+.]+)$/i.exec(code?.getAttribute('class') ?? '')?.[1].toLowerCase()
    if (language === 'mermaid') {
      if (context.renderDiagram) return context.renderDiagram(code.textContent, context.diagramIndex++, key)
      return <MermaidDiagram key={key} source={code.textContent} article={context.paperCode}
        deferred={context.deferTypesetting} />
    }
    return <CodeBlock key={key} code={node.textContent} language={language} article={context.paperCode} />
  }
  const math = node.getAttribute('data-math')
  if (math !== null && ((tag === 'span' && node.classList.contains('math-inline'))
    || (tag === 'div' && node.classList.contains('math-block')))) {
    return <MathExpression key={key} expression={math} displayMode={tag === 'div'}
      articleLayout={Boolean(context.article)} showError={context.showMathErrors} deferred={context.deferTypesetting} />
  }

  const props = { key }
  for (const name of ATTRIBUTES[tag]) {
    if (node.hasAttribute(name)) props[name === 'class' ? 'className' : name] = node.getAttribute(name)
  }
  if (tag === 'td' || tag === 'th') props['data-fit'] = tableCellFit(node)
  const children = node.hasChildNodes() ? renderChildren(node, key, context) : undefined
  if (tag === 'a') return renderLink(props, children, context.routeFragments)
  if (tag === 'table') {
    return (
      <div key={key} className="content-table" tabIndex={0} role="region" aria-label="表格"
        onKeyDown={context.article ? scrollArticleContent : undefined}>
        {createElement(tag, props, children)}
      </div>
    )
  }
  if (/^h[1-6]$/.test(tag) && props.id) props.tabIndex = -1
  if (tag === 'h2' && context.article && children) {
    const index = children.findIndex((child) => typeof child === 'string' && child.trim())
    const number = /^(\s*)(\d{1,2})(?:\.\s+|、\s*)/.exec(children[index])
    if (number) {
      children[index] = children[index].slice(number[0].length)
      return createElement(tag, { ...props, className: 'article-numbered-section' },
        <span className="article-section-no" aria-hidden="true">{plateNumber(number[2])}<span>/</span></span>,
        <span>{children}</span>,
      )
    }
  }
  return createElement(tag, props, children)
}

const headingText = (text) => text.normalize('NFC').replace(/\s+/g, ' ').trim()

function attachHeadingAnchors(root) {
  for (const anchor of root.querySelectorAll('p > a[id]:only-child:not([href])')) {
    const paragraph = anchor.parentElement
    const heading = paragraph.nextElementSibling
    if (anchor.hasChildNodes() || paragraph.textContent.trim() || !heading?.matches(HEADINGS)) continue
    // Attach a standalone Markdown anchor to its heading so both links focus the heading.
    if (anchor.id !== heading.id && !heading.querySelector(`#${CSS.escape(anchor.id)}`)) {
      anchor.classList.add('heading-anchor-alias')
      heading.prepend(anchor)
    }
    paragraph.remove()
  }
}

function photoStop(article, figures) {
  const first = figures[0].props['data-article-plate']
  const last = figures.at(-1).props['data-article-plate']
  const id = `article/photos-${first}`
  const range = first === last ? plateNumber(first) : `${plateNumber(first)}–${plateNumber(last)}`
  article.stops.push({ id, label: `照片 ${range}`, level: 2 })
  return { id, tabIndex: -1 }
}

function renderChildren(parent, prefix, context, repeatedTitle = null) {
  const children = []
  let figures = []

  function flushPhotos() {
    if (!figures.length) return
    const plates = figures.every((figure) => figure.props['data-article-plate'])
    const makeStops = plates && context.article?.makeStops
    if (figures.length === 1) {
      const [figure] = figures
      children.push(makeStops ? cloneElement(figure, photoStop(context.article, figures)) : figure)
    } else {
      const rows = []
      for (let index = 0; index < figures.length; index += 2) {
        const row = figures.slice(index, index + 2)
        const totalRatio = row.reduce((total, figure) => total + figure.props.style['--ps-photo-ratio'], 0)
        // A combined flex-grow below one leaves part of the row unfilled.
        const scale = Math.max(1, 1 / totalRatio)
        const stop = makeStops && index % 4 === 0 ? photoStop(context.article, figures.slice(index, index + 4)) : null
        rows.push(<div key={row[0].key} className="content-photo-row" style={{ '--ps-photo-ratio-scale': scale }} {...stop}>{row}</div>)
      }
      children.push(<div className="content-photo-grid" data-article-plates={plates || undefined} key={`grid-${figures[0].key}`}>{rows}</div>)
    }
    figures = []
  }

  const topLevel = parent.nodeType === Node.DOCUMENT_FRAGMENT_NODE
  for (const [index, node] of parent.childNodes.entries()) {
    const key = `${prefix}-${index}`
    const file = fileParagraph(node)
    if (file) {
      flushPhotos()
      children.push(renderFile(file, key, context, false))
      continue
    }
    // 单独成段的链接排成预览（D-180）；列表、引用里的链接照旧。
    const link = topLevel ? standaloneLink(node) : null
    const preview = link && context.linkPreviewsByUrl.get(link.href)
    if (link && hasLinkPreview(link.href, preview)) {
      flushPhotos()
      children.push(<ContentLinkPreview key={key} href={link.href} text={link.text} preview={preview} />)
      continue
    }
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

export function prepareArticle(html, cover, title) {
  // 模板的内容保持离线，直到 React 渲染允许的节点。
  const template = document.createElement('template')
  template.innerHTML = html
  attachHeadingAnchors(template.content)
  if (cover) {
    const coverId = Number(cover.id)
    for (const image of template.content.querySelectorAll('img[data-media-id]')) {
      if (mediaId(image) !== coverId || image.closest('a')) continue
      const parent = image.parentNode
      if (photoParagraph(parent) === image) parent.remove()
      else if (parent === template.content) image.remove()
    }
  }

  const first = template.content.firstElementChild
  const repeatedTitle = title && first?.localName === 'h1' && headingText(first.textContent) === headingText(title) ? first : null
  return { template, first, repeatedTitle }
}

export function renderMarkdown({
  html, media = EMPTY_MEDIA, files = EMPTY_MEDIA, fileOpener, linkPreviews = EMPTY_MEDIA, title, cover, imageComponent,
  articleLayout, promoteLead,
  paperCode = articleLayout, diagramRenderer, routeFragments, showMathErrors = false,
  deferTypesetting = false,
}) {
  const photos = new Map()
  if (!imageComponent && publicImagePath(cover)) photos.set(cover.id, { media: cover })
  const coverPlate = articleLayout && isPhotograph(cover) ? 1 : undefined
  if (!html) return { content: null, lead: null, photos: [...photos.values()], coverPlate, plateCount: coverPlate ?? 0, photoStops: [] }

  const { template, first, repeatedTitle } = prepareArticle(html, cover, title)

  const mediaById = new Map(media.map((item) => [Number(item.id), item]))
  const filesById = new Map(files.map((item) => [Number(item.id), item]))
  const linkPreviewsByUrl = new Map(linkPreviews.map((item) => [item.url, item]))
  const plates = new Map()
  let plateCount = coverPlate ?? 0
  if (articleLayout) {
    for (const child of template.content.children) {
      const image = photoParagraph(child)
      if (image && isPhotograph(mediaById.get(mediaId(image)))) plates.set(image, ++plateCount)
    }
  }
  const photoStops = []
  const article = articleLayout ? {
    plates, total: plateCount, stops: photoStops,
    makeStops: ![...template.content.querySelectorAll('h1[id], h2[id], h3[id], h4[id]')].some(node => node !== repeatedTitle),
  } : null
  const renderDiagram = diagramRenderer?.(template.content.querySelectorAll('pre > code[class="language-mermaid" i]').length)
  const context = {
    mediaById, filesById, fileOpener, linkPreviewsByUrl, photos, imageComponent, article, paperCode, renderDiagram, diagramIndex: 0,
    routeFragments, showMathErrors, deferTypesetting,
  }
  let lead = null
  if (promoteLead) {
    const paragraph = repeatedTitle ? repeatedTitle.nextElementSibling : first
    // 只有章节前的独立首段可排成卷首导语。链接、媒体与公式仍在原文位置。
    if (paragraph?.localName === 'p' && paragraph.textContent.trim()
      && paragraph.textContent.length <= 280 && !paragraph.querySelector('a, img, [id], [data-math]')
      && !standaloneLink(paragraph)) {
      lead = renderNode(paragraph, 'article-opening', context)
      paragraph.remove()
    }
  }
  const content = renderChildren(template.content, 'body', context, repeatedTitle)
  const sourceHeadings = imageComponent && articleLayout
    ? Array.from(template.content.children).filter(node => node.matches(HEADINGS)).map(node => ({
        level: Number(node.localName[1]), id: node === repeatedTitle ? null : node.id, text: headingText(node.textContent),
      }))
    : undefined
  return { content, lead, sourceHeadings, photos: [...photos.values()], coverPlate, plateCount, photoStops }
}
