import { Fragment, useEffect, useRef } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../app/auth/use-auth.js'
import { WRITE_EVENT } from '../app/Shell.jsx'
import { useHomeCollections } from '../data/useHomeCollections.js'
import { useHomeFeed } from '../data/useHomeFeed.js'
import { dayDetail, dayLabel, groupByDay, todayLine } from '../data/feedFormat.js'
import { useReveal, useSettle } from '../motion/usePaperMotion.js'
import { CollectionsInterlude, MemoryInterlude } from '../ui/FeedInterludes.jsx'
import { FeaturePost, PostEntry } from '../ui/PostEntry.jsx'
import { NotebookSticker, State } from '../ui/Primitives.jsx'
import { WriteCapsule } from '../ui/WriteCapsule.jsx'

/*
 * 首页 /home（ROADMAP S1「首页的阅读部分」，三问见 ROADMAP）
 * 唯一任务：读到朋友的近况，并随手写下一笔。
 * 首屏三样：锁排「朋友的 / 近况」+ 主推一条、随记胶囊（S2 接通）、时间流。
 * 其余：往年今日与共同合集作为时间流插页；置顶 P1；新成员的「第一封信」以后替代主推。
 */

const FILTERS = [
  { value: 'all', label: '全部' },
  { value: 'note', label: '随记' },
  { value: 'article', label: '文章' },
]

// 主推：第一页里最先出现的带图记录（文章优先），没有图就用第一篇文章
function pickFeature(items) {
  if (items.length < 3) return null
  const withMedia = (item) => item.display_media || item.cover_media
  return items.find((item) => item.post_type === 'article' && withMedia(item))
    || items.find(withMedia)
    || items.find((item) => item.post_type === 'article')
    || null
}

function Feed({ type }) {
  const feed = useHomeFeed(type)
  const showInterludes = type === 'all'
  const collections = useHomeCollections(showInterludes)

  if (feed.status === 'loading') {
    return <div className="feed-status" role="status"><p className="ps-muted">正在读取朋友的近况…</p></div>
  }
  if (feed.status === 'error') {
    return (
      <div className="feed-status">
        <State kind="error">{feed.error?.message || '暂时读不到朋友的近况。'}</State>
        <button type="button" className="ps-chip" onClick={feed.retry}>再试一次</button>
      </div>
    )
  }
  const memory = showInterludes && <MemoryInterlude memory={feed.memoryInterlude} />
  const shared = showInterludes && <CollectionsInterlude {...collections} />

  if (!feed.items.length) {
    return (
      <>
        <div className="feed-empty">
          <p className="feed-empty__title">这里还很安静。</p>
          <p className="ps-body">
            {type === 'all' ? '朋友们还没写下近况。可以先写一句，等他们来读。' : `还没有${type === 'note' ? '随记' : '文章'}。换到「全部」看看。`}
          </p>
        </div>
        {memory}
        {shared}
      </>
    )
  }

  // 主推与插页的位置跟着第一页，往前翻时仍留在原处。
  const feature = pickFeature(feed.items.slice(0, feed.firstPageCount))
  const rest = feature ? feed.items.filter((item) => item.id !== feature.id) : feed.items
  const days = groupByDay(rest)
  const memoryAnchor = rest[Math.min(rest.length, 3) - 1]?.id
  const collectionsAnchor = rest[Math.min(rest.length, 6) - 1]?.id

  return (
    <>
      {feature && (
        <section className="home-feature ps-reveal" aria-label="主推">
          <FeaturePost post={feature} />
        </section>
      )}
      {days.map((day) => (
        <section className="day" key={day.key} aria-labelledby={`day-${day.key}`}>
          <div className="ps-rule-head day__head">
            <h2 className="day__label" id={`day-${day.key}`}>{dayLabel(day.time)}</h2>
            <span className="ps-muted day__detail">{dayDetail(day.time)}</span>
          </div>
          {day.items.map((post) => (
            <Fragment key={post.id}>
              <PostEntry post={post} />
              {post.id === memoryAnchor && memory}
              {post.id === collectionsAnchor && shared}
            </Fragment>
          ))}
        </section>
      ))}
      <div className="feed-more">
        {feed.hasMore && (
          <button type="button" className="ps-pill" onClick={feed.loadMore} disabled={feed.more === 'loading'}>
            <span>{feed.more === 'loading' ? '正在往前翻…' : '往前再翻翻'}</span>
            <span className="ps-arrow" aria-hidden="true">↓</span>
          </button>
        )}
        {feed.more === 'error' && <State kind="error">{feed.moreError?.message || '没有翻成功，再试一次。'}</State>}
        {!feed.hasMore && <p className="ps-muted">到底了。再往前，就是还没写下的日子。</p>}
      </div>
    </>
  )
}

export function HomePage() {
  const { user } = useAuth()
  const page = useRef(null)
  const capsule = useRef(null)
  const [params, setParams] = useSearchParams()
  const { state } = useLocation()
  const navigate = useNavigate()
  const type = FILTERS.some((f) => f.value === params.get('type')) ? params.get('type') : 'all'
  useSettle(page)
  useReveal(page)

  // 悬浮的「写一笔」：滚回首屏并打开随记胶囊；从别的页面带着 write 过来也一样
  useEffect(() => {
    const open = () => capsule.current?.open()
    window.addEventListener(WRITE_EVENT, open)
    return () => window.removeEventListener(WRITE_EVENT, open)
  }, [])
  useEffect(() => {
    if (!state?.write) return
    capsule.current?.open()
    navigate('.', { replace: true, state: null })
  }, [state, navigate])

  function choose(value) {
    setParams(value === 'all' ? {} : { type: value }, { replace: true })
  }

  const name = user.nickname || user.username

  return (
    <main className="home ps-container" id="main" tabIndex={-1} ref={page}>
      <div className="ps-hero-lockup home-lockup">
        <div className="ps-hero-top">
          <h1 className="ps-page-title" aria-label="朋友的近况">朋友的</h1>
          <NotebookSticker tilt="7deg" />
        </div>
        <div className="ps-hero-bottom">
          <p className="ps-hero-sub ps-fade-up">{name}，今天是{todayLine()}。这是朋友们最近写下的事。</p>
          <div className="ps-line-mask home-lockup__mask" aria-hidden="true">
            <span className="ps-page-title ps-rise">近况</span>
          </div>
        </div>
      </div>

      <div className="ps-rule-head home-tools">
        <WriteCapsule ref={capsule} />
        <div className="ps-tabs" role="group" aria-label="内容类型">
          {FILTERS.map((f) => (
            <button key={f.value} type="button" className="ps-tab" aria-pressed={type === f.value} onClick={() => choose(f.value)}>
              {f.label}
            </button>
          ))}
        </div>
      </div>

      <Feed key={`${user.id}:${type}`} type={type} />
    </main>
  )
}
