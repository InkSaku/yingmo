import { useLayoutEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useNavigationType } from 'react-router-dom'
import '@fontsource/noto-serif-sc/200.css'
import '@fontsource/noto-serif-sc/300.css'
import { Header } from '../app/Shell.jsx'
import { useAuth } from '../app/auth/use-auth.js'
import {
  clearReadingPosition,
  readingListLinkState,
  restoreReadingPosition,
  saveReadingPosition,
  scrollToTarget,
  scrollToTop,
} from '../app/readingPosition.js'
import { homeIndexRows, useHomeContents } from '../data/useHomeContents.js'
import { photoCaption } from '../data/albumLayout.js'
import { photoSourceTitle, postTime } from '../data/feedFormat.js'
import { formatHomeDate, homeExcerptLead, homePhotoSource, homeTitleIsLong, useHomeShowcase } from '../data/useHomeShowcase.js'
import { PublicImage, publicImageAspectRatio, publicImagePath } from '../media/PublicImage.jsx'
import { HomeCover } from '../ui/HomeCover.jsx'
import { HomeIndex } from '../ui/HomeIndex.jsx'
import { useArrival } from '../ui/useArrival.js'
import '../styles/home.css'

// 访客内页：目次之后是版权页，写明怎么读，再给登录和注册（D-109）。
function GuestImprint() {
  return (
    <section className="home-imprint" aria-label="版权页">
      <div className="home-wrap home-imprint-grid">
        <p className="home-imprint-name">映墨 <i lang="en">Yingmo.</i></p>
        <div>
          <dl className="home-imprint-list">
            <div><dt>收录</dt><dd>文章、随记与照片</dd></div>
            <div><dt>阅读</dt><dd>登录后阅读全文，照片看原比例正片</dd></div>
            <div><dt>注册</dt><dd>用邮箱注册，确认邮件后设置用户名和密码</dd></div>
            <div><dt>编年</dt><dd>按北京时间</dd></div>
          </dl>
          <div className="home-reading-actions home-imprint-actions">
            <Link className="home-action" to="/login">登录阅读 <span aria-hidden="true">→</span></Link>
            <Link className="home-text-link" to="/register">用邮箱注册</Link>
          </div>
        </div>
      </div>
    </section>
  )
}

function RetryButton({ resource }) {
  return (
    <button
      type="button"
      className="home-text-link"
      aria-disabled={resource.loading || undefined}
      onClick={resource.loading ? undefined : resource.reload}
    >
      {resource.loading ? '正在重试…' : '重试'}
    </button>
  )
}

function LatestPost({ latest, linkState, onOpen }) {
  const post = latest.items[0]
  const title = post?.title || '没有标题的文章'
  const date = postTime(post)
  const category = post?.category?.name
  const excerpt = homeExcerptLead(post?.content_excerpt)
  const waiting = latest.loading && !post && !latest.error
  const arrived = useArrival(waiting)

  return (
    <section className="home-first-page" aria-labelledby="home-latest-label" aria-busy={latest.loading}
      data-arrival={arrived || undefined}>
      <div className="home-reading-meta">
        <p id="home-latest-label">最近写的</p>
        {(date || category) && (
          <p className="home-reading-date">
            {date && <time dateTime={date}>{formatHomeDate(date)}</time>}
            {category && <span>{category}</span>}
          </p>
        )}
      </div>
      <div>
        {post ? (
          <>
            <h2 className="home-post-title" data-long={homeTitleIsLong(title) || undefined}>
              <Link to={post.url} state={linkState} data-home-entry="latest-title" onClick={onOpen}>{title}</Link>
            </h2>
            {excerpt && <p className="home-post-excerpt">{excerpt}</p>}
            <div className="home-reading-actions">
              <Link className="home-text-link" to={post.url} state={linkState} data-home-entry="latest-cta" onClick={onOpen}>
                读这一篇 <span aria-hidden="true">→</span>
              </Link>
              <Link className="home-text-link home-secondary-link" to="/posts" data-home-entry="latest-all" onClick={onOpen}>
                全部文章
              </Link>
            </div>
          </>
        ) : latest.error ? (
          <>
            <p className="home-state home-state--error" role="alert">文章暂时打不开。</p>
            <RetryButton resource={latest} />
          </>
        ) : waiting ? (
          <>
            <p className="ps-sr-only" role="status">正在加载文章…</p>
            <div className="wait-skel home-skel" aria-hidden="true">
              <div className="home-post-title"><i /></div>
              <div className="home-post-excerpt"><i /><i /><i /></div>
              <div className="home-reading-actions"><i /></div>
            </div>
          </>
        ) : (
          <p className="home-state" role="status">还没有发表文章。</p>
        )}
      </div>
    </section>
  )
}

// 照片：最新一张按原比例做主图，页边写日期、图名与出处，其余照片缩成印样接在「相册」前（D-111）。
function PhotoPrints({ photos, album, linkState, onOpen }) {
  const [lead, ...rest] = photos
  const ratio = lead ? publicImageAspectRatio(lead) ?? 3 / 2 : null
  const caption = lead ? photoCaption(lead) : ''
  const date = lead?.created_at
  const waiting = album.loading && !lead && !album.error
  const arrived = useArrival(waiting)

  return (
    <section className="home-photos" aria-labelledby="home-photos-title" aria-busy={album.loading}
      data-arrival={arrived || undefined}>
      <h2 id="home-photos-title" className="home-photos-label">照片</h2>
      <div className="home-photos-plate" data-portrait={ratio !== null && ratio < 1 ? true : undefined}>
        {lead ? (
          <PublicImage
            media={lead}
            alt={caption || photoSourceTitle(lead.post)}
            className="home-print-image"
            style={{ '--home-photo-ratio': ratio }}
          />
        ) : album.error ? (
          <>
            <p className="home-state home-state--error" role="alert">照片暂时打不开。</p>
            <RetryButton resource={album} />
          </>
        ) : waiting ? (
          <>
            <p className="ps-sr-only" role="status">正在加载照片…</p>
            <div className="wait-skel home-skel" aria-hidden="true"><i className="home-skel-plate" /></div>
          </>
        ) : (
          <p className="home-state" role="status">还没放照片。</p>
        )}
      </div>
      <div className="home-photos-foot">
        {date && <time className="home-photos-date" dateTime={date}>{formatHomeDate(date)}</time>}
        {caption && <p className="home-photos-title">{caption}</p>}
        {lead?.post?.url && (
          <p className="home-photos-source">
            <Link to={lead.post.url} state={linkState} data-home-entry="photo-source" onClick={onOpen}>
              {homePhotoSource(lead.post)}
            </Link>
          </p>
        )}
        <Link className="home-photos-more" to="/album" data-home-entry="photo-album" onClick={onOpen}>
          {rest.length > 0 && (
            <span className="home-photos-sheet" aria-hidden="true">
              {rest.map((photo) => <PublicImage key={photo.id} media={photo} alt="" className="home-photos-print" thumbnailOnly />)}
            </span>
          )}
          <span className="home-text-link">相册 <span aria-hidden="true">→</span></span>
        </Link>
      </div>
    </section>
  )
}

export default function WelcomePage() {
  const { status, user } = useAuth()
  const signedIn = status === 'authenticated'
  const { hash, key } = useLocation()
  const navigate = useNavigate()
  const navigationType = useNavigationType()
  const page = useRef(null)
  const cover = useRef(null)
  const inner = useRef(null)
  const [pastCover, setPastCover] = useState(false)
  const [scrolledCover, setScrolledCover] = useState(false)
  const [savedPosition] = useState(() => window.history.state?.yingmoHome)
  const pendingReturn = useRef(navigationType === 'POP' ? savedPosition : null)
  const { latest, album } = useHomeShowcase(signedIn)
  const guestIndex = useHomeContents(status === 'guest')
  const photos = signedIn ? album.items.filter(publicImagePath) : []
  const homeLinkState = readingListLinkState('/')
  const homeReady = signedIn ? (!latest.loading && !album.loading) : !guestIndex.loading

  useLayoutEffect(() => {
    const element = cover.current
    const header = page.current?.querySelector('.site-header')
    if (!element || !header) return
    let frame = 0

    function update() {
      frame = 0
      const past = element.getBoundingClientRect().bottom <= header.offsetHeight + 1
      setPastCover(past)
      // 封面里往下滚，书眉先加暗纱，大字「映墨」不再从站名底下穿过（D-109）。
      setScrolledCover(!past && window.scrollY > 24)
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
  }, [])

  useLayoutEffect(() => {
    if (hash === '#latest') {
      void navigate('/posts', { replace: true })
      return
    }
    if (hash === '#top') {
      window.scrollTo({ top: 0, behavior: 'instant' })
      document.getElementById('top')?.focus({ preventScroll: true })
      return
    }
    if (hash) {
      const target = document.getElementById(hash.slice(1))
      target?.scrollIntoView({ behavior: 'instant' })
      if (hash === '#inner') target?.focus({ preventScroll: true })
      return
    }
    // 浏览器后退回到首页时保留离开前的位置（配合 D-112 缓存），不强行拉回页顶。
    if (navigationType === 'POP') return
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [hash, key, navigate, navigationType])

  useLayoutEffect(() => {
    const saved = pendingReturn.current
    if (!saved || !homeReady) return
    pendingReturn.current = null
    const target = saved.key
      ? page.current?.querySelector(`[data-home-entry="${CSS.escape(saved.key)}"]`)
      : null
    if (target) {
      restoreReadingPosition(target, saved.offset)
    } else if (Number.isFinite(saved.scrollY) && saved.scrollY > 0) {
      window.scrollTo({ top: saved.scrollY, behavior: 'instant' })
    }
  }, [homeReady])

  function rememberHomeEntry(event) {
    const entry = event.currentTarget
    saveReadingPosition(event, 'yingmoHome', {
      key: entry.dataset.homeEntry || '',
      offset: entry.getBoundingClientRect().top,
      scrollY: window.scrollY,
    })
  }

  function readInner() {
    scrollToTarget(inner.current)
  }

  function backToTop() {
    clearReadingPosition('yingmoHome')
    scrollToTop(document.getElementById('top'))
  }

  return (
    <div className="home-page" data-reader={signedIn || undefined} ref={page}>
      <Header variant="cinema" navigation pastCover={pastCover} scrolled={scrolledCover} />
      <main id="top" tabIndex={-1}>
        <section className="home-cover" ref={cover} aria-label="映墨封面">
          <HomeCover
            key={signedIn ? user?.id ?? 'reader' : 'guest'}
            signedIn={signedIn}
            photos={photos.slice(3, 5)}
            onReadInner={readInner}
          />
        </section>
        <div className="home-inner" id="inner" ref={inner} tabIndex={-1}>
          {signedIn ? (
            <div className="home-wrap">
              <LatestPost latest={latest} linkState={homeLinkState} onOpen={rememberHomeEntry} />
              <PhotoPrints photos={photos.slice(0, 3)} album={album} linkState={homeLinkState} onOpen={rememberHomeEntry} />
            </div>
          ) : (
            <>
              <HomeIndex rows={homeIndexRows(guestIndex.contents)} busy={guestIndex.loading} onOpen={rememberHomeEntry} />
              <GuestImprint />
            </>
          )}
        </div>
      </main>
      <footer className="home-wrap">
        <div className="home-colophon">
          <button type="button" className="home-colophon-brand" onClick={backToTop}>
            映墨 <i lang="en">Yingmo.</i>
          </button>
          <div className="home-colophon-links">
            {signedIn && <Link className="home-text-link" to="/about">关于</Link>}
            <button type="button" className="home-text-link" onClick={backToTop}>
              回到顶部 <span aria-hidden="true">↑</span>
            </button>
            <span className="home-book-flower" aria-hidden="true" />
          </div>
        </div>
      </footer>
    </div>
  )
}
