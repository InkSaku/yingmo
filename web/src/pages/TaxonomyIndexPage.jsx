import { useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Header } from '../app/Shell.jsx'
import { readingListLinkState, restoreReadingPosition, saveReadingPosition, scrollToTop, useFocusAfterPending } from '../app/readingPosition.js'
import { isLongTitle } from '../data/postsStream.js'
import { categoryNameIsLong, formatTocDate } from '../data/taxonomy.js'
import { useImage } from '../data/useImage.js'
import { useTaxonomyIndex } from '../data/useTaxonomy.js'
import { publicImagePath } from '../media/PublicImage.jsx'
import { BrowseIndexTabs } from '../ui/BrowseIndexTabs.jsx'
import { FolioMark } from '../ui/FolioMark.jsx'
import { Soft } from '../ui/Soft.jsx'
import { useArrival } from '../ui/useArrival.js'
import '../styles/categories.css'

function ChapterPhoto({ post, onOpen, linkState }) {
  const { photo } = post
  const path = photo.thumbnail_path || publicImagePath(photo)
  const image = useImage(path)
  const [decoded, setDecoded] = useState(null)
  const url = image?.url
  const ready = Boolean(url && decoded?.url === url && decoded.ready)
  if (!path || image?.failed || (url && decoded?.url === url && !decoded.ready)) return null

  const title = post.title || '没有标题的文章'
  return (
    <figure className="category-index-plate" data-ready={ready || undefined}>
      <Link className="latent" data-ready={ready || undefined} to={post.url} state={linkState} aria-label={`阅读《${title}》`} data-category-entry={`post-${post.id}`} onClick={onOpen}>
        <img
          src={url}
          alt={photo.alt_text || ''}
          width={photo.width || undefined}
          height={photo.height || undefined}
          decoding="async"
          data-ready={ready || undefined}
          data-fresh={ready && !image.cached ? '' : undefined}
          onLoad={() => setDecoded({ url, ready: true })}
          onError={() => setDecoded({ url, ready: false })}
        />
      </Link>
      <figcaption>{photo.caption || title}</figcaption>
    </figure>
  )
}

function CategoryChapter({ category, index, onOpen, linkState }) {
  const path = `/categories/${encodeURIComponent(category.slug)}`
  const count = Number(category.visible_post_count) || 0
  const recent = category.recent_posts ?? []
  const photoPost = recent.find((post) => post.photo)
  const titleId = `category-title-${category.id}`

  return (
    <li className="category-index-chapter">
      <span className="category-index-number" aria-hidden="true">{String(index + 1).padStart(2, '0')}<span>/</span></span>
      <section className="category-index-chapter-copy" aria-labelledby={titleId}>
        <header className="category-index-chapter-head">
          <h2 id={titleId} className="category-index-name" data-long={categoryNameIsLong(category.name) || undefined}>
            <Link to={path} state={linkState} data-category-entry={`category-${category.id}`} onClick={onOpen}>{category.name}</Link>
          </h2>
          <span className="category-index-count">{count} 篇</span>
        </header>
        {category.description && <p className="category-index-description">{category.description}</p>}
        {recent.length > 0 && (
          <ul className="category-index-articles" role="list" aria-label={`${category.name}最近的文章`}>
            {recent.map((post) => {
              const title = post.title || '没有标题的文章'
              const date = formatTocDate(post.published_at)
              return (
                <li key={post.id}>
                  <Link className="category-index-article" to={post.url} state={linkState} data-category-entry={`post-${post.id}`} onClick={onOpen}>
                    <span className="category-index-article-title" data-long={isLongTitle(title) || undefined}>{title}</span>
                    {date && <time className="category-index-date" dateTime={post.published_at}>{date}</time>}
                  </Link>
                </li>
              )
            })}
          </ul>
        )}
        {count > recent.length && (
          <Link className="category-index-all" to={path} state={linkState} data-category-entry={`all-${category.id}`} onClick={onOpen}
            aria-label={`查看${category.name}的全部 ${count} 篇文章`}>
            全部 {count} 篇 <span aria-hidden="true">→</span>
          </Link>
        )}
      </section>
      {photoPost && <ChapterPhoto key={photoPost.photo.public_id} post={photoPost} onOpen={onOpen} linkState={linkState} />}
    </li>
  )
}

function CategoryIndexState({ error, onRetry }) {
  return (
    <section className="category-index-state">
      <span className="category-index-state-number" aria-hidden="true">{error ? (error.status || '—') : '0'}</span>
      <h2>{error ? <span role="alert">分类没加载出来</span> : '还没有分类'}</h2>
      {error
        ? <button className="category-index-action" type="button" onClick={onRetry}>重试</button>
        : <Link className="category-index-action" to="/posts">查看文章 <span aria-hidden="true">→</span></Link>}
      <FolioMark />
    </section>
  )
}

const WAITING_CHAPTERS = [[4, [14, 10, 17]], [5, [11, 16]]]

// 分类在路上（D-117、D-201）：序号先到位，章名和最近几篇虚着排在各自的行上。
function CategoryIndexSkeleton() {
  return (
    <div className="wait-skel category-index-chapters" aria-hidden="true">
      {WAITING_CHAPTERS.map(([name, articles], chapter) => (
        <div key={chapter} className="category-index-chapter">
          <span className="category-index-number">{String(chapter + 1).padStart(2, '0')}<span>/</span></span>
          <div className="category-index-chapter-copy">
            <div className="category-index-chapter-head"><p className="category-index-name"><Soft chars={name} turn={chapter * 3} /></p></div>
            <ul className="category-index-articles">
              {articles.map((chars, index) => (
                <li key={index} className="category-index-article">
                  <span className="category-index-article-title"><Soft chars={chars} turn={chapter * 3 + index + 1} /></span>
                  <span className="category-index-date"><Soft chars={2} turn={chapter * 3 + index + 1} /></span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      ))}
    </div>
  )
}

export default function CategoryIndexPage() {
  const titleRef = useRef(null)
  const listRef = useRef(null)
  const pendingReturn = useRef(window.history.state?.yingmoCategories)
  const { items, loading, error, retry } = useTaxonomyIndex('categories', { retain: true })
  const arrived = useArrival(loading)
  const rememberRetry = useFocusAfterPending(loading, titleRef)
  const linkState = readingListLinkState('/categories')

  useLayoutEffect(() => {
    if (!pendingReturn.current) window.scrollTo({ top: 0, behavior: 'instant' })
  }, [])

  useLayoutEffect(() => {
    if (!pendingReturn.current || loading || error) return
    const { key, offset } = pendingReturn.current
    pendingReturn.current = null
    const entry = listRef.current?.querySelector(`[data-category-entry="${CSS.escape(key)}"]`)
    if (entry) restoreReadingPosition(entry, offset)
    else titleRef.current?.focus({ preventScroll: true })
  }, [loading, error])

  function rememberEntry(event) {
    const key = event.currentTarget.dataset.categoryEntry
    // 照片和篇名通向同一篇，返回时定位到篇名，图片加载状态不会影响回焦。
    const entry = listRef.current?.querySelector(`[data-category-entry="${CSS.escape(key)}"]`)
    saveReadingPosition(event, 'yingmoCategories', { key, offset: (entry || event.currentTarget).getBoundingClientRect().top })
  }

  function retryIndex(event) {
    pendingReturn.current = null
    rememberRetry(event)
    retry()
  }

  function backToTop() {
    scrollToTop(titleRef.current)
  }

  return (
    <div className="categories-reading">
      <Header navigation />
      <main className="category-index" id="main" tabIndex={-1} aria-busy={loading || undefined}
        data-arrival={arrived || undefined}>
        <header className="category-index-masthead">
          <h1 ref={titleRef} tabIndex={-1}>分类</h1>
          <BrowseIndexTabs active="categories" className="category-index-tabs" />
        </header>
        {loading && <p className="ps-sr-only" role="status">正在加载分类…</p>}
        {loading && <CategoryIndexSkeleton />}
        {!loading && (error || !items.length) && (
          <CategoryIndexState error={error} onRetry={retryIndex} />
        )}
        {!loading && !error && items.length > 0 && (
          <>
            <ol className="category-index-chapters" ref={listRef} role="list" aria-label="分类目录">
              {items.map((category, index) => (
                <CategoryChapter key={category.id} category={category} index={index} onOpen={rememberEntry} linkState={linkState} />
              ))}
            </ol>
            <footer className="category-index-footer">
              <span>日期按北京时间</span>
              <button type="button" onClick={backToTop}><span aria-hidden="true">↑</span> 回到顶部</button>
              <FolioMark />
            </footer>
          </>
        )}
      </main>
    </div>
  )
}
