import { useId } from 'react'
import { Link } from 'react-router-dom'
import { PublicImage } from '../media/PublicImage.jsx'
import { dateLabel } from '../data/feedFormat.js'

export function PostEntry({ post, onOpen }) {
  const { title, published_at: publishedAt, content_excerpt: excerpt, cover_media: cover } = post
  const titleId = useId()
  const coverClass = cover?.is_illustration ? 'latest-entry-cover latest-entry-illustration' : 'latest-entry-cover'

  return (
    <Link className="latest-entry" to={post.url} aria-labelledby={titleId} data-post-id={post.id} onClick={onOpen}>
      <time className="latest-entry-date" dateTime={publishedAt}>{dateLabel(publishedAt)}</time>
      <div className="latest-entry-body">
        <div className="latest-entry-copy">
          <h3 className="ps-h3" id={titleId}>{title || '没有标题的文章'}</h3>
          {excerpt && <p className="latest-entry-excerpt">{excerpt}</p>}
        </div>
        {cover && <PublicImage media={cover} thumbnailOnly className={coverClass} />}
      </div>
    </Link>
  )
}
