import { PublicImage } from '../media/PublicImage.jsx'
import '../styles/post-entry.css'
import { audienceLabel, clockLabel, dateLabel, dayLabel, photoShape, plainExcerpt, postTime, postTypeLabel } from '../data/feedFormat.js'

export function Avatar({ user, size = 34 }) {
  const name = user?.nickname || user?.username || '?'
  return (
    <span className="avatar" style={{ '--avatar': `${size}px` }} aria-hidden="true">
      {user?.avatar_media
        ? <PublicImage media={user.avatar_media} alt="" />
        : <span className="avatar__initial">{Array.from(name)[0]}</span>}
    </span>
  )
}

export function PhotoTile({ media, count = 1, eager = false, className = '' }) {
  const { shape, ratio } = photoShape(media)
  return (
    <figure className={`photo-tile photo-tile--${shape} ${className}`} style={{ '--ratio': ratio }}>
      <PublicImage media={media} eager={eager} />
      {count > 1 && <figcaption className="ps-glass-tag">共 {count} 张</figcaption>}
    </figure>
  )
}

function Byline({ post, withDay = false }) {
  const time = postTime(post)
  const name = post.author?.nickname || post.author?.username || '一位朋友'
  return (
    <div className="byline">
      <Avatar user={post.author} />
      <div className="byline__text">
        <span className="byline__name">{name}</span>
        <span className="byline__time">
          <time dateTime={time || undefined}>{withDay ? `${dayLabel(time)} ${clockLabel(time)}` : clockLabel(time)}</time>
        </span>
      </div>
    </div>
  )
}

function Place({ post }) {
  const bits = [post.location, post.mood].filter(Boolean)
  return bits.length ? <span className="entry__place">{bits.join(' · ')}</span> : null
}

export function PostEntry({ post }) {
  const { title, published_at: publishedAt, content_excerpt: excerpt, cover_media: cover } = post

  return (
    <article className="latest-entry">
      <time className="latest-entry-date" dateTime={publishedAt}>{dateLabel(publishedAt)}</time>
      <div className="latest-entry-body">
        <div className="latest-entry-copy">
          <h3 className="ps-h3">{title || '没有标题的文章'}</h3>
          {excerpt && <p className="latest-entry-excerpt">{excerpt}</p>}
        </div>
        {cover && <PublicImage media={cover} thumbnailOnly className="latest-entry-cover" />}
      </div>
    </article>
  )
}

// 主推：7/5 的大卡，放在首屏随记胶囊下面
export function FeaturePost({ post }) {
  const article = post.post_type === 'article'
  const media = post.display_media || post.cover_media
  const text = plainExcerpt(post, article ? 140 : 200)
  return (
    <article className={`ps-feature-card feature ${media ? '' : 'feature--text'}`}>
      {media && (
        <div className="feature__media">
          <PhotoTile media={media} count={post.visual_count || 1} eager className="photo-tile--fill" />
        </div>
      )}
      <div className="feature__copy">
        <p className="entry__kicker">{postTypeLabel(post)} · {audienceLabel(post)}</p>
        {article
          ? <h2 className="feature__title" title={post.title}>{post.title || '没有标题的文章'}</h2>
          : <p className="feature__note">{text || '（这条随记没有文字）'}</p>}
        {article && text && <p className="ps-body feature__excerpt">{text}</p>}
        <Byline post={post} withDay />
        <Place post={post} />
      </div>
    </article>
  )
}
