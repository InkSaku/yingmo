import '@fontsource/noto-serif-sc/200.css'
import '@fontsource/noto-serif-sc/300.css'
import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { Header } from '../app/Shell.jsx'
import { prefersReducedMotion, readingListLinkState, restoreReadingPosition, saveReadingPosition } from '../app/readingPosition.js'
import { buildPostsAnthology, realPhotoOf } from '../data/postsStream.js'
import { useImage } from '../data/useImage.js'
import { POSTS_INITIAL_SIZE, useLatest } from '../data/useLatest.js'
import { useTaxonomyIndex } from '../data/useTaxonomy.js'
import { publicImagePath } from '../media/PublicImage.jsx'
import { arriveAtPostListPhoto, leavePostListPhoto } from '../motion/articlePhotoFlight.js'
import { usePostsCategoryPending, usePostsCategoryTransition } from '../motion/usePostsCategoryTransition.js'
import {
  PostsBand,
  PostsCinemaCover,
  PostsCinemaPlaceholder,
  PostsColophon,
  PostsDiptych,
  PostsEpigraph,
  PostsFeaturePlate,
  PostsFolioState,
  PostsListSkeleton,
  PostsVolume,
} from '../ui/PostEntry.jsx'
import { buildFallbackVariantMap, pickFallbackVariant } from '../ui/PostsCoverArt.jsx'
import { useArrival } from '../ui/useArrival.js'
import '../styles/posts.css'

const EMPTY_FEATURED = []

function allowFolioScroll(folio, top) {
  if (!folio) return
  const missing = Math.ceil(top + window.innerHeight - document.scrollingElement.scrollHeight)
  if (missing <= 0) return
  const current = parseFloat(folio.style.getPropertyValue('--posts-folio-scroll-room')) || 0
  folio.style.setProperty('--posts-folio-scroll-room', `${current + missing}px`)
}

export default function PostsPage() {
  const root = useRef(null)
  const cover = useRef(null)
  const folio = useRef(null)
  const ruler = useRef(null)
  const title = useRef(null)
  const [pastCover, setPastCover] = useState(false)
  const [scrolledCover, setScrolledCover] = useState(false)
  const [brokenPhotoUrl, setBrokenPhotoUrl] = useState(null)
  const { search, key } = useLocation()
  const [searchParams, setSearchParams] = useSearchParams()
  const activeCategory = (searchParams.get('category') || '').trim().toLowerCase()
  const [categoryRequest, setCategoryRequest] = useState(null)
  const request = categoryRequest?.key === key ? categoryRequest : null
  const requestedCategory = request?.slug ?? activeCategory

  const [returnPosition] = useState(() => window.history.state?.yingmoPosts)
  const restoreMatches = Boolean(returnPosition && (returnPosition.category || '') === activeCategory)
  const [selection, setSelection] = useState(() => ({
    category: activeCategory,
    id: restoreMatches ? returnPosition.featuredPostId : null,
  }))
  const restorePending = useRef(restoreMatches)
  const initialCount = restoreMatches && Number(returnPosition.count) > 0
    ? Number(returnPosition.count)
    : POSTS_INITIAL_SIZE

  const latest = useLatest(initialCount, requestedCategory)
  const categories = useTaxonomyIndex('categories', { retain: true })
  const { posts: incomingPosts, meta: incomingMeta, shownCategory: incomingCategory } = latest
  const incoming = useMemo(() => {
    const featured = incomingMeta?.featured_articles ?? EMPTY_FEATURED
    const { blocks, leadSeriesMembers } = buildPostsAnthology(featured, incomingPosts, incomingCategory, incomingMeta?.cover_plates)
    const leadVolumeKey = leadSeriesMembers.length >= 2 ? `vol-${featured[0].series.id}` : null
    const leadVolume = leadVolumeKey ? { key: leadVolumeKey, kind: 'volume', members: leadSeriesMembers } : null
    return {
      posts: incomingPosts,
      meta: incomingMeta,
      category: incomingCategory,
      featured,
      blocks: leadVolume ? [leadVolume, ...blocks] : blocks,
      leadVolumeKey,
    }
  }, [incomingCategory, incomingMeta, incomingPosts])
  const [shown, setShown] = useState(incoming)
  // 同分类的翻页和后台刷新照常更新。换分类时等正在离场的条目淡出，再一次换上。
  if (shown.category === incoming.category && shown !== incoming) setShown(incoming)
  const { posts, meta, featured, blocks, leadVolumeKey, category: shownCategory } = shown
  const switching = shownCategory !== requestedCategory
  const page = switching ? { ...latest, loading: true, error: null, hasMore: false } : latest
  const { loading, error, hasMore, loadNextPage } = page
  const showPending = usePostsCategoryPending(incomingCategory !== requestedCategory ? request : null)
  const linkState = readingListLinkState('/posts', search)

  const [cachedAllTotal, setCachedAllTotal] = useState(null)
  const allTotal = meta?.all_total ?? cachedAllTotal
  if (meta?.all_total != null && meta.all_total !== cachedAllTotal) {
    setCachedAllTotal(meta.all_total)
  }

  const [lead] = featured
  const selectedFeature = featured.find((post) => post.id === selection.id)
  const activeFeatured = selectedFeature ?? lead
  if (selection.category !== shownCategory || (meta && selection.id != null && !selectedFeature)) {
    setSelection({ category: shownCategory, id: selectedFeature?.id ?? null })
  }
  const fallbackVariantMap = useMemo(
    () => buildFallbackVariantMap(featured, (item) => Boolean(realPhotoOf(item))),
    [featured],
  )
  const activePhoto = realPhotoOf(activeFeatured)
  const activePhotoPath = publicImagePath(activePhoto)
  const activePhotoLoaded = useImage(activePhotoPath)
  const activePhotoUnavailable = !activePhotoPath
    || activePhotoLoaded?.failed === true
    || (Boolean(activePhotoLoaded?.url) && brokenPhotoUrl === activePhotoLoaded.url)
  const activeFallbackVariant = (activeFeatured && fallbackVariantMap.get(activeFeatured.id))
    || pickFallbackVariant(activeFeatured)
  const activeCoverSurface = activePhotoUnavailable ? activeFallbackVariant : 'photo'
  const activeCategories = useMemo(
    () => categories.items.filter((item) => item?.slug && item?.name && Number(item.visible_post_count) > 0),
    [categories.items],
  )
  const shownCategoryObj = activeCategories.find((item) => item.slug === shownCategory) ?? null
  const shownCategoryName = shownCategoryObj?.name || shownCategory
  const pendingCategoryName = showPending
    ? activeCategories.find((item) => item.slug === requestedCategory)?.name || (requestedCategory ? '分类' : '全部文章')
    : ''

  const totalCount = meta?.total ?? (loading ? null : posts.length)
  const initialError = Boolean(error) && posts.length === 0
  const hasCinemaCover = Boolean(lead)
  // 首屏（含切换分类）还没拿到数据时，大屏位置先空着等，书眉也先按大屏态排。
  const awaitingCover = loading && !error && !meta
  const showCover = hasCinemaCover || awaitingCover
  const waiting = loading && !error && posts.length === 0
  const arrived = useArrival(waiting)

  useLayoutEffect(() => {
    if (shownCategory !== requestedCategory || shownCategory === activeCategory) return
    // 旧分类还在屏上时，打开其中一篇也能回到同一组。
    const next = new URLSearchParams(searchParams)
    if (shownCategory) next.set('category', shownCategory)
    else next.delete('category')
    setSearchParams(next, { replace: true })
  }, [activeCategory, requestedCategory, searchParams, setSearchParams, shownCategory])

  useLayoutEffect(() => {
    if (!showCover) {
      setPastCover(false)
      setScrolledCover(false)
      return undefined
    }
    const element = cover.current
    const header = root.current?.querySelector('.site-header')
    if (!element || !header) return undefined
    let frame = 0

    function update() {
      frame = 0
      const nextPast = element.getBoundingClientRect().bottom <= header.offsetHeight + 1
      setPastCover(nextPast)
      setScrolledCover(!nextPast && window.scrollY > 24)
    }
    function schedule() {
      if (!frame) frame = window.requestAnimationFrame(update)
    }

    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(schedule)
    observer?.observe(element)
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    update()

    return () => {
      observer?.disconnect()
      window.cancelAnimationFrame(frame)
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
    }
  }, [showCover, hasCinemaCover])

  // 换分类时锁住分类标尺在视口中的原位，点击的页签不乱跳；从空态点「回到全部文章」或初始无定位时回页顶（方案 A）。
  const shownBefore = useRef(null)
  const categorySwitchAnchor = useRef(null)
  const commitCategory = useCallback((next) => {
    const anchor = categorySwitchAnchor.current
    if (anchor && !anchor.scrollTop) {
      anchor.rulerTop = ruler.current?.getBoundingClientRect().top ?? 0
      anchor.atTop = window.scrollY <= 4
    }
    setShown(next)
  }, [])

  useLayoutEffect(() => {
    if (shownBefore.current === shownCategory) return
    const first = shownBefore.current === null
    shownBefore.current = shownCategory
    const anchor = categorySwitchAnchor.current
    categorySwitchAnchor.current = null
    folio.current?.style.removeProperty('--posts-folio-scroll-room')
    if (first) {
      if (!restoreMatches) window.scrollTo({ top: 0, behavior: 'instant' })
      return
    }
    if (!anchor || anchor.scrollTop) {
      window.scrollTo({ top: 0, behavior: 'instant' })
      return
    }
    if (anchor.atTop && showCover) {
      window.scrollTo({ top: 0, behavior: 'instant' })
      return
    }
    const rulerEl = ruler.current
    if (!rulerEl) {
      window.scrollTo({ top: 0, behavior: 'instant' })
      return
    }
    const top = window.scrollY + rulerEl.getBoundingClientRect().top - anchor.rulerTop
    allowFolioScroll(folio.current, top)
    window.scrollTo({ top, behavior: 'instant' })
  }, [restoreMatches, showCover, shownCategory])

  usePostsCategoryTransition({
    root,
    categories: activeCategories,
    shownCategory,
    incoming,
    requestedCategory,
    animate: request?.animate,
    commit: commitCategory,
  })

  useLayoutEffect(() => {
    if (!restorePending.current || loading || error) return
    restorePending.current = false
    const titleSelector = `[data-post-id="${returnPosition.postId}"]`
    const actionSelector = `[data-open-post-id="${returnPosition.postId}"]`
    const source = returnPosition.fromCover ? cover.current : folio.current
    const selector = returnPosition.fromAction ? actionSelector : titleSelector
    const entry = source?.querySelector(selector) ?? root.current?.querySelector(titleSelector)
    if (entry) {
      const offset = Math.min(returnPosition.offset, window.innerHeight - 40)
      allowFolioScroll(folio.current, window.scrollY + entry.getBoundingClientRect().top - offset)
      restoreReadingPosition(entry, returnPosition.offset)
    } else title.current?.focus({ preventScroll: true })
    arriveAtPostListPhoto(key, entry)
  }, [returnPosition, loading, error, key])

  function rememberPost(event) {
    const entry = event.currentTarget
    const postId = entry.dataset.postId || entry.dataset.openPostId
    if (!postId) return
    leavePostListPhoto(event, key)
    saveReadingPosition(event, 'yingmoPosts', {
      postId,
      offset: entry.getBoundingClientRect().top,
      count: posts.length,
      category: shownCategory,
      featuredPostId: activeFeatured?.id,
      fromCover: Boolean(cover.current?.contains(entry)),
      fromAction: Boolean(entry.dataset.openPostId),
    })
  }

  function selectCategory(slug, { scrollTop = false, animate = false } = {}) {
    if (slug === requestedCategory) return
    restorePending.current = false
    categorySwitchAnchor.current = { scrollTop }
    setCategoryRequest({ key, slug, animate })
  }

  function scrollToFolio() {
    const target = folio.current
    if (!target) return
    const headerHeight = root.current?.querySelector('.site-header')?.offsetHeight ?? 54
    const top = Math.max(0, target.getBoundingClientRect().top + window.scrollY - headerHeight)
    window.scrollTo({ top, behavior: prefersReducedMotion() ? 'instant' : 'smooth' })
  }

  let endNote = ''
  if (!hasMore && !loading && !error && shownCategory && lead && blocks.length === (leadVolumeKey ? 1 : 0)) {
    endNote = totalCount === 1
      ? `${shownCategoryName}目前只有这一篇`
      : `${shownCategoryName}的 ${totalCount} 篇都在上面了`
  }

  const hasMoreContent = hasMore || blocks.length > 0

  return (
    <div
      className="posts-shell"
      data-has-cover={showCover ? 'true' : 'false'}
      data-cover-surface={hasCinemaCover ? activeCoverSurface : undefined}
      ref={root}
    >
      <Header
        navigation
        variant={showCover ? 'cinema' : 'paper'}
        scrolled={showCover ? scrolledCover : false}
        pastCover={showCover ? pastCover : false}
      />

      <main className="posts-main" id="main" tabIndex={-1} aria-busy={waiting || undefined}
        data-arrival={arrived || undefined}>
        {!hasCinemaCover && awaitingCover && <PostsCinemaPlaceholder coverRef={cover} />}
        {hasCinemaCover && (
          <PostsCinemaCover
            article={activeFeatured}
            articles={featured}
            photoLoaded={activePhotoLoaded}
            coverSurface={activeCoverSurface}
            onPhotoError={setBrokenPhotoUrl}
            onSelect={(id) => setSelection({ category: shownCategory, id })}
            totalCount={totalCount}
            hasMoreContent={hasMoreContent}
            onOpen={rememberPost}
            linkState={linkState}
            onBrowseBack={scrollToFolio}
            coverRef={cover}
          />
        )}

        <div
          className="posts-folio-sheet"
          id="posts-folio"
          ref={folio}
          data-switching={switching || undefined}
        >
          <header className="posts-ruler" ref={ruler}>
            <h1 ref={title} tabIndex={-1} className="posts-ruler-title">
              <span>文章</span>
              {totalCount != null && <sup className="posts-sup posts-sup--title">{totalCount}</sup>}
            </h1>

            {activeCategories.length > 0 && (
              <div className="posts-filters" data-pointer-request={request?.animate || undefined}>
                <div className="posts-tabs" role="group" aria-label="按分类筛选">
                  <button
                    type="button"
                    className="posts-tab"
                    aria-pressed={shownCategory === ''}
                    data-pending={showPending && requestedCategory === '' || undefined}
                    onClick={(event) => selectCategory('', { animate: event.detail > 0 })}
                  >
                    <span>全部</span>
                    {allTotal != null && <sup className="posts-sup">{allTotal}</sup>}
                  </button>
                  {activeCategories.map((cat) => (
                    <button
                      key={cat.id ?? cat.slug}
                      type="button"
                      className="posts-tab"
                      aria-pressed={shownCategory === cat.slug}
                      data-pending={showPending && requestedCategory === cat.slug || undefined}
                      onClick={(event) => selectCategory(cat.slug, { animate: event.detail > 0 })}
                    >
                      <span>{cat.name}</span>
                      <sup className="posts-sup">{cat.visible_post_count}</sup>
                    </button>
                  ))}
                  <span className="posts-tab-ink" aria-hidden="true" />
                </div>
                <p className="posts-filter-status" role="status">{pendingCategoryName && `${pendingCategoryName}正在加载…`}</p>
              </div>
            )}
          </header>

          {waiting && <p className="ps-sr-only" role="status">正在加载文章…</p>}
          {waiting && <PostsListSkeleton />}

          {!loading && !error && posts.length === 0 && (
            <PostsFolioState
              code=""
              codeLang="en"
              title={shownCategory ? `「${shownCategoryName}」下还没有文章` : '还没有文章'}
              description={shownCategory
                ? '这个分类下还没写。'
                : '写好了会放在这里。'}
              actions={shownCategory ? (
                <>
                  <button
                    type="button"
                    className="posts-btn-solid"
                    onClick={() => selectCategory('', { scrollTop: true })}
                  >
                    回到全部文章
                  </button>
                  <Link className="posts-text-link" to="/archive">
                    去归档 →
                  </Link>
                </>
              ) : (
                <Link className="posts-text-link" to="/archive">
                  去归档 →
                </Link>
              )}
            />
          )}

          {initialError && (
            <PostsFolioState
              tone="error"
              code=""
              codeLang="en"
              title="文章列表没加载出来"
              description="网络好像断了，稍后再试。"
              hint={error.message || ''}
              actions={(
                <button
                  type="button"
                  className="posts-btn-solid"
                  aria-disabled={loading}
                  onClick={loadNextPage}
                >
                  {loading ? '正在重试…' : '重试加载'}
                </button>
              )}
            />
          )}

          {blocks.length > 0 && (
            <div className="posts-anthology" aria-label="往期文章" aria-busy={switching || undefined}>
              {blocks.map((block) => {
                if (block.kind === 'volume') {
                  return (
                    <PostsVolume
                      key={block.key}
                      flipKey={block.key}
                      members={block.members}
                      currentPostId={block.key === leadVolumeKey ? activeFeatured?.id : null}
                      onOpen={rememberPost}
                      linkState={linkState}
                    />
                  )
                }
                if (block.kind === 'epigraph') {
                  return (
                    <PostsEpigraph
                      key={block.key}
                      post={block.post}
                      onOpen={rememberPost}
                      linkState={linkState}
                    />
                  )
                }
                if (block.kind === 'feature-plate') {
                  return (
                    <PostsFeaturePlate
                      key={block.key}
                      entry={block.entry}
                      onOpen={rememberPost}
                      linkState={linkState}
                    />
                  )
                }
                if (block.kind === 'diptych') {
                  return (
                    <PostsDiptych
                      key={block.key}
                      first={block.first}
                      second={block.second}
                      onOpen={rememberPost}
                      linkState={linkState}
                    />
                  )
                }
                return (
                  <PostsBand
                    key={block.key}
                    entries={block.entries}
                    asidePlate={block.asidePlate}
                    onOpen={rememberPost}
                    linkState={linkState}
                  />
                )
              })}
            </div>
          )}

          <PostsColophon
            page={page}
            loadedCount={posts.length}
            totalCount={totalCount}
            areaRef={folio}
            titleRef={title}
            endNote={endNote}
          />
        </div>
      </main>
    </div>
  )
}
