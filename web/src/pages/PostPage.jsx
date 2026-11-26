import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { Link, Navigate, useLocation, useParams } from 'react-router-dom'
import { Header } from '../app/Shell.jsx'
import { renderMarkdown } from '../content/MarkdownContent.jsx'
import { dateLabel } from '../data/feedFormat.js'
import { usePost } from '../data/usePost.js'
import { useReadingSettings } from '../data/useReadingSettings.js'
import { GalleryPhoto, PhotoGallery } from '../media/PhotoGallery.jsx'
import { useReveal } from '../motion/usePaperMotion.js'
import { ArticleOutline, ReadingProgress, ReadingSettings } from '../ui/ArticleTools.jsx'
import { ContinuationKicker, ContinuationLater, ContinuationSource } from '../ui/ContinuationViews.jsx'
import { InkArrow } from '../ui/InkArrow.jsx'
import { SiteFooter } from '../ui/SiteFooter.jsx'
import { StudioInkMark } from '../ui/StudioInkMarks.jsx'
import { TaxonomyStrip } from '../ui/TaxonomyStrip.jsx'
import { NotFoundPage } from './NotFoundPage.jsx'
import '../styles/article.css'

function OpeningImage({ cover }) {
  const illustration = cover.is_illustration === true
  return (
    <figure className="article-cover ps-reveal" data-illustration={illustration || undefined}
      data-portrait={(!illustration && cover.height > cover.width) || undefined}>
      <div className="article-cover-frame"><GalleryPhoto media={cover} eager /></div>
      {cover.caption && <figcaption>{cover.caption}</figcaption>}
    </figure>
  )
}

function ArticleNeighbor({ post, next }) {
  if (!post) return null
  return (
    <Link className={`article-neighbor${next ? ' article-neighbor-next' : ''}`} to={post.url}>
      <span className="article-neighbor-label">
        {!next && <span className="article-neighbor-arrow" aria-hidden="true"><InkArrow direction="left" size={14} /></span>}
        <span>{next ? '下一篇' : '上一篇'}</span>
        {next && <span className="article-neighbor-arrow" aria-hidden="true"><InkArrow direction="right" size={14} /></span>}
      </span>
      <span className="article-neighbor-title">{post.title || '没有标题的文章'}</span>
    </Link>
  )
}

function Article({ post, title, contentRef }) {
  const root = useRef(null)
  const settings = useReadingSettings()
  useReveal(root)

  const { published_at: publishedAt, reading_minutes: minutes, cover_media: cover } = post
  const summary = typeof post.summary === 'string' ? post.summary.trim() : ''
  const { content, photos } = useMemo(() => renderMarkdown({ html: post.rendered_html, media: post.bound_media, title, cover }),
    [post.rendered_html, post.bound_media, title, cover])
  const place = post.show_location ? [post.location, post.mood].filter(Boolean).join(' · ') : ''

  return (
    <div className="paper" ref={root}>
      <ReadingProgress targetRef={contentRef} />
      <Header navigation />
      <main className="ps-container article-shell" id="main" tabIndex={-1}>
        <PhotoGallery as="article" className="article-page" photos={photos}>
          <header className="ps-narrow article-front settle">
            <Link className="wood-bookmark-link article-back" to="/posts">
              <span className="wood-bookmark-plate" aria-hidden="true">
                <StudioInkMark name="back" size={18} />
              </span>
              <span>返回文章</span>
            </Link>
            <ContinuationKicker post={post} />
            <p className="article-meta">
              <time dateTime={publishedAt}>{dateLabel(publishedAt)}</time>
              <span aria-hidden="true">·</span>
              <span>{minutes > 0 ? `约 ${minutes} 分钟阅读` : '少于 1 分钟'}</span>
              {post.category?.slug && post.category?.name && (
                <>
                  <span aria-hidden="true">·</span>
                  <Link
                    className="article-meta-category"
                    to={`/categories/${encodeURIComponent(post.category.slug)}`}
                  >
                    {post.category.name}
                  </Link>
                </>
              )}
              {place && <span aria-hidden="true">·</span>}
              {place && <span>{place}</span>}
            </p>
            <h1 className="ps-article-title" data-long={title.length > 70 || undefined}>{title}</h1>
          </header>
          {cover && <OpeningImage cover={cover} />}
          <div className="article-reading">
            <ArticleOutline outline={post.outline} />
            <ReadingSettings {...settings} />
            <div ref={contentRef} className="article-text" data-font={settings.font} data-size={settings.size}>
              {summary && <p className="article-lead">{summary}</p>}
              {post.rendered_html !== undefined
                ? <div className="markdown-content">{content}</div>
                : <p className="article-plain-text">{post.body}</p>}
            </div>
            <TaxonomyStrip
              category={post.category}
              tags={post.tags}
              className="article-taxonomy ps-reveal"
              label="本文分类与标签"
            />
            {(post.continuation?.source || post.continuation?.later?.length > 0) && (
              <div className="article-continuations ps-reveal">
                <ContinuationSource post={post} />
                <ContinuationLater post={post} />
              </div>
            )}
            {(post.previous || post.next) && (
              <nav className="article-neighbors ps-reveal" aria-label="相邻文章">
                <ArticleNeighbor post={post.previous} />
                <ArticleNeighbor post={post.next} next />
              </nav>
            )}
          </div>
        </PhotoGallery>
        <SiteFooter />
      </main>
    </div>
  )
}

function findAnchor(content, hash) {
  if (!content || !hash) return null
  let id
  try { id = decodeURIComponent(hash.slice(1)) } catch { return null }
  return Array.from(content.querySelectorAll('[id]')).find((element) => element.id === id)
}

export default function PostPage() {
  const { slug } = useParams()
  const { search, hash, key } = useLocation()
  const { post, error, loading, retry } = usePost(slug)
  const contentRef = useRef(null)
  const previousLocation = useRef(null)
  const title = post ? post.title || '没有标题的文章' : ''
  const missing = error?.status === 404

  useEffect(() => {
    const label = missing ? '页面不存在' : (title || '文章')
    document.title = label ? `${label} · 映墨` : '映墨'
  }, [missing, title])

  useLayoutEffect(() => {
    const previous = previousLocation.current
    previousLocation.current = { slug, hash, post }
    const target = findAnchor(contentRef.current, hash)

    if (target) {
      const heading = target.closest('h1, h2, h3, h4, h5, h6') || target
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      const sameArticle = previous?.slug === slug && previous?.post === post
      heading.focus({ preventScroll: true })
      heading.scrollIntoView({ block: 'start', behavior: sameArticle && !reduce ? 'smooth' : 'instant' })
    } else if (previous?.slug !== slug || (previous?.hash && !hash)) {
      window.scrollTo({ top: 0, behavior: 'instant' })
    }
  }, [slug, hash, key, post])

  if (missing) return <NotFoundPage />
  if (post && post.slug !== slug) return <Navigate to={{ pathname: post.url, search, hash }} replace />
  if (post) return <Article key={post.slug} post={post} title={title} contentRef={contentRef} />

  return (
    <div className="paper">
      <Header navigation />
      <main className="ps-container status-page">
        {loading
          ? <p className="ps-body ps-muted" role="status">正在打开文章…</p>
          : <>
              <h1 className="ps-h2">文章暂时打不开</h1>
              <div className="not-found-actions">
                <button className="wood-tool-btn wood-save-btn" type="button" onClick={retry}>重试</button>
                <Link className="wood-bookmark-link article-back" to="/posts">
                  <span className="wood-bookmark-plate" aria-hidden="true">
                    <StudioInkMark name="back" size={18} />
                  </span>
                  <span>返回文章</span>
                </Link>
              </div>
            </>}
      </main>
    </div>
  )
}
