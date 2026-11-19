import { plainExcerpt, postTypeLabel } from '../data/feedFormat.js'
import { PhotoTile } from './PostEntry.jsx'
import { State } from './Primitives.jsx'

function FeedInterlude({ id, title, detail, children }) {
  return (
    <aside className="feed-interlude ps-reveal" aria-labelledby={id}>
      <div>
        <h2 className="ps-h2" id={id}>{title}</h2>
        {detail && <p className="feed-interlude__detail ps-muted">{detail}</p>}
      </div>
      <div className="feed-interlude__body">{children}</div>
    </aside>
  )
}

export function MemoryInterlude({ memory }) {
  if (!memory?.items?.length) return null

  return (
    <FeedInterlude
      id="feed-memory-title"
      title="往年今日"
      detail={<time dateTime={memory.date}>{memory.month} 月 {memory.day} 日</time>}
    >
      <ul className="feed-interlude__list">
        {memory.items.map((post) => {
          const media = post.display_media || post.cover_media
          const author = post.author?.nickname || post.author?.username || '一位朋友'
          const title = post.post_type === 'article'
            ? post.title || '没有标题的文章'
            : plainExcerpt(post, 110) || (media ? '一则影像随记' : '没有文字的随记')
          return (
            <li className="feed-interlude__row" key={post.id}>
              <div className="feed-interlude__copy">
                <p className="feed-interlude__meta ps-muted">{post.memory_year} 年 · {postTypeLabel(post)} · {author}</p>
                <h3 className="ps-h3 feed-interlude__preview">{title}</h3>
              </div>
              {media && <PhotoTile media={media} className="feed-interlude__photo" />}
            </li>
          )
        })}
      </ul>
    </FeedInterlude>
  )
}

export function CollectionsInterlude({ items, error, retrying, retry }) {
  if (!items.length && !error) return null

  return (
    <FeedInterlude id="feed-collections-title" title="共同记录" detail="你参与的合集">
      {error ? (
        <div className="feed-interlude__retry">
          <State kind="error">暂时读不到共同记录。</State>
          <button type="button" className="ps-chip" onClick={retry} disabled={retrying}>
            {retrying ? '正在重试…' : '再试一次'}
          </button>
        </div>
      ) : (
        <ul className="feed-interlude__list">
          {items.map((collection) => (
            <li className="feed-interlude__row" key={collection.id}>
              <div className="feed-interlude__copy">
                <h3 className="ps-h3 feed-interlude__preview">{collection.name}</h3>
                {collection.description && <p className="ps-body feed-interlude__preview">{collection.description}</p>}
              </div>
              {collection.cover_media && <PhotoTile media={collection.cover_media} className="feed-interlude__photo" />}
            </li>
          ))}
        </ul>
      )}
    </FeedInterlude>
  )
}
