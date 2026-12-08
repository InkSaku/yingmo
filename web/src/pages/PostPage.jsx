import '@fontsource/noto-serif-sc/200.css'
import '@fontsource/noto-serif-sc/300.css'
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { Link, Navigate, useLocation, useParams } from 'react-router-dom'
import { useReadingListReturn, visitReadingAnchor } from '../app/readingPosition.js'
import { Header } from '../app/Shell.jsx'
import { ArticlePhotoCaption, renderMarkdown } from '../content/MarkdownContent.jsx'
import { chineseMonthDayLabel } from '../data/feedFormat.js'
import { usePost } from '../data/usePost.js'
import { useReadingSettings } from '../data/useReadingSettings.js'
import { GalleryPhoto, PhotoGallery } from '../media/PhotoGallery.jsx'
import { ArticleContents, ArticleReadingSettings, isWideReadingLayout, useWideReadingLayout } from '../ui/ArticleTools.jsx'
import { ContinuationLater, ContinuationSource } from '../ui/ContinuationViews.jsx'
import { FolioMark } from '../ui/FolioMark.jsx'
import { TaxonomyStrip } from '../ui/TaxonomyStrip.jsx'
import '../styles/article.css'

const FRONT_ID = 'article/front'
const END_ID = 'article/end'

function keepAnchorInView(article, anchor) {
  if (typeof ResizeObserver === 'undefined') return
  const events = ['pointerdown', 'wheel', 'keydown']
  const observer = new ResizeObserver(() => anchor.scrollIntoView({ block: 'start', behavior: 'instant' }))
  function stop() {
    observer.disconnect()
    for (const event of events) window.removeEventListener(event, stop, true)
  }

  // Images and diagrams can change the height above a deep link. Give scroll
  // control back as soon as the reader interacts with the page.
  for (const event of events) window.addEventListener(event, stop, { capture: true, passive: true })
  observer.observe(article)
  return stop
}

function ArticleBack({ onReturn }) {
  return (
    <Link className="article-back" to="/posts" onClick={onReturn}>
      <span aria-hidden="true">←</span><span>返回文章</span>
    </Link>
  )
}

function OpeningImage({ cover, plate, total }) {
  return (
    <figure
      className="article-cover"
      data-photo={Boolean(plate) || undefined}
      data-portrait={cover.height > cover.width || undefined}
    >
      <GalleryPhoto media={cover} eager />
      <ArticlePhotoCaption media={cover} plate={plate} total={total} />
    </figure>
  )
}

function ArticleTitle({ title }) {
  const suffix = /^(.*?)\s*[（(]([a-zA-Z][a-zA-Z\d .,'’/&–+-]*)[）)]$/u.exec(title)
  const bilingual = suffix && /\p{Script=Han}/u.test(suffix[1])
  const primary = bilingual ? suffix[1].trim() : title
  return (
    <h1 className="article-title" data-long={[...primary].length > 42 || undefined}
      aria-label={bilingual ? title : undefined}>
      {primary}
      {bilingual && <span className="article-title-latin" lang="en">{suffix[2]}</span>}
    </h1>
  )
}

function ArticleNeighbor({ post, next }) {
  if (!post) return null
  return (
    <Link className={next ? 'article-neighbor article-neighbor-next' : 'article-neighbor'} to={post.url}>
      <span className="article-neighbor-label">
        {!next && <span aria-hidden="true">←</span>}
        <span>{next ? '下一篇' : '上一篇'}</span>
        {next && <span aria-hidden="true">→</span>}
      </span>
      <span>{post.title || '没有标题的文章'}</span>
    </Link>
  )
}

function ArticleColophon() {
  const { pathname, search, state } = useLocation()
  return (
    <div className="article-colophon">
      <span>© {new Date().getFullYear()} 映墨</span>
      <div>
        <Link to={{ pathname, search, hash: `#${encodeURIComponent(FRONT_ID)}` }} state={state}>
          <span aria-hidden="true">↑</span> 回到顶部
        </Link>
        <FolioMark />
      </div>
    </div>
  )
}

function Article({ post, title, articleRef, onReturn }) {
  const textRef = useRef(null)
  const settings = useReadingSettings()
  const wide = useWideReadingLayout()
  const { published_at: publishedAt, reading_minutes: minutes, cover_media: cover } = post
  const summary = typeof post.summary === 'string' ? post.summary.trim() : ''
  const { content, lead, photos, coverPlate, plateCount, photoStops } = useMemo(
    () => renderMarkdown({
      html: post.rendered_html, media: post.bound_media, title, cover,
      articleLayout: true, promoteLead: !summary, routeFragments: true,
    }),
    [post.rendered_html, post.bound_media, title, cover, summary],
  )
  const place = post.show_location ? [post.location, post.mood].filter(Boolean).join(' · ') : ''
  const hasBodyContent = post.rendered_html !== undefined
    ? (Array.isArray(content)
      ? content.some((node) => node !== null && node !== false && node !== undefined && (typeof node !== 'string' || node.trim() !== ''))
      : Boolean(content))
    : Boolean(post.body?.trim())
  const hasFlow = Boolean(cover || hasBodyContent)
  const hasLater = Boolean(post.continuation?.later?.length)

  return (
    <div className="article-reading">
      <Header navigation><ArticleReadingSettings {...settings} articleRef={articleRef} /></Header>
      <main className="article-shell" id="main" tabIndex={-1}>
        <PhotoGallery as="article" className="article-page" photos={photos} lightboxVariant="article">
          <div className="article-stage">
            <ArticleContents
              post={post}
              wide={wide}
              frontId={FRONT_ID}
              endId={END_ID}
              articleRef={articleRef}
              textRef={textRef}
              photoStops={photoStops}
              backLink={<ArticleBack onReturn={onReturn} />}
            />
            <div className="article-column" ref={articleRef} data-font={settings.font} data-size={settings.size}>
              <header className="article-front" id={FRONT_ID} tabIndex={-1}>
                {!wide && <ArticleBack onReturn={onReturn} />}
                <p className="article-meta">
                  {post.category?.slug && post.category?.name && (
                    <>
                      <Link to={`/categories/${encodeURIComponent(post.category.slug)}`}>{post.category.name}</Link>
                      <span aria-hidden="true">·</span>
                    </>
                  )}
                  <time dateTime={publishedAt}>{chineseMonthDayLabel(publishedAt)}</time>
                  <span aria-hidden="true">·</span>
                  <span className="article-reading-time">
                    {minutes > 0 ? <>约 <span>{minutes}</span> 分钟阅读</> : '少于 1 分钟阅读'}
                  </span>
                  {place && <span aria-hidden="true">·</span>}
                  {place && <span>{place}</span>}
                </p>

                <ArticleTitle title={title} />
                {summary ? <p className="article-lead">{summary}</p> : lead && <div className="article-lead">{lead}</div>}
              </header>

              <div ref={textRef} className="article-flow" data-empty={!hasFlow || undefined}>
                {cover && <OpeningImage cover={cover} plate={coverPlate} total={plateCount} />}
                {hasBodyContent && (
                  <div className="article-text">
                    {post.rendered_html !== undefined
                      ? <div className="markdown-content article-prose">{content}</div>
                      : <p className="article-plain-text">{post.body}</p>}
                  </div>
                )}
              </div>

              <ContinuationSource post={post} />

              <footer className="article-end" id={END_ID} tabIndex={-1}>
                <TaxonomyStrip
                  category={post.category}
                  tags={post.tags}
                  className="article-taxonomy"
                  label="本文分类与标签"
                />

                {hasLater && (
                  <div className="article-continuations">
                    <ContinuationLater post={post} />
                  </div>
                )}

                {(post.previous || post.next) && (
                  <nav className="article-neighbors" aria-label="相邻文章">
                    <ArticleNeighbor post={post.previous} />
                    <ArticleNeighbor post={post.next} next />
                  </nav>
                )}

                <ArticleColophon />
              </footer>
            </div>
          </div>
        </PhotoGallery>
      </main>
    </div>
  )
}

function ArticleStatus({ missing, loading, error, retry, onReturn }) {
  return (
    <div className="article-reading">
      <Header navigation />
      <main className="article-shell article-status" id="main" tabIndex={-1}>
        {loading ? <p role="status">正在加载…</p> : (
          <div className="article-status-copy">
            {missing && <p className="article-status-code">404</p>}
            <h1>{missing ? '没有找到这篇文章' : '文章没加载出来'}</h1>
            <p role={missing ? undefined : 'alert'}>
              {missing ? '可能地址写错了，或者这篇还没公开。' : (error?.message || '网络好像断了，稍后再试。')}
            </p>
            <div className="article-status-actions">
              {!missing && <button type="button" onClick={retry}>重试加载</button>}
              <ArticleBack onReturn={onReturn} />
            </div>
            <FolioMark />
          </div>
        )}
      </main>
    </div>
  )
}

export default function PostPage() {
  const { slug } = useParams()
  const { search, hash, key, state } = useLocation()
  const returnToPosts = useReadingListReturn('/posts')
  const { post, error, loading, retry } = usePost(slug)
  const articleRef = useRef(null)
  const previousLocation = useRef(null)
  const title = post ? post.title || '没有标题的文章' : ''
  const missing = error?.status === 404

  useEffect(() => {
    document.title = `${missing ? '页面不存在' : (title || '文章')} · 映墨`
  }, [missing, title])

  useLayoutEffect(() => {
    const previous = previousLocation.current
    previousLocation.current = { slug, hash, post }
    const sameArticle = previous?.slug === slug && previous?.post === post

    if (sameArticle && hash && !isWideReadingLayout()) {
      // 移动端目录收起后再定位，长距离跳转直接显示目标章节。
      const frame = requestAnimationFrame(() => visitReadingAnchor(articleRef.current, hash))
      return () => cancelAnimationFrame(frame)
    }

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const smooth = sameArticle && previous.hash !== hash && !reduce
    const anchor = visitReadingAnchor(articleRef.current, hash, smooth ? 'smooth' : 'instant')
    if (anchor) return sameArticle ? undefined : keepAnchorInView(articleRef.current, anchor)
    if (previous?.slug !== slug || (previous?.hash && !hash)) {
      window.scrollTo({ top: 0, behavior: 'instant' })
    }
  }, [slug, hash, key, post])

  if (post && post.slug !== slug) return <Navigate to={{ pathname: post.url, search, hash }} state={state} replace />
  if (post) return <Article key={post.slug} post={post} title={title} articleRef={articleRef} onReturn={returnToPosts} />
  return <ArticleStatus missing={missing} loading={loading} error={error} retry={retry} onReturn={returnToPosts} />
}
