import { useId } from 'react'
import { Link } from 'react-router-dom'
import { dateLabel, dayNumber, dayOfMonthLabel } from '../data/feedFormat.js'
import { PublicImage } from '../media/PublicImage.jsx'
import { ContinuationCardLine } from './ContinuationViews.jsx'
import { InkArrow } from './InkArrow.jsx'

function readingMinutesLabel(minutes) {
  if (!Number.isFinite(minutes) || minutes < 0) return ''
  return minutes > 0 ? `约 ${minutes} 分钟` : '少于 1 分钟'
}

/**
 * Clean raw markdown-derived excerpts for compact editorial card display.
 */
function formatPostExcerpt(raw) {
  if (!raw) return ''
  return String(raw)
    .replace(/[（(]\s*https?:\/\/[^）)\s]+\s*[）)]/g, '')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/\s*\n+\s*/g, ' ')
    .replace(/[ \t]{2,}/g, ' ')
    .trim()
    .replace(/[。.]\.{1,}$|\.{2,}$/, '…')
    .replace(/。…$/, '…')
}

function FeaturedKicker({ publishedAt, reading, categoryName }) {
  return (
    <p className="posts-card-kicker">
      <span className="wood-stamp-tag is-accent">最新</span>
      <time dateTime={publishedAt}>{dateLabel(publishedAt)}</time>
      {reading && <span aria-hidden="true">·</span>}
      {reading && <span>{reading}</span>}
      {categoryName && <span aria-hidden="true">·</span>}
      {categoryName && <span>{categoryName}</span>}
    </p>
  )
}

function FeaturedCue() {
  return (
    <span className="wood-cta posts-read-cue">
      <span>读这一篇</span>
      <span className="wood-cta-arrow" aria-hidden="true"><InkArrow size={16} /></span>
    </span>
  )
}

export function FeaturedPostCard({ post, onOpen }) {
  const {
    title,
    published_at: publishedAt,
    reading_minutes: minutes,
    content_excerpt: excerpt,
    cover_media: cover,
  } = post
  const titleId = useId()
  const reading = readingMinutesLabel(minutes)
  const illustration = cover?.is_illustration === true
  const cleanExcerpt = formatPostExcerpt(excerpt)
  const displayTitle = title || '没有标题的文章'

  return (
    <Link
      className="ps-feature-card posts-featured ps-reveal"
      to={post.url}
      aria-labelledby={titleId}
      data-post-id={post.id}
      data-no-cover={!cover || undefined}
      onClick={onOpen}
    >
      {cover ? (
        <>
          <div className="posts-featured-art" data-illustration={illustration || undefined}>
            <PublicImage media={cover} eager alt={cover.alt_text || title || '文章封面'} />
          </div>
          <div className="posts-featured-meta">
            <FeaturedKicker publishedAt={publishedAt} reading={reading} categoryName={post.category?.name} />
            <h2 id={titleId} data-long={(title?.length ?? 0) > 40 || undefined}>{displayTitle}</h2>
            <ContinuationCardLine post={post} />
            {cleanExcerpt && <p className="posts-featured-excerpt">{cleanExcerpt}</p>}
            <FeaturedCue />
          </div>
        </>
      ) : (
        <>
          <div className="posts-featured-lead">
            <FeaturedKicker publishedAt={publishedAt} reading={reading} categoryName={post.category?.name} />
            <h2 id={titleId} data-long={(title?.length ?? 0) > 36 || undefined}>{displayTitle}</h2>
            <ContinuationCardLine post={post} />
          </div>
          <div className="posts-featured-aside">
            {cleanExcerpt && <p className="posts-featured-excerpt">{cleanExcerpt}</p>}
            <FeaturedCue />
          </div>
        </>
      )}
    </Link>
  )
}

export function PostEntry({ post, onOpen, span = 6, position = 'solo', groupedByMonth = false }) {
  const {
    title,
    published_at: publishedAt,
    reading_minutes: minutes,
    content_excerpt: excerpt,
    cover_media: cover,
  } = post
  const titleId = useId()
  const reading = readingMinutesLabel(minutes)
  const illustration = cover?.is_illustration === true
  const kind = illustration ? 'illustration' : cover ? 'photo' : 'text'
  const isWide = span === 12
  const isLongTitle = (title?.length ?? 0) >= 34
  const cleanExcerpt = formatPostExcerpt(excerpt)
  const displayDate = groupedByMonth ? dayOfMonthLabel(publishedAt) : dateLabel(publishedAt)
  const folioDay = groupedByMonth ? dayNumber(publishedAt) : ''
  const displayTitle = title || '没有标题的文章'

  const metaRow = (
    <div className="posts-card-meta">
      <span className="posts-card-meta-info">
        <time dateTime={publishedAt}>{displayDate}</time>
        {reading && <span aria-hidden="true">·</span>}
        {reading && <span>{reading}</span>}
        {post.category?.name && <span aria-hidden="true">·</span>}
        {post.category?.name && <span>{post.category.name}</span>}
      </span>
      <span className="posts-card-arrow" aria-hidden="true">→</span>
    </div>
  )

  const titleEl = (
    <h3 className="posts-card-title" id={titleId} data-long={isLongTitle || undefined}>
      {displayTitle}
    </h3>
  )

  return (
    <Link
      className="posts-card ps-reveal"
      to={post.url}
      aria-labelledby={titleId}
      data-post-id={post.id}
      data-kind={kind}
      data-span={span}
      data-pos={position}
      data-wide={isWide || undefined}
      onClick={onOpen}
    >
      {cover ? (
        <>
          <div className="posts-card-art" data-illustration={illustration || undefined}>
            <PublicImage media={cover} alt={cover.alt_text || ''} />
          </div>
          <div className="posts-card-body">
            {metaRow}
            {titleEl}
            <ContinuationCardLine post={post} />
            {cleanExcerpt && <p className="posts-card-excerpt">{cleanExcerpt}</p>}
          </div>
        </>
      ) : isWide ? (
        <>
          <div className="posts-card-lead">
            {metaRow}
            {folioDay && <span className="posts-card-daynum" aria-hidden="true">{folioDay}</span>}
            {titleEl}
            <ContinuationCardLine post={post} />
          </div>
          {cleanExcerpt && (
            <div className="posts-card-aside">
              <p className="posts-card-excerpt">{cleanExcerpt}</p>
            </div>
          )}
        </>
      ) : (
        <div className="posts-card-body">
          <div className="posts-card-lead">
            {metaRow}
            {folioDay && <span className="posts-card-daynum" aria-hidden="true">{folioDay}</span>}
            {titleEl}
            <ContinuationCardLine post={post} />
          </div>
          {cleanExcerpt && <p className="posts-card-excerpt">{cleanExcerpt}</p>}
        </div>
      )}
    </Link>
  )
}
