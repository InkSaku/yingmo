import { useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Header } from '../app/Shell.jsx'
import { restoreReadingPosition, saveReadingPosition } from '../app/readingPosition.js'
import { groupByMonth } from '../data/feedFormat.js'
import { useLatest } from '../data/useLatest.js'
import { useNotes } from '../data/useNotes.js'
import { useReveal, useSettle } from '../motion/usePaperMotion.js'
import { RecentNotes } from '../ui/NoteEntries.jsx'
import { PaginationButton } from '../ui/PaginationButton.jsx'
import { FeaturedPostCard, PostEntry } from '../ui/PostEntry.jsx'
import { InkDropSticker, State } from '../ui/Primitives.jsx'
import { SiteFooter } from '../ui/SiteFooter.jsx'
import '../styles/posts.css'

/**
 * Pair consecutive archive posts into alternating 7/5 and 5/7 Swiss columns,
 * promoting a trailing odd item into a full 12-column spread.
 */
function buildSpreadItems(items) {
  const layout = []
  for (let i = 0; i < items.length; i += 2) {
    const row = i / 2
    if (i === items.length - 1) {
      layout.push({ post: items[i], span: 12, position: 'solo' })
    } else {
      const [leftSpan, rightSpan] = row % 2 === 0 ? [7, 5] : [5, 7]
      layout.push({ post: items[i], span: leftSpan, position: 'left' })
      layout.push({ post: items[i + 1], span: rightSpan, position: 'right' })
    }
  }
  return layout
}

export default function PostsPage() {
  const root = useRef(null)
  const list = useRef(null)
  const title = useRef(null)
  const [returnPosition] = useState(() => window.history.state?.yingmoPosts)
  const restorePending = useRef(Boolean(returnPosition))
  const latest = useLatest(returnPosition?.count ?? 7)
  const notes = useNotes(3)
  const { posts, loading, error } = latest

  useSettle(root)
  useReveal(root)

  useLayoutEffect(() => {
    if (!returnPosition) window.scrollTo({ top: 0, behavior: 'instant' })
  }, [returnPosition])

  useLayoutEffect(() => {
    if (!restorePending.current || loading || error || notes.loading) return
    restorePending.current = false
    const entry = root.current?.querySelector(`[data-post-id="${returnPosition.postId}"]`)
    if (entry) restoreReadingPosition(entry, returnPosition.offset)
    else title.current?.focus({ preventScroll: true })
  }, [returnPosition, loading, error, notes.loading])

  function rememberPost(event) {
    const entry = event.currentTarget
    saveReadingPosition(event, 'yingmoPosts', {
      postId: entry.dataset.postId,
      offset: entry.getBoundingClientRect().top,
      count: posts.length,
    })
  }

  const [featured, ...archive] = posts
  const monthGroups = groupByMonth(archive)

  return (
    <div className="paper" ref={root}>
      <Header navigation />
      <main className="ps-container posts-page" id="main" tabIndex={-1}>
        <header className="posts-hero">
          <h1 ref={title} tabIndex={-1} className="ps-page-title posts-hero-title">
            <span className="posts-title-top">
              <span>文章</span>
              <InkDropSticker className="posts-sticker" tilt="7.5deg" />
            </span>
            <span className="ps-line-mask posts-title-mask">
              <span className="posts-title-bottom ps-rise">最近写完的</span>
            </span>
          </h1>
          <div className="posts-intro-bar">
            <p>拆过的原理、踩过的坑，和静下心写清楚的过程。</p>
            <nav className="posts-intro-links" aria-label="按主题查找">
              <Link to="/categories">按分类</Link>
              <span aria-hidden="true">·</span>
              <Link to="/tags">按标签</Link>
              <span aria-hidden="true">·</span>
              <Link to="/archive">按年月 →</Link>
            </nav>
          </div>
        </header>

        <div className="posts-content" ref={list}>
          {featured && (
            <section className="posts-featured-section" aria-label="最新一篇">
              <FeaturedPostCard post={featured} onOpen={rememberPost} />
            </section>
          )}

          <RecentNotes page={notes} />

          {monthGroups.length > 0 && (
            <section className="posts-archive-section" aria-labelledby="posts-archive-heading">
              <div className="ps-rule-head posts-archive-head">
                <h2 className="ps-eyebrow" id="posts-archive-heading">往期文章</h2>
              </div>
              <div className="posts-archive-months">
                {monthGroups.map((group) => (
                  <section className="posts-month-group" key={group.key} aria-label={group.label}>
                    <div className="posts-month-head">
                      <p className="posts-month-label">{group.label}</p>
                      <span className="posts-month-rule" aria-hidden="true" />
                    </div>
                    <div className="posts-spread">
                      {buildSpreadItems(group.items).map(({ post, span, position }) => (
                        <PostEntry
                          key={post.id}
                          post={post}
                          span={span}
                          position={position}
                          groupedByMonth
                          onOpen={rememberPost}
                        />
                      ))}
                    </div>
                  </section>
                ))}
              </div>
            </section>
          )}

          {loading && !posts.length && (
            <p className="ps-body ps-muted posts-status" role="status">正在翻找文章…</p>
          )}
          {!loading && !error && posts.length === 0 && (
            <div className="posts-status"><State>还没有写完的文章。</State></div>
          )}
          {error && (
            <div className="posts-status"><State kind="error">文章加载失败。{error.message}</State></div>
          )}

          <PaginationButton
            page={latest}
            count={posts.length}
            areaRef={list}
            entrySelector="[data-post-id]"
            titleRef={title}
            className="posts-more"
          />
        </div>

        <SiteFooter />
      </main>
    </div>
  )
}
