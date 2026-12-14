// 正文里单独成段的链接排成预览（D-180）：左边站名、标题与一两行简介，右边一张小图。
// 外站的标题和小图是作者写稿时抓好存下的，读者打开不会去连对方网站；抓不到时只排域名和网址。
// 站内文章直接用站里的标题、导语和实拍封面。

import { useState } from 'react'
import { Link } from 'react-router-dom'
import { chineseMonthDayLabel } from '../data/feedFormat.js'
import { PublicImage, publicImageAspectRatio, publicImagePath } from '../media/PublicImage.jsx'

const STANDALONE_URL = /^https?:\/\/[^\s<>"]+$/i

// 与后端 standalone_links_in_html 同一条规则：顶层段落里只有一个链接，或只有一个裸网址。
export function standaloneLink(node) {
  if (node?.localName !== 'p') return null
  if (node.childElementCount === 0) {
    const text = node.textContent.trim()
    return STANDALONE_URL.test(text) ? { href: text, text: '' } : null
  }
  if (node.childElementCount !== 1) return null
  const link = node.firstElementChild
  if (link.localName !== 'a' || !link.getAttribute('href') || link.hasAttribute('data-file-id')
    || link.hasAttribute('class') || link.querySelector('a, img')) return null
  for (const child of node.childNodes) {
    if (child !== link && child.textContent.trim()) return null
  }
  return { href: link.getAttribute('href'), text: link.textContent.trim() }
}

function parseUrl(href) {
  try {
    const url = new URL(href, window.location.href)
    return ['http:', 'https:'].includes(url.protocol) ? url : null
  } catch {
    return null
  }
}

function siteName(url) {
  return url.hostname.replace(/^www\./, '')
}

function bareUrl(url) {
  const text = `${url.host}${url.pathname === '/' ? '' : url.pathname}${url.search}`
  return decodeURI(text.replace(/^www\./, ''))
}

// 小图按原图比例，夹在 1:1 到 2:1 之间，不裁掉图里的字。
function clampRatio(width, height) {
  const ratio = width > 0 && height > 0 ? width / height : 1
  return Math.min(2, Math.max(1, ratio))
}

function ExternalImage({ image }) {
  const [failed, setFailed] = useState(false)
  if (!image?.path || failed) return null
  return (
    <span className="content-link-image" data-external="" style={{ '--content-link-ratio': clampRatio(image.width, image.height) }}>
      <img src={image.path} width={image.width} height={image.height} alt="" loading="lazy" decoding="async"
        onError={() => setFailed(true)} />
    </span>
  )
}

// 站内预览只给公开文章，封面是公开派生图，写作后台的校样也直接用。
function PostImage({ media }) {
  if (!publicImagePath(media)) return null
  const ratio = publicImageAspectRatio(media) ?? 1
  return (
    <span className="content-link-image" style={{ '--content-link-ratio': Math.min(2, Math.max(1, ratio)) }}>
      <PublicImage media={media} alt="" thumbnailOnly />
    </span>
  )
}

function Card({ site, title, description, bare, image }) {
  return (
    <>
      <span className="content-link-text">
        <span className="content-link-site">{site}</span>
        <span className="content-link-title" data-bare={bare || undefined}>{title}</span>
        {description && <span className="content-link-description">{description}</span>}
      </span>
      {image}
    </>
  )
}

/** 不排成预览时（不是 http 网址，或站内链接没有读者能读的文章）由调用方照普通段落排。 */
export function hasLinkPreview(href, preview) {
  const url = parseUrl(href)
  if (!url) return false
  return url.origin !== window.location.origin || preview?.kind === 'post'
}

export function ContentLinkPreview({ href, text, preview }) {
  const url = parseUrl(href)
  if (!url || !hasLinkPreview(href, preview)) return null

  if (url.origin === window.location.origin) {
    const date = preview.published_at ? ` · ${chineseMonthDayLabel(preview.published_at)}` : ''
    return (
      <Link className="content-link" to={preview.path}>
        <Card site={`文章${date}`} title={preview.title || text} description={preview.description}
          image={<PostImage media={preview.image} />} />
      </Link>
    )
  }

  const title = preview?.title || (text && text !== href ? text : bareUrl(url))
  const bare = !preview?.title && title === bareUrl(url)
  return (
    <a className="content-link" href={url.href} target="_blank" rel="noopener noreferrer">
      <Card site={siteName(url)} title={title} description={preview?.description} bare={bare}
        image={<ExternalImage image={preview?.image} />} />
    </a>
  )
}
