import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link, Navigate, useLocation, useNavigationType, useParams } from 'react-router-dom'
import { scrollToTop, useReadingReturn, visitReadingAnchor } from '../app/readingPosition.js'
import { Header } from '../app/Shell.jsx'
import { ArticlePhotoCaption, isPhotograph, renderMarkdown } from '../content/MarkdownContent.jsx'
import { useSearchHitLanding } from '../content/searchHitLanding.js'
import { pauseForJump } from '../content/typesetQueue.js'
import { chineseMonthDayLabel } from '../data/feedFormat.js'
import { articleHistoryPlace, resumeReadingPlace, useReadingPlaceRecorder, useSavedReadingPlace } from '../data/readingPlace.js'
import { usePost } from '../data/usePost.js'
import { useReadingSettings } from '../data/useReadingSettings.js'
import { GalleryPhoto, PhotoGallery } from '../media/PhotoGallery.jsx'
import { PdfViewerProvider } from '../media/PdfViewer.jsx'
import { PublicImage } from '../media/PublicImage.jsx'
import { arriveAtArticlePhoto, clearArticlePhoto, leaveArticlePhoto } from '../motion/articlePhotoFlight.js'
import { ArticleContents, ArticleEndNavigation, ArticleReadingSettings, isWideReadingLayout, useWideReadingLayout } from '../ui/ArticleTools.jsx'
import { ContinuationSource } from '../ui/ContinuationViews.jsx'
import { FolioMark } from '../ui/FolioMark.jsx'
import { TaxonomyStrip } from '../ui/TaxonomyStrip.jsx'
import { Phrases } from '../ui/Phrases.jsx'
import { Soft } from '../ui/Soft.jsx'
import '../styles/article.css'

const FRONT_ID = 'article/front'
const END_ID = 'article/end'

function keepAnchorInView(article, anchor, arrived) {
  if (typeof ResizeObserver === 'undefined') return
  const events = ['pointerdown', 'wheel', 'keydown']
  const observer = new ResizeObserver(() => {
    anchor.scrollIntoView({ block: 'start', behavior: 'instant' })
    aligned = { height: article.offsetHeight, top: anchor.getBoundingClientRect().top }
  })
  let aligned = null
  let holding = true
  function stop() {
    holding = false
    observer.disconnect()
    window.removeEventListener('scroll', noticeScroll)
    for (const event of events) window.removeEventListener(event, stop, true)
  }
  // Dragging the scrollbar or paging with a screen reader sends none of the events
  // above. The target moving while the article keeps its height means the reader scrolled.
  function noticeScroll() {
    if (aligned?.height === article.offsetHeight
      && Math.abs(anchor.getBoundingClientRect().top - aligned.top) > 2) stop()
  }

  // Images and diagrams can change the height above a deep link. Give scroll
  // control back as soon as the reader interacts with the page.
  for (const event of events) window.addEventListener(event, stop, { capture: true, passive: true })
  window.addEventListener('scroll', noticeScroll, { passive: true })
  // A smooth jump is still on its way. Hold the target once it lands.
  if (arrived) arrived.then(() => { if (holding) observer.observe(article) })
  else observer.observe(article)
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
        <PublicImage media={cover} eager cachedOnly />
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
        {minutes === undefined ? <span className="wait-skel"><Soft chars={7} /></span>
          : minutes > 0 ? <>约 <span>{minutes}</span> 分钟阅读</> : '少于 1 分钟阅读'}
      </span>
      {place && <span aria-hidden="true">·</span>}
      {place && <span>{place}</span>}
    </p>
  )
}

function articleSummary(post) {
  return typeof post?.summary === 'string' ? post.summary.trim() : ''
}

function hasOpeningLayout(preview) {
  return Boolean(articleSummary(preview)) || typeof preview?.opening_html === 'string'
}

// 长文再打开时，卷首末尾写一行上次读到哪里（D-144）。正文在路上时同样排出这一行，只是还不能点，卷首不因它跳动。
function ArticleResume({ place, onResume }) {
  if (!place) return null
  const where = place.label || `全文约 ${Math.max(1, Math.round(place.progress * 100))}% 处`
  return (
    <p className="article-resume">
      <span>上次读到</span>
      <span className="article-resume-place">{where}</span>
      <button type="button" className="article-resume-go" onClick={onResume}
        aria-disabled={onResume ? undefined : 'true'}>
        接着读<span aria-hidden="true">↓</span>
      </button>
    </p>
  )
}

function ArticleFront({ post, title, summary, lead, back, wide, resume, waiting = false }) {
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
      {waiting && !summary && !lead && !hasOpeningLayout(post) && (
        <div className="wait-skel" aria-hidden="true"><p className="article-lead"><Soft chars={46} turn={1} block /></p></div>
      )}
      <ArticleResume {...resume} />
    </header>
  )
}

function WaitingProse() {
  return (
    <div className="article-text article-prose" aria-hidden="true">
      <p><Soft chars={126} turn={2} block /></p>
      <p><Soft chars={98} turn={4} block /></p>
      <p><Soft chars={60} turn={6} block /></p>
    </div>
  )
}

// 正文在路上（D-117、D-201）：从列表、归档、搜索点进来时，用那一篇先排出卷首，篇名停在最终的位置；
// 没有的几项和正文虚着排在各自的位置上。返回链接不依赖文章内容，立即排出。
function ArticleWaiting({ preview, back, shellRef }) {
  const settings = useReadingSettings()
  const wide = useWideReadingLayout()
  const summary = articleSummary(preview)
  const title = preview?.title || '没有标题的文章'
  const opening = preview?.opening_html
  const lead = useMemo(() => !summary && opening
    ? renderMarkdown({ html: opening, title, promoteLead: true }).lead : null, [opening, summary, title])
  const cover = hasOpeningLayout(preview) ? preview?.cover_media : null
  const place = useSavedReadingPlace(preview?.slug)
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
                  <ArticleFront post={preview} title={title} summary={summary} lead={lead} back={back} wide={wide}
                    resume={{ place }} waiting />
                  <div className="article-flow">
                    {cover && <OpeningImage cover={cover} waiting />}
                    <div className="wait-skel"><WaitingProse /></div>
                  </div>
                </>
              ) : (
                <>
                  <header className="article-front">
                    {!wide && <ArticleBack back={back} />}
                    <div className="wait-skel" aria-hidden="true">
                      <p className="article-meta"><Soft chars={14} /></p>
                      <p className="article-title"><Soft chars={9} turn={1} /></p>
                      <p className="article-lead"><Soft chars={46} turn={2} block /></p>
                    </div>
                  </header>
                  <div className="article-flow">
                    <div className="wait-skel"><WaitingProse /></div>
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
      <Phrases text={primary} />
      {bilingual && <span className="article-title-latin" lang="en">{suffix[2]}</span>}
    </h1>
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

function Article({ post, title, articleRef, shellRef, back, arrival, searchHit, landingKey, returning }) {
  const textRef = useRef(null)
  const settings = useReadingSettings()
  useSearchHitLanding(articleRef, searchHit, landingKey)
  const place = useSavedReadingPlace(post.slug)
  useReadingPlaceRecorder(articleRef, post, Boolean(place), landingKey, returning)
  const resume = { place, onResume: () => resumeReadingPlace(articleRef.current, place) }
  const wide = useWideReadingLayout()
  const { cover_media: cover } = post
  const summary = articleSummary(post)
  const { content, lead, photos, coverPlate, plateCount, photoStops } = useMemo(
    () => renderMarkdown({
      html: post.rendered_html, media: post.bound_media, files: post.attachments, linkPreviews: post.link_previews,
      title, cover, articleLayout: true, promoteLead: !summary, routeFragments: true, deferTypesetting: true,
    }),
    [post.rendered_html, post.bound_media, post.attachments, post.link_previews, title, cover, summary],
  )
  const hasBodyContent = post.rendered_html !== undefined
    ? (Array.isArray(content)
      ? content.some((node) => node !== null && node !== false && node !== undefined && (typeof node !== 'string' || node.trim() !== ''))
      : Boolean(content))
    : Boolean(post.body?.trim())
  const hasFlow = Boolean(cover || hasBodyContent)

  return (
    <div className="article-reading">
      <Header navigation><ArticleReadingSettings {...settings} articleRef={articleRef} /></Header>
      <main ref={shellRef} className="article-shell" id="main" tabIndex={-1} data-arrival={arrival}>
        <PdfViewerProvider>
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
              <ArticleFront post={post} title={title} summary={summary} lead={lead} back={back} wide={wide} resume={resume} />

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

              <ArticleEndNavigation post={post} endId={END_ID} back={back} />
              <ContinuationSource post={post} />

              <footer className="article-end">
                <TaxonomyStrip
                  category={post.category}
                  tags={post.tags}
                  className="article-taxonomy"
                  label="本文分类与标签"
                />

                <ArticleColophon />
              </footer>
            </div>
          </div>
          </PhotoGallery>
        </PdfViewerProvider>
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
  const navigationType = useNavigationType()
  const returning = useMemo(() => navigationType === 'POP' && !hash
    ? articleHistoryPlace(slug, key) : null, [navigationType, hash, slug, key])
  // 从搜索结果点进来才找命中处；前进后退和页内跳转按原来的位置走（D-143）。
  const searchHit = navigationType === 'PUSH' && !hash && typeof state?.searchHit === 'string' ? state.searchHit : null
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
    if (returning && post) return
    const sameArticle = previous?.slug === slug && previous?.post === post

    if (sameArticle && hash && !isWideReadingLayout()) {
      // 移动端目录收起后再定位，长距离跳转直接显示目标章节。
      let release
      const frame = requestAnimationFrame(() => {
        const anchor = visitReadingAnchor(articleRef.current, hash)
        if (anchor) release = keepAnchorInView(articleRef.current, anchor)
      })
      return () => {
        cancelAnimationFrame(frame)
        release?.()
      }
    }

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const smooth = sameArticle && previous.hash !== hash && !reduce
    const anchor = visitReadingAnchor(articleRef.current, hash, smooth ? 'smooth' : 'instant')
    if (anchor) return keepAnchorInView(articleRef.current, anchor, smooth ? pauseForJump() : undefined)
    if (previous?.slug !== slug || (previous?.hash && !hash)) {
      window.scrollTo({ top: 0, behavior: 'instant' })
    }
  }, [slug, hash, key, post, returning])

  useLayoutEffect(() => {
    arriveAtArticlePhoto(pathname, key, hash, shellRef.current)
  }, [pathname, key, hash, post, loading])

  useLayoutEffect(() => () => clearArticlePhoto(key), [key])

  if (post && post.slug !== slug) return <Navigate to={{ pathname: post.url, search, hash }} state={state} replace />
  if (post) {
    const arrival = waited && (waited.slug === slug || waited.slug === post.slug) ? waited.arrival : undefined
    return (
      <Article key={post.slug} post={post} title={title} articleRef={articleRef} shellRef={shellRef}
        back={articleBack} arrival={arrival} searchHit={searchHit} landingKey={key} returning={returning} />
    )
  }
  if (loading) return <ArticleWaiting key={slug} preview={preview} back={articleBack} shellRef={shellRef} />
  return <ArticleStatus missing={missing} error={error} retry={retry} back={back} />
}
