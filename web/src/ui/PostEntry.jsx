import { PublicImage } from '../media/PublicImage.jsx'
import '../styles/post-entry.css'
import { audienceLabel, clockLabel, dayLabel, photoShape, plainExcerpt, postTime, postTypeLabel } from '../data/feedFormat.js'

/*
 * 时间流的一条记录与主推卡片。真实内容是乱的，这里要同时照顾：
 * 超长标题（最多三行）、没有图、竖图、九张图（只给首图 + 张数）、只有一句话的随记、没有头像的新成员。
 * 文章与随记的详情页在 S1 做；做好之前卡片不做成链接，避免点进去又被弹回首页。
 */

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
  const article = post.post_type === 'article'
  const text = plainExcerpt(post, article ? 160 : 280)
  const media = post.display_media || post.cover_media
  return (
    <article className={`entry entry--${article ? 'article' : 'note'} ps-reveal`}>
      <div className="entry__side">
        <Byline post={post} />
        <Place post={post} />
      </div>
      <div className="entry__main">
        {article && (
          <p className="entry__kicker">
            文章{post.reading_minutes ? ` · 约 ${post.reading_minutes} 分钟读完` : ''}
          </p>
        )}
        {article && <h3 className="entry__title" title={post.title}>{post.title || '没有标题的文章'}</h3>}
        {text && <p className={article ? 'entry__excerpt' : 'entry__note'}>{text}</p>}
        {!article && !text && !media && <p className="entry__note entry__note--empty">（这条随记没有文字）</p>}
        {media && <PhotoTile media={media} count={post.visual_count || 1} />}
        <p className="entry__audience">{audienceLabel(post)}</p>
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
