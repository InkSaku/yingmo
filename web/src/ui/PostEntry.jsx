import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  chineseMonthDayLabel,
  cleanPlainExcerpt,
  monthDayPair,
  shortDotMonthDay,
} from '../data/feedFormat.js'
import {
  asideFlipKey,
  isLeadTitleLong,
  isLongTitle,
  isPortraitMedia,
  leadExcerpt,
  plateTagText,
  postFlipKey,
  postPlaceLabel,
  readingMinutesLabel,
  realPhotoOf,
  tocMinutesLabel,
  volumeCategoryName,
  volumeTitle,
  volumeTotalMinutes,
} from '../data/postsStream.js'
import { waitForPageSettled } from '../app/pageLoaders.js'
import { preloadImage } from '../media/imageCache.js'
import { PublicImage, publicImagePath } from '../media/PublicImage.jsx'
import { PostsCoverArt } from './PostsCoverArt.jsx'
import { Phrases } from './Phrases.jsx'
import { Soft } from './Soft.jsx'

export function DiamondFleuron({ className = 'posts-fleuron' }) {
  return (
    <svg
      className={className}
      width="14"
      height="14"
      viewBox="0 0 14 14"
      fill="currentColor"
      aria-hidden="true"
    >
      <circle cx="7" cy="2" r="1.15" />
      <circle cx="2" cy="7" r="1.15" />
      <circle cx="12" cy="7" r="1.15" />
      <circle cx="7" cy="12" r="1.15" />
      <circle cx="7" cy="7" r="1.15" />
    </svg>
  )
}

function CinemaCoverPlate({ photoPath, photoLoaded, coverSurface, onPhotoError }) {
  const resolvedUrl = photoLoaded?.url ?? null
  const unavailable = !photoPath || photoLoaded?.failed === true || coverSurface !== 'photo'
  const [stage, setStage] = useState({
    active: null,
    pending: null,
    a: null,
    b: null,
  })
  const imgRefs = useRef({ a: null, b: null })
  const rafRef = useRef(0)

  useEffect(() => {
    window.cancelAnimationFrame(rafRef.current)
    if (!resolvedUrl || unavailable) {
      setStage((prev) => {
        const active = unavailable ? null : prev.active
        return prev.active === active && prev.pending === null ? prev : { ...prev, active, pending: null }
      })
      return undefined
    }

    setStage((prev) => {
      if (prev.active && prev[prev.active] === resolvedUrl) {
        return prev.pending === null ? prev : { ...prev, pending: null }
      }
      const nextSlot = prev.active === 'a' ? 'b' : 'a'
      return {
        ...prev,
        pending: { slot: nextSlot, url: resolvedUrl },
        [nextSlot]: resolvedUrl,
      }
    })
    return () => window.cancelAnimationFrame(rafRef.current)
  }, [resolvedUrl, unavailable])

  const commitSlot = useCallback((slot, url, ready) => {
    window.cancelAnimationFrame(rafRef.current)
    rafRef.current = window.requestAnimationFrame(() => {
      setStage((prev) => {
        if (!prev.pending || prev.pending.slot !== slot || prev.pending.url !== url) return prev
        return { ...prev, active: ready ? slot : null, pending: null }
      })
      if (!ready && url) onPhotoError?.(url)
    })
  }, [onPhotoError])

  useEffect(() => {
    const pending = stage.pending
    if (!pending) return undefined
    const img = imgRefs.current[pending.slot]
    if (img?.complete) {
      commitSlot(pending.slot, pending.url, img.naturalWidth > 0)
    }
    return () => window.cancelAnimationFrame(rafRef.current)
  }, [stage.pending, commitSlot])

  const activeVariant = coverSurface === 'photo' ? null : coverSurface

  return (
    <div
      className="posts-cinema-media latent"
      data-ready={stage.active || unavailable || undefined}
      data-image-pending={!stage.active && !unavailable ? '' : undefined}
      data-has-photo={stage.active ? 'true' : 'false'}
      aria-hidden="true"
    >
      {['a', 'b'].map((slot) => {
        const url = stage[slot]
        if (!url) return null
        const pending = stage.pending?.slot === slot
        return (
          <img
            key={slot}
            ref={(el) => { imgRefs.current[slot] = el }}
            className={`posts-cinema-img${stage.active === slot ? ' is-visible' : ''}`}
            src={url}
            alt=""
            decoding="async"
            draggable="false"
            onLoad={pending ? () => commitSlot(slot, url, true) : undefined}
            onError={pending ? () => commitSlot(slot, url, false) : undefined}
          />
        )
      })}
      <PostsCoverArt activeVariant={activeVariant} />
    </div>
  )
}

// 列表首屏数据回来之前先占住大屏的位置，免得下方目录在数据到达后被整块推下去。
// 文章在路上（D-117、D-201）：暗房大屏先浮出一张潜影，眉行、篇名和导语虚着排在各自的位置。
export function PostsCinemaPlaceholder({ coverRef }) {
  return (
    <section className="posts-cinema posts-cinema--waiting latent" ref={coverRef} aria-hidden="true">
      <div className="posts-cinema-scrim" />
      <div className="posts-cinema-inner">
        <div className="wait-skel posts-cinema-left">
          <p className="posts-kicker posts-kicker--on-photo"><Soft chars={13} /></p>
          <div className="posts-cinema-title-lock">
            <h2 className="posts-cinema-title"><Soft chars={9} turn={1} /></h2>
          </div>
          <p className="posts-cinema-lede"><Soft chars={58} turn={2} /></p>
        </div>
      </div>
    </section>
  )
}

const WAITING_ENTRIES = [[9, 34], [13, 46], [7, 28], [11, 40]]

export function PostsListSkeleton() {
  return (
    <div className="wait-skel posts-band" data-has-aside="false" aria-hidden="true">
      <div className="posts-band-list">
        {WAITING_ENTRIES.map(([title, excerpt], index) => (
          <div key={index} className="posts-folio-entry">
            <p className="posts-kicker"><Soft chars={12} turn={index * 2 + 3} /></p>
            <span className="posts-folio-no"><Soft chars={1} turn={index * 2 + 3} /></span>
            <h3 className="posts-folio-title"><Soft chars={title} turn={index * 2 + 3} /></h3>
            <p className="posts-folio-excerpt"><Soft chars={excerpt} turn={index * 2 + 4} /></p>
          </div>
        ))}
      </div>
    </div>
  )
}

export function PostsCinemaCover({
  article,
  articles,
  photoLoaded = null,
  coverSurface = 'photo',
  onPhotoError,
  onSelect,
  totalCount = null,
  hasMoreContent = false,
  onOpen,
  linkState,
  onBrowseBack,
  coverRef,
}) {
  const photo = realPhotoOf(article)
  const caption = cleanPlainExcerpt(photo?.alt_text)

  useEffect(() => {
    const preload = () => {
      for (const item of articles) preloadImage(publicImagePath(realPhotoOf(item)))
    }
    // 当前封面由 PostsPage 直接取。手机先把带进首屏的列表照片下完。
    if (matchMedia('(max-width: 900px)').matches) return waitForPageSettled(preload)
    preload()
  }, [articles])

  const displayTitle = article.title || '没有标题的文章'
  const dayPair = monthDayPair(article.published_at)
  const cnDate = chineseMonthDayLabel(article.published_at)
  const reading = readingMinutesLabel(article.reading_minutes)
  const place = postPlaceLabel(article)
  const lede = leadExcerpt(article)
  const longLead = isLeadTitleLong(displayTitle)
  const isBrandCover = coverSurface !== 'photo'

  return (
    <section
      className="posts-cinema"
      data-surface={coverSurface}
      data-brand-cover={isBrandCover ? 'true' : 'false'}
      ref={coverRef}
      aria-label="大屏文章"
    >
      <CinemaCoverPlate
        photoPath={publicImagePath(photo)}
        photoLoaded={photoLoaded}
        coverSurface={coverSurface}
        onPhotoError={onPhotoError}
      />
      <div className="posts-cinema-scrim" aria-hidden="true" />

      <div className="posts-cinema-inner">
        <div className="posts-cinema-left">
          <p className="posts-kicker posts-kicker--on-photo">
            <span className="posts-kicker-lead">{article.is_pinned ? '置顶' : '最近写的'}</span>
            <time dateTime={article.published_at}>{cnDate}</time>
            {article.category?.name && <span>{article.category.name}</span>}
            {place && <span>{place}</span>}
          </p>
          <div className="posts-cinema-title-lock" data-long={longLead || undefined}>
            {dayPair && (
              <span className="posts-cinema-day" aria-hidden="true">
                {dayPair.month}
                <span className="posts-slash posts-slash--on-photo">/</span>
                {dayPair.day}
              </span>
            )}
            <h2 className="posts-cinema-title" aria-live="polite">
              <Link
                to={article.url}
                data-post-id={article.id}
                onClick={onOpen}
                state={linkState}
              >
                <Phrases text={displayTitle} />
              </Link>
            </h2>
          </div>
          {lede && <p className="posts-cinema-lede">{lede}</p>}
        </div>

        <div className="posts-cinema-right">
          <div className="posts-cinema-actions">
            <Link
              className="posts-btn-solid posts-btn-solid--on-photo"
              to={article.url}
              aria-label={`读这一篇：${displayTitle}`}
              data-open-post-id={article.id}
              onClick={onOpen}
              state={linkState}
            >
              <span>读这一篇</span>
              <span aria-hidden="true">→</span>
            </Link>
            {hasMoreContent && (
              <button
                type="button"
                className="posts-text-link posts-text-link--on-photo"
                onClick={onBrowseBack}
              >
                <span>更多文章</span>
                <span aria-hidden="true">↓</span>
              </button>
            )}
          </div>

          {articles.length > 1 && (
            <div className="posts-plate-ticks" role="group" aria-label="切换大屏文章">
              {articles.map((item, index) => {
                const number = String(index + 1).padStart(2, '0')
                const label = item.title || '没有标题的文章'
                return (
                  <button
                    key={item.id}
                    type="button"
                    className="posts-plate-tick"
                    aria-label={`${number} ${label}`}
                    aria-pressed={item.id === article.id}
                    title={label}
                    onClick={() => onSelect(item.id)}
                  >
                    {number}
                  </button>
                )
              })}
            </div>
          )}

          <div className="posts-cinema-colophon">
            <span className="posts-cinema-caption">{caption.length <= 14 && caption !== displayTitle ? caption : ''}</span>
            <span>
              {[reading, totalCount != null ? `共 ${totalCount} 篇` : ''].filter(Boolean).join(' · ')}
            </span>
          </div>
        </div>
      </div>
    </section>
  )
}

export function PostsVolume({
  members,
  currentPostId = null,
  flipKey,
  onOpen,
  linkState,
}) {
  const titleId = useId()
  const first = members[0]
  const last = members[members.length - 1]
  const categoryName = volumeCategoryName(members)
  const totalMinutes = volumeTotalMinutes(members)
  const countStr = String(members.length).padStart(2, '0')
  const titleText = volumeTitle(members.length)

  return (
    <section className="posts-volume" aria-labelledby={titleId} data-posts-flip-key={flipKey}>
      <div className="posts-volume-left">
        <div className="posts-volume-head-row">
          <span className="posts-volume-num" aria-hidden="true">
            <span className="posts-slash">/</span>
            {countStr}
          </span>
          <h3 className="posts-volume-title" id={titleId}>{titleText}</h3>
        </div>
        <p className="posts-kicker">
          {categoryName && <span>{categoryName}</span>}
          <time dateTime={last.published_at}>{chineseMonthDayLabel(last.published_at)}</time>
          {totalMinutes > 0 && <span>共约 {totalMinutes} 分钟</span>}
        </p>
        <p className="posts-volume-note">
          从《{first.title || '第一篇'}》到《{last.title || '最新一篇'}》，按顺序读。
        </p>
      </div>

      <div className="posts-volume-right">
        <ol className="posts-volume-toc">
          {members.map((member, index) => {
            const number = String(index + 1).padStart(2, '0')
            const minutes = tocMinutesLabel(member.reading_minutes)
            const isCurrent = currentPostId != null && member.id === currentPostId
            return (
              <li key={member.id}>
                <Link
                  to={member.url}
                  data-featured={isCurrent || undefined}
                  data-post-id={isCurrent ? undefined : member.id}
                  data-open-post-id={isCurrent ? member.id : undefined}
                  onClick={onOpen}
                  state={linkState}
                >
                  <span className="posts-toc-no">
                    {number}
                    <span className="posts-slash">/</span>
                  </span>
                  <span className="posts-toc-main">
                    <span className="posts-toc-name">{member.title || '没有标题的文章'}</span>
                    <span className="posts-toc-dots" aria-hidden="true" />
                  </span>
                  <span className="posts-toc-min">
                    {isCurrent ? (minutes ? `上面这篇 · ${minutes}` : '上面这篇') : minutes}
                  </span>
                </Link>
              </li>
            )
          })}
        </ol>
      </div>
    </section>
  )
}

function FlushPhotoPlate({ media, alt = '', tag = '', portrait = false }) {
  return (
    <span className={`posts-flush-plate${portrait ? ' posts-flush-plate--portrait' : ''}`} data-reading-photo={media?.id}>
      <PublicImage media={media} alt={alt} progressive />
      {tag && <span className="posts-flush-tag">{tag}</span>}
    </span>
  )
}

export function PostsBand({ entries, asidePlate = null, onOpen, linkState }) {
  const asideDate = asidePlate ? shortDotMonthDay(asidePlate.published_at) : ''
  const asideTag = [asideDate, asidePlate?.location].filter(Boolean).join(' · ')
  const asidePortrait = asidePlate ? isPortraitMedia(asidePlate.photo) : false

  return (
    <section className="posts-band" data-has-aside={asidePlate ? 'true' : 'false'}>
      <div className="posts-band-list">
        {entries.map(({ post, index }) => {
          const displayTitle = post.title || '没有标题的文章'
          const reading = readingMinutesLabel(post.reading_minutes)
          const place = postPlaceLabel(post)
          const excerpt = cleanPlainExcerpt(post.content_excerpt)
          const source = post.continues?.state === 'available' ? post.continues : null
          const numStr = String(index).padStart(2, '0')
          const longTitle = isLongTitle(displayTitle)

          return (
            <Link
              key={post.id}
              className="posts-folio-entry"
              to={post.url}
              data-post-id={post.id}
              data-posts-flip-key={postFlipKey(post)}
              onClick={onOpen}
              state={linkState}
            >
              <p className="posts-kicker">
                <time dateTime={post.published_at}>{chineseMonthDayLabel(post.published_at)}</time>
                {post.category?.name && <span>{post.category.name}</span>}
                {reading && <span>{reading}</span>}
                {place && <span>{place}</span>}
              </p>
              <span className="posts-folio-no" aria-hidden="true">
                {numStr}
                <span className="posts-slash">/</span>
              </span>
              <h3 className="posts-folio-title" data-long={longTitle || undefined}>
                <Phrases text={displayTitle} />
              </h3>
              {source && (
                <p className="posts-folio-cont">接着《{source.title || '上一篇'}》写</p>
              )}
              {excerpt && <p className="posts-folio-excerpt">{excerpt}</p>}
            </Link>
          )
        })}
      </div>

      {asidePlate && (
        <Link
          className="posts-aside-plate"
          to={asidePlate.url || '/album'}
          data-posts-flip-key={asideFlipKey(asidePlate)}
          data-open-post-id={asidePlate.post_id || undefined}
          onClick={asidePlate.post_id ? onOpen : undefined}
          state={linkState}
        >
          <FlushPhotoPlate
            media={asidePlate.photo}
            alt={asidePlate.photo.alt_text || asidePlate.title || ''}
            tag={asideTag}
            portrait={asidePortrait}
          />
          <span className="posts-aside-cap">
            <span>{asidePlate.title || asidePlate.photo.alt_text || '照片'}</span>
            {asideDate && <span className="posts-aside-date">{asideDate}</span>}
          </span>
        </Link>
      )}
    </section>
  )
}

export function PostsFeaturePlate({ entry, onOpen, linkState }) {
  const { post, photo, index } = entry
  const displayTitle = post.title || '没有标题的文章'
  const reading = readingMinutesLabel(post.reading_minutes)
  const place = postPlaceLabel(post)
  const excerpt = cleanPlainExcerpt(post.content_excerpt)
  const numStr = String(index).padStart(2, '0')
  const portrait = isPortraitMedia(photo)

  return (
    <Link
      className="posts-feature-plate"
      to={post.url}
      data-post-id={post.id}
      data-posts-flip-key={postFlipKey(post)}
      data-portrait={portrait || undefined}
      onClick={onOpen}
      state={linkState}
    >
      <div className="posts-feature-img">
        <FlushPhotoPlate
          media={photo}
          alt={photo.alt_text || displayTitle}
          tag={plateTagText(post)}
          portrait={portrait}
        />
      </div>
      <div className="posts-feature-copy">
        <span className="posts-feature-no" aria-hidden="true">
          {numStr}
          <span className="posts-slash">/</span>
        </span>
        <p className="posts-kicker">
          <time dateTime={post.published_at}>{chineseMonthDayLabel(post.published_at)}</time>
          {post.category?.name && <span>{post.category.name}</span>}
          {reading && <span>{reading}</span>}
          {place && <span>{place}</span>}
        </p>
        <h3 className="posts-feature-title" data-long={isLongTitle(displayTitle) || undefined}>
          <Phrases text={displayTitle} />
        </h3>
        {excerpt && <p className="posts-feature-excerpt">{excerpt}</p>}
      </div>
    </Link>
  )
}

export function PostsDiptych({ first, second, onOpen, linkState }) {
  const firstPortrait = isPortraitMedia(first.photo)
  const secondPortrait = isPortraitMedia(second.photo)

  return (
    <section className="posts-diptych" aria-label="带照片的文章">
      {[
        { item: first, slot: 'a', portrait: firstPortrait },
        { item: second, slot: 'b', portrait: secondPortrait },
      ].map(({ item: { post, photo }, slot, portrait }) => {
        const displayTitle = post.title || '没有标题的文章'
        const reading = readingMinutesLabel(post.reading_minutes)
        const place = postPlaceLabel(post)
        const excerpt = cleanPlainExcerpt(post.content_excerpt)

        return (
          <Link
            key={post.id}
            className={`posts-diptych-card posts-diptych-card--${slot}`}
            to={post.url}
            data-post-id={post.id}
            data-posts-flip-key={postFlipKey(post)}
            data-portrait={portrait || undefined}
            onClick={onOpen}
            state={linkState}
          >
            <FlushPhotoPlate
              media={photo}
              alt={photo.alt_text || displayTitle}
              tag={plateTagText(post)}
              portrait={portrait}
            />
            <p className="posts-kicker">
              <time dateTime={post.published_at}>{chineseMonthDayLabel(post.published_at)}</time>
              {post.category?.name && <span>{post.category.name}</span>}
              {reading && <span>{reading}</span>}
              {place && <span>{place}</span>}
            </p>
            <h3 className="posts-diptych-title" data-long={isLongTitle(displayTitle) || undefined}>
              <Phrases text={displayTitle} />
            </h3>
            {excerpt && <p className="posts-diptych-excerpt">{excerpt}</p>}
          </Link>
        )
      })}
    </section>
  )
}

export function PostsEpigraph({ post, onOpen, linkState }) {
  const displayTitle = post.title || '没有标题的文章'
  const excerpt = cleanPlainExcerpt(post.content_excerpt)
  const quote = excerpt.replace(/。$/, '')
  const reading = readingMinutesLabel(post.reading_minutes)
  const dotDate = shortDotMonthDay(post.published_at)

  return (
    <Link
      className="posts-epigraph"
      to={post.url}
      data-post-id={post.id}
      data-posts-flip-key={postFlipKey(post)}
      aria-label={`${displayTitle}：${excerpt}`}
      onClick={onOpen}
      state={linkState}
    >
      <div className="posts-epigraph-inner">
        <span className="posts-epigraph-mark" aria-hidden="true">
          <DiamondFleuron />
          {dotDate && <span>{dotDate}</span>}
        </span>
        <p className="posts-epigraph-line">「{quote}」</p>
        <p className="posts-kicker">
          <span className="posts-kicker-lead">{displayTitle}</span>
          <time dateTime={post.published_at}>{chineseMonthDayLabel(post.published_at)}</time>
          {reading && <span>{reading}</span>}
        </p>
      </div>
    </Link>
  )
}

export function PostsFolioState({
  tone = 'editorial',
  code,
  codeLang,
  title,
  description,
  hint = '',
  actions = null,
}) {
  const isError = tone === 'error'
  return (
    <section
      className="posts-folio-state"
      data-tone={tone}
      role={isError ? 'alert' : 'status'}
      aria-live={isError ? 'assertive' : 'polite'}
    >
      {code && <p className="posts-folio-code" lang={codeLang}>{code}</p>}
      <h2 className="posts-folio-state-title">{title}</h2>
      {description && <p className="posts-folio-state-desc">{description}</p>}
      {hint && <p className="posts-folio-state-hint">{hint}</p>}
      {actions && <div className="posts-folio-state-actions">{actions}</div>}
      <div className="posts-folio-state-seal" aria-hidden="true">
        <span className="posts-folio-state-rule" />
        <DiamondFleuron />
      </div>
    </section>
  )
}

export function PostsColophon({
  page,
  loadedCount,
  totalCount,
  areaRef,
  titleRef,
  endNote = '',
}) {
  const { hasMore, loading, error, loadNextPage } = page
  const focusAfterLoad = useRef(null)

  function loadMore(event) {
    if (loading) return
    if (event.detail === 0 && areaRef.current) {
      focusAfterLoad.current = {
        button: event.currentTarget,
        index: areaRef.current.querySelectorAll('[data-post-id]').length,
      }
    }
    loadNextPage()
  }

  useLayoutEffect(() => {
    if (loading || !focusAfterLoad.current || !areaRef.current) return
    const { button, index } = focusAfterLoad.current
    focusAfterLoad.current = null
    const buttonRemoved = !button.isConnected
    const stillAtButton = document.activeElement === button
      || (buttonRemoved && document.activeElement === document.body)
    if (error || !stillAtButton) return

    const entries = areaRef.current.querySelectorAll('[data-post-id]')
    let target = entries[index]
    if (!target && buttonRemoved) target = entries[entries.length - 1] ?? titleRef.current
    target?.focus({ preventScroll: true })
    target?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
  }, [loading, error, loadedCount, areaRef, titleRef])

  function scrollTop() {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' })
  }

  const showPagerButton = hasMore || Boolean(error)
  const buttonLabel = error
    ? (loading ? '正在重试…' : '重试加载')
    : (loading ? '正在翻页…' : '更早的文章')
  const countLabel = endNote
    || (totalCount != null && loadedCount > 0 ? `已加载 ${loadedCount} / ${totalCount} 篇` : '')

  return (
    <div className="posts-colophon-zone">
      {(showPagerButton || countLabel) && (
        <div className="posts-pager-bar">
          <div className="posts-pager-action">
            {error && (
              <p className="posts-pager-error" role="alert">
                {`文章加载失败：${error.message || '请稍后再试。'}`}
              </p>
            )}
            {showPagerButton && (
              <button
                type="button"
                className="posts-btn-line"
                aria-disabled={loading}
                onClick={loadMore}
              >
                <span>{buttonLabel}</span>
                {!error && !loading && <span aria-hidden="true">↓</span>}
              </button>
            )}
          </div>
          {countLabel && <span className="posts-pager-note">{countLabel}</span>}
        </div>
      )}

      <footer className="posts-colophon">
        <span>映墨 · 时间为北京时间</span>
        <span className="posts-colophon-right">
          <button type="button" className="posts-colophon-top" onClick={scrollTop}>
            ↑ 回到顶部
          </button>
          <DiamondFleuron />
        </span>
      </footer>
    </div>
  )
}
