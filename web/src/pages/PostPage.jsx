import '@fontsource/noto-serif-sc/200.css'
import '@fontsource/noto-serif-sc/300.css'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link, Navigate, useLocation, useParams } from 'react-router-dom'
import { scrollToTop, useReadingReturn, visitReadingAnchor } from '../app/readingPosition.js'
import { Header } from '../app/Shell.jsx'
import { ArticlePhotoCaption, isPhotograph, renderMarkdown } from '../content/MarkdownContent.jsx'
import { chineseMonthDayLabel } from '../data/feedFormat.js'
import { usePost } from '../data/usePost.js'
import { useReadingSettings } from '../data/useReadingSettings.js'
import { GalleryPhoto, PhotoGallery } from '../media/PhotoGallery.jsx'
import { peekImageUrl } from '../media/imageCache.js'
import { PublicImage, publicImagePath } from '../media/PublicImage.jsx'
import { arriveAtArticlePhoto, clearArticlePhoto, leaveArticlePhoto } from '../motion/articlePhotoFlight.js'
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

function ArticleBack({ back }) {
  return (
    <Link className="article-back" to={back.to} onClick={back.onClick}>
      <span aria-hidden="true">←</span><span>{back.label}</span>
    </Link>
  )
}

function OpeningImage({ cover, plate, total, waiting = false }) {
  const photo = isPhotograph(cover)
  return (
    <figure
      className={`article-cover${waiting ? ' article-cover-early' : ''}`}
      data-photo={photo || undefined}
      data-portrait={cover.height > cover.width || undefined}
      data-reading-photo={photo ? cover.id : undefined}
    >
      {waiting ? (
        <PublicImage media={cover} eager thumbnailOnly={!peekImageUrl(publicImagePath(cover))} />
      ) : (
        <>
          <GalleryPhoto media={cover} eager progressive />
          <ArticlePhotoCaption media={cover} plate={plate} total={total} />
        </>
      )}
    </figure>
  )
}

function ArticleMeta({ post }) {
  const { published_at: publishedAt, reading_minutes: minutes } = post
  const place = post.show_location ? [post.location, post.mood].filter(Boolean).join(' · ') : ''
  return (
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
  )
}

const SKELETON_LINES = [100, 94, 97, 90, 56, 0, 100, 92, 61]

function articleSummary(post) {
  return typeof post?.summary === 'string' ? post.summary.trim() : ''
}

function hasOpeningLayout(preview) {
  return Boolean(articleSummary(preview)) || typeof preview?.opening_html === 'string'
}

function ArticleFront({ post, title, summary, lead, back, wide, waiting = false }) {
  return (
    <header className="article-front" id={FRONT_ID} tabIndex={-1}>
      {!wide && <ArticleBack back={back} />}
      <ArticleMeta post={post} />
      <ArticleTitle title={title} />
      {summary ? <p className="article-lead">{summary}</p> : lead && (
        <div className="article-lead" data-lead-ghost={waiting || undefined} aria-hidden={waiting || undefined}>
          {lead}
        </div>
      )}
    </header>
  )
}

function SkeletonLines() {
  return (
    <div className="article-skel-lines" aria-hidden="true">
      {SKELETON_LINES.map((width, index) => (width
        ? <i key={index} style={{ inlineSize: `${width}%` }} />
        : <span key={index} className="article-skel-gap" />))}
    </div>
  )
}

// 正文在路上（D-117）：从列表点进来时，用列表里那一篇先排出卷首，篇名停在最终的位置；
// 列表里没有这一篇时，0.18 秒后浮出骨架。返回链接不依赖文章内容，立即排出。
function ArticleWaiting({ preview, back, shellRef }) {
  const settings = useReadingSettings()
  const wide = useWideReadingLayout()
  const summary = articleSummary(preview)
  const title = preview?.title || '没有标题的文章'
  const opening = preview?.opening_html
  const lead = useMemo(() => !summary && opening
    ? renderMarkdown({ html: opening, title, promoteLead: true }).lead : null, [opening, summary, title])
  const cover = hasOpeningLayout(preview) ? preview?.cover_media : null
  return (
    <div className="article-reading">
      <Header navigation />
      <main ref={shellRef} className="article-shell" id="main" tabIndex={-1} aria-busy="true" data-waiting={preview ? 'preview' : 'skeleton'}>
        <p className="ps-sr-only" role="status">正在加载文章…</p>
        <div className="article-page">
          <div className="article-stage">
            {wide && <aside className="article-left-rail" aria-label="文章导览"><ArticleBack back={back} /></aside>}
            <div className="article-column" data-font={settings.font} data-size={settings.size}>
              {preview ? (
                <>
                  <ArticleFront post={preview} title={title} summary={summary} lead={lead} back={back} wide={wide} waiting />
                  <div className="article-flow">
                    {cover && <OpeningImage cover={cover} waiting />}
                    <div className="wait-skel article-skel"><SkeletonLines /></div>
                  </div>
                </>
              ) : (
                <>
                  <header className="article-front">
                    {!wide && <ArticleBack back={back} />}
                    <div className="wait-skel article-skel" aria-hidden="true">
                      <div className="article-meta"><i className="article-skel-meta" /></div>
                      <div className="article-title"><i className="article-skel-title" /></div>
                      <div className="article-lead"><i className="article-skel-lead" /></div>
                    </div>
                  </header>
                  <div className="article-flow">
                    <div className="wait-skel article-skel" aria-hidden="true">
                      <i className="article-skel-plate" />
                      <SkeletonLines />
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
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
  function backToTop() {
    scrollToTop(document.getElementById(FRONT_ID))
  }

  return (
    <div className="article-colophon">
      <span>© {new Date().getFullYear()} 映墨</span>
      <div>
        <button type="button" className="article-top-btn" onClick={backToTop}>
          <span aria-hidden="true">↑</span> 回到顶部
        </button>
        <FolioMark />
      </div>
    </div>
  )
}

function Article({ post, title, articleRef, shellRef, back, arrival }) {
  const textRef = useRef(null)
  const settings = useReadingSettings()
  const wide = useWideReadingLayout()
  const { cover_media: cover } = post
  const summary = articleSummary(post)
  const { content, lead, photos, coverPlate, plateCount, photoStops } = useMemo(
    () => renderMarkdown({
      html: post.rendered_html, media: post.bound_media, title, cover,
      articleLayout: true, promoteLead: !summary, routeFragments: true,
    }),
    [post.rendered_html, post.bound_media, title, cover, summary],
  )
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
      <main ref={shellRef} className="article-shell" id="main" tabIndex={-1} data-arrival={arrival}>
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
              backLink={<ArticleBack back={back} />}
            />
            <div className="article-column" ref={articleRef} data-font={settings.font} data-size={settings.size}>
              <ArticleFront post={post} title={title} summary={summary} lead={lead} back={back} wide={wide} />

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

function ArticleStatus({ missing, error, retry, back }) {
  return (
    <div className="article-reading">
      <Header navigation />
      <main className="article-shell article-status" id="main" tabIndex={-1}>
        <div className="article-status-copy">
          {missing && <p className="article-status-code">404</p>}
          <h1>{missing ? '没有找到这篇文章' : '文章没加载出来'}</h1>
          <p role={missing ? undefined : 'alert'}>
            {missing ? '可能地址写错了，或者这篇还没公开。' : (error?.message || '网络好像断了，稍后再试。')}
          </p>
          <div className="article-status-actions">
            {!missing && <button type="button" onClick={retry}>重试加载</button>}
            <ArticleBack back={back} />
          </div>
          <FolioMark />
        </div>
      </main>
    </div>
  )
}

export default function PostPage() {
  const { slug } = useParams()
  const { pathname, search, hash, key, state } = useLocation()
  const back = useReadingReturn('/posts', '文章')
  const { post, error, loading, retry, preview } = usePost(slug)
  const articleRef = useRef(null)
  const shellRef = useRef(null)
  const previousLocation = useRef(null)
  const title = post ? post.title || '没有标题的文章' : ''
  const missing = error?.status === 404
  const shownTitle = title || (preview ? preview.title || '没有标题的文章' : '')
  // 记下这一篇是不是等过：等过的，正文到了要显影；卷首先排出来的，卷首不再动（D-117）。
  const [waited, setWaited] = useState(null)
  if (loading && waited?.slug !== slug) {
    setWaited({ slug, arrival: preview ? (hasOpeningLayout(preview) ? 'front' : 'title') : 'all' })
  } else if (!loading && waited && waited.slug !== slug && waited.slug !== post?.slug) setWaited(null)

  function returnFromArticle(event) {
    leaveArticlePhoto(event, key, shellRef.current)
    back.onClick(event)
  }
  const articleBack = { ...back, onClick: returnFromArticle }

  useEffect(() => {
    document.title = `${missing ? '页面不存在' : (shownTitle || '文章')} · 映墨`
  }, [missing, shownTitle])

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

  useLayoutEffect(() => {
    arriveAtArticlePhoto(pathname, key, hash, shellRef.current)
  }, [pathname, key, hash, post, loading])

  useLayoutEffect(() => () => clearArticlePhoto(key), [key])

  if (post && post.slug !== slug) return <Navigate to={{ pathname: post.url, search, hash }} state={state} replace />
  if (post) {
    const arrival = waited && (waited.slug === slug || waited.slug === post.slug) ? waited.arrival : undefined
    return <Article key={post.slug} post={post} title={title} articleRef={articleRef} shellRef={shellRef} back={articleBack} arrival={arrival} />
  }
  if (loading) return <ArticleWaiting key={slug} preview={preview} back={articleBack} shellRef={shellRef} />
  return <ArticleStatus missing={missing} error={error} retry={retry} back={back} />
}
