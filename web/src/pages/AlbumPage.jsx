import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { restoreReadingPosition, saveReadingPosition } from '../app/readingPosition.js'
import { Header } from '../app/Shell.jsx'
import {
  frameAspectRatio,
  frameNumber,
  groupAlbumByMonth,
  groupAlbumRolls,
  groupAllAlbumRolls,
  needsContainFit,
  photoCaption,
  ratioLabel,
  summarizeAlbum,
} from '../data/albumLayout.js'
import { dateLabel, photoSourceTitle } from '../data/feedFormat.js'
import { useAlbum } from '../data/useAlbum.js'
import { GalleryPhoto, PhotoGallery, usePhotoGalleryOpen } from '../media/PhotoGallery.jsx'
import { PublicImage } from '../media/PublicImage.jsx'
import { useReveal, useSettle } from '../motion/usePaperMotion.js'
import { AlbumFilmstripDock } from '../ui/AlbumFilmstripDock.jsx'
import { InkArrow } from '../ui/InkArrow.jsx'
import { PaginationButton } from '../ui/PaginationButton.jsx'
import { CameraSticker, State } from '../ui/Primitives.jsx'
import { SiteFooter } from '../ui/SiteFooter.jsx'
import { StudioInkMark } from '../ui/StudioInkMarks.jsx'
import '../styles/album.css'

const VIEW_STORAGE_KEY = 'yingmo-album-view'
const VALID_VIEWS = new Set(['editorial', 'stacks', 'contact'])

function readInitialView(savedView) {
  if (VALID_VIEWS.has(savedView)) return savedView
  try {
    const stored = sessionStorage.getItem(VIEW_STORAGE_KEY)
    return VALID_VIEWS.has(stored) ? stored : 'editorial'
  } catch {
    return 'editorial'
  }
}

/* 粗墨回形针（偶数叠卡装订件，承接 ink-cut 手工文具语言） */
function PaperclipMark() {
  return (
    <svg className="album-stack-clip" viewBox="0 0 28 54" fill="none" aria-hidden="true" focusable="false">
      <path
        d="M19 16V37C19 42.5 14.5 47 9 47C3.5 47 2 42.5 2 37V12C2 6.5 6.5 2 12 2C17.5 2 22 6.5 22 12V35C22 38.6 19.1 41.5 15.5 41.5C11.9 41.5 9 38.6 9 35V15"
        stroke="#141414"
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function LocationStamp({ location }) {
  if (!location) return null
  return (
    <span className="album-loc-stamp" title={`拍摄地点：${location}`}>
      <span className="album-loc-dot" aria-hidden="true" />
      <span>{location}</span>
    </span>
  )
}

function AlbumLeadCard({ photo, totalInPost, onOpenSource }) {
  const openPhoto = usePhotoGalleryOpen()
  const title = photoSourceTitle(photo.post)
  const caption = photoCaption(photo)
  const ratio = frameAspectRatio(photo, 0.85, 1.85)
  const aspectTag = ratioLabel(photo)
  const isNote = photo.post.post_type === 'note'

  return (
    <section className="album-lead ps-reveal" aria-label="最近定格">
      <div className="album-lead-media">
        <GalleryPhoto
          media={photo}
          alt={photo.alt_text || photo.caption || title}
          className="album-photo album-lead-photo"
          style={{ '--album-ratio': ratio }}
          eager
        />
        <span className="album-frame-pill album-pure-dim" aria-hidden="true">
          {frameNumber(0)}{aspectTag ? ` · ${aspectTag}` : ''}
        </span>
      </div>

      <div className="album-lead-meta album-pure-dim">
        <p className="album-lead-kicker">
          <span className="wood-stamp-tag is-accent">最近定格</span>
          <time dateTime={photo.created_at}>{dateLabel(photo.created_at)}</time>
          {photo.post.location && <LocationStamp location={photo.post.location} />}
          {isNote && (
            <>
              <span aria-hidden="true">·</span>
              <span>随记</span>
            </>
          )}
        </p>

        <h2 className="album-lead-title" data-long={title.length > 26 || undefined}>{title}</h2>

        {caption && <p className="album-lead-caption">{caption}</p>}

        {!caption && totalInPost > 1 && (
          <p className="album-lead-note">这一篇共收录 {totalInPost} 张画面，点开灯箱即可逐帧翻看。</p>
        )}

        <div className="album-lead-actions">
          <button
            type="button"
            className="wood-cta album-lead-cta"
            onClick={(event) => openPhoto?.(photo.id, event)}
          >
            <span>{totalInPost > 1 ? '检视这一卷' : '查看大图'}</span>
            <span className="wood-cta-arrow" aria-hidden="true"><InkArrow size={15} /></span>
          </button>

          <Link
            className="wood-bookmark-link album-source-bookmark"
            to={photo.post.url}
            aria-label={`阅读原文：${title}`}
            onClick={(event) => onOpenSource(event, photo.id)}
          >
            <span className="wood-bookmark-plate" aria-hidden="true">
              <StudioInkMark name="article" size={18} />
            </span>
            <span>读原文</span>
            <span className="album-link-arrow" aria-hidden="true">→</span>
          </Link>
        </div>
      </div>
    </section>
  )
}

function AlbumRollTile({ tile }) {
  const { photo, code, ratio, ratioText, caption, span, rowKind, isPortrait } = tile
  const title = photoSourceTitle(photo.post)
  const useAdaptiveDisplay = span >= 7 || rowKind === 'panorama'

  return (
    <figure
      className="album-roll-tile ps-reveal"
      data-span={span}
      data-row-kind={rowKind}
      data-portrait={isPortrait || undefined}
    >
      <GalleryPhoto
        media={photo}
        alt={photo.alt_text || photo.caption || title}
        className="album-photo album-roll-photo"
        style={{ '--album-ratio': ratio }}
        thumbnailOnly={!useAdaptiveDisplay}
      />
      <figcaption className="album-tile-foot album-pure-dim">
        <span className="album-tile-caption">{caption || (rowKind === 'panorama' ? '全景原幅' : '')}</span>
        <span className="album-tile-code">{code}{ratioText ? ` · ${ratioText}` : ''}</span>
      </figcaption>
    </figure>
  )
}

function AlbumSoloSpread({ roll, onOpenSource }) {
  const item = roll.items[0]
  const { photo, code, ratio, ratioText, caption, isPortrait, isPanorama } = item
  const title = photoSourceTitle(roll.post)
  const isNote = roll.post.post_type === 'note'

  return (
    <article
      className="album-solo ps-reveal"
      data-portrait={isPortrait || undefined}
      data-panorama={isPanorama || undefined}
    >
      <div className="album-solo-media">
        <GalleryPhoto
          media={photo}
          alt={photo.alt_text || photo.caption || title}
          className="album-photo album-solo-photo"
          style={{ '--album-ratio': ratio }}
        />
      </div>

      <div className="album-solo-aside album-pure-dim">
        <div className="album-solo-top">
          {roll.dayNum && <span className="album-roll-day" aria-hidden="true">{roll.dayNum}</span>}
          <span className="album-tile-code">{code}{ratioText ? ` · ${ratioText}` : ''}</span>
        </div>

        <p className="album-roll-sub">
          <time dateTime={photo.created_at}>{roll.dayLabel}</time>
          {roll.post.location && <LocationStamp location={roll.post.location} />}
          {isNote && (
            <>
              <span aria-hidden="true">·</span>
              <span>随记</span>
            </>
          )}
          {roll.continuedFromLead && <span className="wood-stamp-tag">同篇余下</span>}
        </p>

        <h3 className="album-roll-title">{title}</h3>
        {caption && <p className="album-solo-caption">{caption}</p>}

        <Link
          className="wood-bookmark-link album-source-bookmark album-solo-link"
          to={roll.post.url}
          aria-label={`阅读原文：${title}`}
          onClick={(event) => onOpenSource(event, photo.id)}
        >
          <span className="wood-bookmark-plate" aria-hidden="true">
            <StudioInkMark name="article" size={18} />
          </span>
          <span>回到这一篇</span>
          <span className="album-link-arrow" aria-hidden="true">→</span>
        </Link>
      </div>
    </article>
  )
}

function AlbumRoll({ roll, onOpenSource }) {
  if (roll.items.length === 1) {
    return <AlbumSoloSpread roll={roll} onOpenSource={onOpenSource} />
  }

  const title = photoSourceTitle(roll.post)
  const firstId = roll.items[0].photo.id
  const isNote = roll.post.post_type === 'note'
  const countLabel = roll.continuedFromLead
    ? `同篇余下 ${roll.items.length} 张`
    : `共 ${roll.items.length} 张`

  return (
    <section className="album-roll" aria-label={title}>
      <header className="album-roll-head ps-reveal album-pure-dim">
        <div className="album-roll-head-main">
          {roll.dayNum && <span className="album-roll-day" aria-hidden="true">{roll.dayNum}</span>}
          <div className="album-roll-heading">
            <h3 className="album-roll-title">{title}</h3>
            <p className="album-roll-sub">
              <time dateTime={roll.createdAt}>{roll.dayLabel}</time>
              {roll.post.location && <LocationStamp location={roll.post.location} />}
              {isNote && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>随记</span>
                </>
              )}
              <span className="wood-stamp-tag">{countLabel}</span>
            </p>
          </div>
        </div>

        <Link
          className="wood-bookmark-link album-source-bookmark"
          to={roll.post.url}
          aria-label={`阅读原文：${title}`}
          onClick={(event) => onOpenSource(event, firstId)}
        >
          <span className="wood-bookmark-plate" aria-hidden="true">
            <StudioInkMark name="article" size={18} />
          </span>
          <span>回到这一篇</span>
          <span className="album-link-arrow" aria-hidden="true">→</span>
        </Link>
      </header>

      <div className="album-roll-grid">
        {roll.tiles.map((tile) => <AlbumRollTile key={tile.photo.id} tile={tile} />)}
      </div>
    </section>
  )
}

/* 按卷叠卡（借鉴 @SashaMozdir：暖纸点阵桌台 + 回形针 / 电光蓝胶带 + 悬停扇开） */
function AlbumStackCard({ roll, rollIndex, onOpenSource }) {
  const openPhoto = usePhotoGalleryOpen()
  const title = photoSourceTitle(roll.post)
  const front = roll.items[0]
  const back1 = roll.items[1] ?? null
  const back2 = roll.items[2] ?? null
  const count = roll.items.length
  const useTape = rollIndex % 2 === 1
  const isNote = roll.post.post_type === 'note'

  return (
    <article className="album-stack-card ps-reveal">
      <button
        type="button"
        className="album-stack-deck album-photo"
        data-photo-id={front.photo.id}
        data-roll-post-id={roll.post?.id}
        data-count={count > 1 ? 'multi' : 'single'}
        aria-haspopup="dialog"
        aria-label={`打开「${title}」这一卷（共 ${count} 张）`}
        onClick={(event) => openPhoto?.(front.photo.id, event)}
      >
        {back2 && (
          <span className="album-stack-layer album-stack-layer--back2" aria-hidden="true">
            <PublicImage
              media={back2.photo}
              alt=""
              className={needsContainFit(back2.photo) ? 'is-contain' : ''}
              thumbnailOnly
            />
          </span>
        )}
        {back1 && (
          <span className="album-stack-layer album-stack-layer--back1" aria-hidden="true">
            <PublicImage
              media={back1.photo}
              alt=""
              className={needsContainFit(back1.photo) ? 'is-contain' : ''}
              thumbnailOnly
            />
          </span>
        )}

        <span className="album-stack-layer album-stack-layer--front">
          <PublicImage
            media={front.photo}
            alt={front.photo.alt_text || front.photo.caption || title}
            className={needsContainFit(front.photo) ? 'is-contain' : ''}
            thumbnailOnly
          />
          {useTape ? <span className="album-stack-tape" aria-hidden="true" /> : <PaperclipMark />}
          {count > 1 && <span className="album-stack-badge" aria-hidden="true">{count}</span>}
        </span>
      </button>

      <div className="album-stack-meta album-pure-dim">
        <div className="album-stack-kicker">
          <time dateTime={roll.createdAt}>{roll.dayLabel}</time>
          <span className="album-tile-code">{front.code}{count > 1 ? ` – ${roll.items[count - 1].code}` : ''}</span>
          {isNote && <span>随记</span>}
        </div>
        <h3 className="album-stack-title">{title}</h3>
        <div className="album-stack-foot">
          {roll.post.location ? <LocationStamp location={roll.post.location} /> : <span />}
          <Link
            className="album-stack-source"
            to={roll.post.url}
            aria-label={`阅读原文：${title}`}
            onClick={(event) => onOpenSource(event, front.photo.id)}
          >
            <span>读原文</span>
            <span className="album-link-arrow" aria-hidden="true">→</span>
          </Link>
        </div>
      </div>
    </article>
  )
}

function AlbumRollStacks({ months, onOpenSource }) {
  let seq = 0
  return (
    <div className="album-surface-dots album-stacks-board">
      {months.map((month) => (
        <section className="album-month-group" key={month.key} aria-label={month.label}>
          <div className="album-month-head album-pure-dim">
            <h2 className="album-month-label">{month.label}</h2>
            <span className="album-month-rule" aria-hidden="true" />
            <span className="album-month-tag" aria-hidden="true">
              {month.rolls.length} {month.rolls.length === 1 ? 'STACK' : 'STACKS'} · {month.frameCount} {month.frameCount === 1 ? 'FRAME' : 'FRAMES'}
            </span>
          </div>

          <div className="album-stacks-grid">
            {month.rolls.map((roll) => {
              const currentSeq = seq
              seq += 1
              return <AlbumStackCard key={roll.key} roll={roll} rollIndex={currentSeq} onOpenSource={onOpenSource} />
            })}
          </div>
        </section>
      ))}
    </div>
  )
}

function AlbumContactSheet({ months, onOpenSource }) {
  return (
    <div className="album-surface-dots album-sheets">
      {months.map((month) => (
        <section className="album-month-group" key={month.key} aria-label={month.label}>
          <div className="album-month-head album-pure-dim">
            <h2 className="album-month-label">{month.label}</h2>
            <span className="album-month-rule" aria-hidden="true" />
            <span className="album-month-tag" aria-hidden="true">
              CONTACT SHEET · {month.items.length} {month.items.length === 1 ? 'FRAME' : 'FRAMES'}
            </span>
          </div>

          <ul className="album-sheet-grid">
            {month.items.map(({ photo, code, ratioText }) => {
              const title = photoSourceTitle(photo.post)
              return (
                <li className="album-sheet-cell ps-reveal" key={photo.id}>
                  <div className="album-sprockets" aria-hidden="true">
                    <i /><i /><i /><i /><i />
                  </div>
                  <GalleryPhoto
                    media={photo}
                    alt={photo.alt_text || photo.caption || title}
                    className="album-photo album-sheet-photo"
                    thumbnailOnly
                  />
                  <div className="album-sheet-foot album-pure-dim">
                    <span className="album-sheet-code" title={ratioText || undefined}>{code}</span>
                    <Link
                      className="album-sheet-source"
                      to={photo.post.url}
                      aria-label={`阅读原文：${title}`}
                      onClick={(event) => onOpenSource(event, photo.id)}
                    >
                      <span>{title}</span>
                      <span className="album-link-arrow" aria-hidden="true">→</span>
                    </Link>
                  </div>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </div>
  )
}

export default function AlbumPage() {
  const root = useRef(null)
  const main = useRef(null)
  const title = useRef(null)
  const footerWrap = useRef(null)
  const [returnPosition] = useState(() => window.history.state?.yingmoAlbum)
  const pendingReturn = useRef(returnPosition)
  const [view, setView] = useState(() => readInitialView(returnPosition?.view))
  const [pureMode, setPureMode] = useState(false)
  const page = useAlbum(returnPosition?.count)
  const { items, error, loading } = page

  const photos = useMemo(() => items.map((media) => ({ media, post: media.post })), [items])
  const summary = useMemo(() => summarizeAlbum(items), [items])
  const lead = items[0] ?? null
  const leadPostCount = useMemo(() => {
    if (!lead) return 0
    return items.filter((item) => item.post?.id === lead.post?.id).length
  }, [items, lead])
  const rollMonths = useMemo(() => groupAlbumRolls(items, lead ? 1 : 0), [items, lead])
  const allRollMonths = useMemo(() => groupAllAlbumRolls(items), [items])
  const sheetMonths = useMemo(() => groupAlbumByMonth(items), [items])

  useSettle(root)
  useReveal(root)

  useLayoutEffect(() => {
    if (!returnPosition) window.scrollTo({ top: 0, behavior: 'instant' })
  }, [returnPosition])

  useLayoutEffect(() => {
    const position = pendingReturn.current
    if (!position || loading || error) return
    pendingReturn.current = null
    const photo = main.current?.querySelector(`[data-photo-id="${position.photoId}"]`)
    if (photo) restoreReadingPosition(photo, position.offset)
    else title.current?.focus({ preventScroll: true })
  }, [loading, error, view])

  useEffect(() => {
    if (!pureMode) return undefined
    function handleKeyDown(event) {
      if (event.key !== 'Escape') return
      if (document.querySelector('.photo-lightbox[open]')) return
      setPureMode(false)
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [pureMode])

  function changeView(nextView) {
    setView(nextView)
    try {
      sessionStorage.setItem(VIEW_STORAGE_KEY, nextView)
    } catch { /* ignore storage restrictions */ }
  }

  function rememberPhoto(event, photoId) {
    const photo = main.current?.querySelector(`[data-photo-id="${photoId}"]`)
    if (!photo) return
    const top = photo.getBoundingClientRect().top
    const offset = top >= 0 && top < window.innerHeight ? top : window.innerHeight / 4
    saveReadingPosition(event, 'yingmoAlbum', { photoId, offset, count: items.length, view })
  }

  const countPrefix = page.hasMore ? `已展开 ${summary.photoCount} 张` : `共 ${summary.photoCount} 张`
  const metaParts = [countPrefix]
  if (summary.monthCount > 1) metaParts.push(`跨越 ${summary.monthCount} 个月`)
  if (summary.postCount > 0) metaParts.push(`来自 ${summary.postCount} 篇记录`)

  return (
    <div className="paper album-shell" ref={root} data-pure={pureMode || undefined}>
      <Header navigation />
      <main ref={main} className="ps-container album-page" id="main" tabIndex={-1}>
        <header className="album-hero">
          <h1 ref={title} tabIndex={-1} className="ps-page-title album-hero-title">
            <span className="album-title-top">
              <span className="album-pure-dim">相册</span>
              <button
                type="button"
                className="album-camera-trigger"
                aria-pressed={pureMode}
                aria-label={pureMode ? '退出沉浸取景模式' : '开启沉浸取景模式，淡隐页面文字专注看图'}
                onClick={() => setPureMode((on) => !on)}
              >
                <CameraSticker className="album-sticker" tilt="-7deg" />
                <span className="album-camera-tip" aria-hidden="true">
                  {pureMode ? '沉浸取景中 · 点此或按 Esc 退出' : '点一下 · 沉浸取景'}
                </span>
              </button>
            </span>
            <span className="ps-line-mask album-title-mask album-pure-dim">
              <span className="album-title-bottom ps-rise">留下的画面</span>
            </span>
          </h1>

          <div className="album-intro-bar ps-fade-up album-pure-dim">
            <div className="album-intro-copy">
              <p>文章和随记里的照片。点开大图，也能回到写下它的那一篇。</p>
              {items.length > 0 && (
                <p className="album-count" aria-live="polite">{metaParts.join(' · ')}</p>
              )}
            </div>

            {items.length > 0 && (
              <div className="wood-seg album-view-seg" role="group" aria-label="相册浏览视图">
                <button
                  type="button"
                  className="wood-seg-btn"
                  aria-pressed={view === 'editorial'}
                  onClick={() => changeView('editorial')}
                >
                  画册成卷
                </button>
                <button
                  type="button"
                  className="wood-seg-btn"
                  aria-pressed={view === 'stacks'}
                  onClick={() => changeView('stacks')}
                >
                  叠卡成摞
                </button>
                <button
                  type="button"
                  className="wood-seg-btn"
                  aria-pressed={view === 'contact'}
                  onClick={() => changeView('contact')}
                >
                  胶片印样
                </button>
              </div>
            )}
          </div>
        </header>

        <div className="album-content">
          {items.length > 0 && (
            <PhotoGallery as="div" className="album-gallery" photos={photos} onOpenSource={rememberPhoto}>
              {view === 'editorial' && (
                <>
                  {lead && (
                    <AlbumLeadCard
                      photo={lead}
                      totalInPost={leadPostCount}
                      onOpenSource={rememberPhoto}
                    />
                  )}

                  {rollMonths.length > 0 && (
                    <div className="album-months">
                      {rollMonths.map((month) => (
                        <section className="album-month-group" key={month.key} aria-label={month.label}>
                          <div className="album-month-head album-pure-dim">
                            <h2 className="album-month-label">{month.label}</h2>
                            <span className="album-month-rule" aria-hidden="true" />
                            <span className="album-month-tag" aria-hidden="true">
                              {month.frameCount} {month.frameCount === 1 ? 'FRAME' : 'FRAMES'} · {month.rolls.length} {month.rolls.length === 1 ? 'ROLL' : 'ROLLS'}
                            </span>
                          </div>
                          <div className="album-month-rolls">
                            {month.rolls.map((roll) => (
                              <AlbumRoll key={roll.key} roll={roll} onOpenSource={rememberPhoto} />
                            ))}
                          </div>
                        </section>
                      ))}
                    </div>
                  )}
                </>
              )}

              {view === 'stacks' && (
                <AlbumRollStacks months={allRollMonths} onOpenSource={rememberPhoto} />
              )}

              {view === 'contact' && (
                <AlbumContactSheet months={sheetMonths} onOpenSource={rememberPhoto} />
              )}
            </PhotoGallery>
          )}

          {loading && !items.length && (
            <p className="ps-body ps-muted album-status" role="status">正在展开照片…</p>
          )}
          {error && <div className="album-status"><State kind="error">照片加载失败。{error.message}</State></div>}
          {!loading && !error && items.length === 0 && (
            <div className="album-status"><State>相册还没有照片。</State></div>
          )}

          <PaginationButton
            page={page}
            count={items.length}
            areaRef={main}
            entrySelector=".album-photo"
            titleRef={title}
            className="album-more album-pure-dim"
          />
        </div>

        <div ref={footerWrap} className="album-pure-dim">
          <SiteFooter />
        </div>
      </main>

      <AlbumFilmstripDock
        items={items}
        view={view}
        mainRef={main}
        footerRef={footerWrap}
        pureMode={pureMode}
        onTogglePure={() => setPureMode((on) => !on)}
      />
    </div>
  )
}
