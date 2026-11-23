import { useId } from 'react'
import { Link } from 'react-router-dom'
import { continuationAfterLabel, continuationGapLabel, continuationLabel } from '../data/continuations.js'
import { dateLabel } from '../data/feedFormat.js'

export function ContinuationKicker({ post }) {
  const source = post.continuation?.source
  if (!source) return null
  if (source.state !== 'available') {
    return <p className="continuation-kicker is-unavailable">接着写的文章已不在</p>
  }
  const gap = continuationGapLabel(source.published_at, post.published_at)
  return (
    <p className="continuation-kicker">
      <Link to={source.url}>
        <span className="continuation-kicker-mark" aria-hidden="true">↳</span>
        <span>{gap ? `${gap}，` : ''}接着《{continuationLabel(source)}》写</span>
      </Link>
    </p>
  )
}

export function ContinuationSource({ post }) {
  const source = post.continuation?.source
  if (!source) return null
  if (source.state !== 'available') {
    return (
      <aside className="continuation-source is-unavailable" aria-label="这篇接着写的文章">
        <p>原文章已不在。</p>
      </aside>
    )
  }
  const gap = continuationGapLabel(source.published_at, post.published_at)
  const excerpt = source.content_excerpt?.trim() || ''
  return (
    <aside className="continuation-source" aria-label="这篇接着写的文章">
      <Link to={source.url}>
        <span className="continuation-source-head">
          <span>接着写的是</span>
          {gap && <span>{gap}</span>}
        </span>
        <strong className="continuation-source-title">{continuationLabel(source)}</strong>
        {excerpt && <p className="continuation-source-excerpt">{excerpt}</p>}
        <small className="continuation-source-date">{dateLabel(source.published_at)}</small>
      </Link>
    </aside>
  )
}

export function ContinuationLater({ post }) {
  const titleId = useId()
  const items = post.continuation?.later
  if (!items?.length) return null
  return (
    <section className="continuation-later" aria-labelledby={titleId}>
      <div className="ps-rule-head continuation-later-head">
        <h2 className="ps-eyebrow" id={titleId}>后来接着写的 · 共 {items.length} 篇</h2>
      </div>
      <ol className="continuation-later-list">
        {items.map((item) => (
          <li key={item.id}>
            <Link to={item.url}>
              <small>{continuationAfterLabel(post.published_at, item.published_at) || dateLabel(item.published_at)}</small>
              <span>{continuationLabel(item)}</span>
              <span className="continuation-later-arrow" aria-hidden="true">→</span>
            </Link>
          </li>
        ))}
      </ol>
    </section>
  )
}

// 列表卡本身已是整卡链接，此处只放纯文本引语行，避免嵌套链接。
export function ContinuationCardLine({ post }) {
  const source = post.continues
  if (source?.state !== 'available') return null
  const gap = continuationGapLabel(source.published_at, post.published_at)
  return (
    <p className="posts-entry-continuation">
      <span aria-hidden="true">↳</span>
      <span>接着《{continuationLabel(source)}》写{gap ? ` · ${gap}` : ''}</span>
    </p>
  )
}
