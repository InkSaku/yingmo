import { useId } from 'react'
import { Link } from 'react-router-dom'
import { continuationAfterLabel, continuationGapLabel, continuationLabel } from '../data/continuations.js'
import { chineseMonthDayLabel, cleanPlainExcerpt, dateLabel } from '../data/feedFormat.js'
import { isLongTitle } from '../data/postsStream.js'
import { PublicImage } from '../media/PublicImage.jsx'
import '../styles/continuation.css'

export function ContinuationSource({ post, preview = false }) {
  const source = post?.continuation?.source
  if (!source) return null

  if (source.state !== 'available') {
    return (
      <aside className="continuation-source" aria-label="接着写的原文章">
        <div className="continuation-quote is-unavailable">
          <p>接着写的原文章已不在。</p>
        </div>
      </aside>
    )
  }

  const gap = continuationGapLabel(source.published_at, post.published_at)
  const title = continuationLabel(source)
  const excerpt = cleanPlainExcerpt(source.content_excerpt)
  const showExcerpt = Boolean(excerpt && (source.title?.trim() || excerpt !== title))
  const minutes = typeof source.reading_minutes === 'number' ? source.reading_minutes : null
  const categoryName = source.category?.name || ''
  const photo = source.photo || null
  const dateText = source.published_at ? chineseMonthDayLabel(source.published_at) : ''
  const interactive = !preview && Boolean(source.url)

  const content = (
    <>
      <div className="continuation-quote-head">
        <span className="continuation-quote-relation">
          <span>接着写</span>
          {gap && (
            <>
              <span className="continuation-quote-sep" aria-hidden="true">·</span>
              <span className="continuation-quote-gap">{gap}</span>
            </>
          )}
        </span>
        <span className="continuation-quote-action">
          <span>{interactive ? '读原篇' : '原篇'}</span>
          {interactive && <span className="continuation-quote-arrow" aria-hidden="true">↗</span>}
        </span>
      </div>

      <div className="continuation-quote-body" data-has-photo={photo ? 'true' : undefined}>
        <div className="continuation-quote-copy">
          <p className="continuation-quote-title" data-long={isLongTitle(title) || undefined}>
            {title}
          </p>
          {showExcerpt && <p className="continuation-quote-excerpt">{excerpt}</p>}
          {(dateText || categoryName || minutes !== null) && (
            <p className="continuation-quote-meta">
              {categoryName && (
                <>
                  <span>{categoryName}</span>
                  {(dateText || minutes !== null) && <span className="continuation-quote-sep" aria-hidden="true">·</span>}
                </>
              )}
              {dateText && <time dateTime={source.published_at}>{dateText}</time>}
              {dateText && minutes !== null && <span className="continuation-quote-sep" aria-hidden="true">·</span>}
              {minutes !== null && (
                <span className="continuation-quote-minutes">
                  {minutes > 0 ? <>约 <span>{minutes}</span> 分钟阅读</> : '少于 1 分钟阅读'}
                </span>
              )}
            </p>
          )}
        </div>

        {photo && (
          <span className="continuation-quote-photo" aria-hidden="true">
            <PublicImage media={photo} alt="" />
          </span>
        )}
      </div>
    </>
  )

  return (
    <aside className="continuation-source" aria-label="接着写的原文章">
      {interactive ? (
        <Link className="continuation-quote" to={source.url}>
          {content}
        </Link>
      ) : (
        <div className="continuation-quote is-preview">
          {content}
        </div>
      )}
    </aside>
  )
}

export function ContinuationLater({ post }) {
  const titleId = useId()
  const items = post?.continuation?.later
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
