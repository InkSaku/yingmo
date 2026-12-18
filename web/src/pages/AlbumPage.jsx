import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  clearReadingPosition, readingListLinkState, replaceReadingPosition,
  restoreReadingPosition, saveReadingPosition, scrollToTop,
} from '../app/readingPosition.js'
import { Header } from '../app/Shell.jsx'
import { groupAlbumByMonth } from '../data/albumLayout.js'
import { useAlbum } from '../data/useAlbum.js'
import { PhotoGallery } from '../media/PhotoGallery.jsx'
import { AlbumArcStage } from '../ui/AlbumArcStage.jsx'
import { AlbumCleanWall } from '../ui/AlbumCleanWall.jsx'
import { AlbumFocusCard } from '../ui/AlbumFocusCard.jsx'
import { FolioMark } from '../ui/FolioMark.jsx'
import { PaginationButton } from '../ui/PaginationButton.jsx'
import { Soft } from '../ui/Soft.jsx'
import { useArrival } from '../ui/useArrival.js'
import '../styles/album.css'

const VIEW_STORAGE_KEY = 'yingmo-album-view'
const VALID_VIEWS = new Set(['arc', 'grid'])

function readInitialView(savedView) {
  if (VALID_VIEWS.has(savedView)) return savedView
  try {
    const stored = sessionStorage.getItem(VIEW_STORAGE_KEY)
    if (VALID_VIEWS.has(stored)) return stored
  } catch { /* 浏览器可能禁用本地会话存储。 */ }
  return 'arc'
}

// 照片在路上（D-117、D-201）：照着当前的浏览方式排出三张相纸或两行印样，相纸上先浮出潜影。
const ALBUM_SKEL_ROWS = [[1.5, .75, 1.33], [1, 1.5, .8]]

function AlbumSkeleton({ view }) {
  return (
    <>
      <p className="ps-sr-only" role="status">正在加载照片…</p>
      {view === 'grid' ? (
        <div className="wait-skel album-wall album-wrap" aria-hidden="true">
          <p className="album-wall-month-head"><span className="album-wall-year"><Soft chars={2} /></span><Soft chars={3} turn={1} /></p>
          {ALBUM_SKEL_ROWS.map((row, index) => (
            <div key={index} className="album-skel-row">
              {row.map((grow, tile) => <i key={tile} className="latent" style={{ flexGrow: grow }} />)}
            </div>
          ))}
        </div>
      ) : (
        <div className="wait-skel album-turning" aria-hidden="true">
          <div className="album-wheel">
            {[-1, 1, 0].map((offset) => (
              <div key={offset} className="album-print album-skel-print" data-slot={offset ? 'side' : 'center'}
                style={{ '--album-ratio': 3 / 2, '--album-offset': offset, '--album-distance': Math.abs(offset) }}>
                <i className="latent" />
              </div>
            ))}
          </div>
          <div className="album-wheel-caption">
            <div className="album-caption-text">
              <span className="album-frame-count"><Soft chars={2} turn={1} /></span>
              <span className="album-wheel-name"><Soft chars={6} turn={2} /></span>
              <span className="album-date"><Soft chars={5} turn={3} /></span>
            </div>
          </div>
        </div>
      )}
    </>
  )
}

function AlbumState({ error, loading, onRetry }) {
  return (
    <section className="album-state album-wrap">
      <div role={error ? 'alert' : undefined}>
        {(error?.status || !error) && <p className="album-state-code">{error ? error.status : 0}</p>}
        <h2>{error ? '相册没加载出来' : '还没有照片'}</h2>
      </div>
      {error ? (
        <button type="button" className="album-state-action" aria-disabled={loading} onClick={onRetry}>
          {loading ? '正在重试…' : '重新加载'}
        </button>
      ) : <Link className="album-state-action" to="/">回到首页</Link>}
      <FolioMark className="album-state-mark" />
    </section>
  )
}

export default function AlbumPage() {
  const main = useRef(null)
  const title = useRef(null)
  const focusAfterRetry = useRef(false)
  const [returnPosition] = useState(() => window.history.state?.yingmoAlbum)
  const pendingReturn = useRef(returnPosition)
  const [view, setView] = useState(() => readInitialView(returnPosition?.view))
  const [selectedId, setSelectedId] = useState(returnPosition?.photoId)
  const [focusOpen, setFocusOpen] = useState(false)
  const page = useAlbum(returnPosition?.count)
  const { items, error, loading, hasMore, loadNextPage } = page
  const waiting = loading && !error && items.length === 0
  const arrived = useArrival(waiting)

  // 序号会随新照片加入而改变，按照片本身定位。原图已撤下时回到第一张。
  const selectedIndex = selectedId == null ? -1 : items.findIndex((item) => String(item.id) === selectedId)
  const activeIndex = Math.max(0, selectedIndex)
  const activeId = items[activeIndex]?.id
  const selectPhoto = useCallback((index) => setSelectedId(String(items[index].id)), [items])
  const loop = !hasMore && items.length >= 5
  const photos = useMemo(() => items.map((media) => ({ media, post: media.post })), [items])
  const months = useMemo(() => groupAlbumByMonth(items), [items])
  const sourceLinkState = readingListLinkState('/album')

  useLayoutEffect(() => {
    if (!returnPosition) window.scrollTo({ top: 0, behavior: 'instant' })
  }, [returnPosition])

  // 书眉、索引和浏览器前进后退均可离开相册，选图时就替换当前历史条目。
  useLayoutEffect(() => {
    if (activeId == null) {
      if (!loading && !error) clearReadingPosition('yingmoAlbum')
      return
    }
    const saved = window.history.state?.yingmoAlbum
    const photoId = String(activeId)
    if (saved?.photoId === photoId && saved.count === items.length && saved.view === view && saved.offset == null) return
    replaceReadingPosition('yingmoAlbum', { photoId, count: items.length, view })
  }, [activeId, items.length, view, loading, error])

  // 翻看需要取齐照片元数据。图像仍从相邻相纸或可见画墙按需加载。
  useEffect(() => {
    if (view === 'arc' && hasMore && !loading && !error) void loadNextPage()
  }, [view, hasMore, loading, error, loadNextPage])

  useLayoutEffect(() => {
    const position = pendingReturn.current
    if (!position || loading || error) return undefined
    const frame = requestAnimationFrame(() => {
      pendingReturn.current = null
      const target = selectedIndex >= 0 ? main.current?.querySelector('[data-index="' + selectedIndex + '"]') : null
      if (target && Number.isFinite(position.offset)) restoreReadingPosition(target, position.offset)
      else if (target) target.focus({ preventScroll: true })
      else {
        window.scrollTo({ top: 0, behavior: 'instant' })
        title.current?.focus({ preventScroll: true })
      }
    })
    return () => cancelAnimationFrame(frame)
  }, [loading, error, selectedIndex])

  useLayoutEffect(() => {
    if (loading || !focusAfterRetry.current) return
    focusAfterRetry.current = false
    if (!error && document.activeElement === document.body) {
      const target = main.current?.querySelector('.album-print[data-slot="center"], .album-tile') ?? title.current
      target?.focus()
    }
  }, [loading, error])

  function changeView(nextView) {
    setView(nextView)
    try {
      sessionStorage.setItem(VIEW_STORAGE_KEY, nextView)
    } catch { /* 浏览器可能禁用本地会话存储。 */ }
  }

  function openPhoto(index) {
    selectPhoto(index)
    setFocusOpen(true)
  }

  function closePhoto() {
    setFocusOpen(false)
    requestAnimationFrame(() => {
      const target = main.current?.querySelector('[data-index="' + activeIndex + '"]') ?? title.current
      target?.focus({ preventScroll: true })
      if (view === 'grid') target?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
    })
  }

  const syncLightboxPhoto = useCallback((photoId) => {
    if (photoId != null) setSelectedId(String(photoId))
  }, [])

  const rememberPhoto = useCallback((event, photoId) => {
    const index = items.findIndex((item) => item.id === photoId)
    const anchor = main.current?.querySelector('[data-index="' + index + '"]')
    const top = anchor?.getBoundingClientRect().top ?? -1
    const offset = top >= 0 && top < window.innerHeight ? top : window.innerHeight / 4
    saveReadingPosition(event, 'yingmoAlbum', { photoId: String(photoId), offset, count: items.length, view })
  }, [items, view])

  function retryAlbum(event) {
    if (loading) return
    focusAfterRetry.current = document.activeElement === event.currentTarget
    void loadNextPage()
  }

  return (
    <div className="album-shell">
      <Header navigation />
      <main ref={main} className="album-page" id="main" tabIndex={-1} aria-busy={waiting || undefined}
        data-arrival={arrived || undefined}>
        <header className="album-head album-wrap">
          <h1 ref={title} tabIndex={-1} className="album-title">
            相册
            {items.length > 0 && (
              <span className="album-count">{hasMore && '已加载 '}<span>{items.length}</span> 张</span>
            )}
          </h1>
          {items.length > 0 && (
            <div className="album-tabs" role="group" aria-label="相册浏览方式">
              <button type="button" className="album-tab" aria-pressed={view === 'arc'} onClick={() => changeView('arc')}>
                <span>翻看</span>
              </button>
              <button type="button" className="album-tab" aria-pressed={view === 'grid'} onClick={() => changeView('grid')}>
                <span>全览</span>
              </button>
            </div>
          )}
        </header>

        <div className="album-content">
          {items.length > 0 ? (
            <>
              <PhotoGallery
                photos={photos}
                onOpenSource={rememberPhoto}
                onClosePhoto={syncLightboxPhoto}
                sourceLinkState={sourceLinkState}
                lightboxVariant="album"
              >
                {view === 'arc' ? (
                  <AlbumArcStage
                    items={items}
                    loop={loop}
                    activeIndex={activeIndex}
                    onActiveChange={selectPhoto}
                    onOpen={openPhoto}
                    paused={focusOpen}
                  />
                ) : <AlbumCleanWall months={months} onOpen={openPhoto} />}
                {focusOpen && (
                  <AlbumFocusCard
                    items={items}
                    index={activeIndex}
                    loop={loop}
                    onIndexChange={selectPhoto}
                    onClosed={closePhoto}
                    onOpenSource={rememberPhoto}
                    sourceLinkState={sourceLinkState}
                  />
                )}
              </PhotoGallery>
              {(view === 'grid' || error) && (
                <PaginationButton
                  page={page}
                  count={items.length}
                  areaRef={main}
                  entrySelector={view === 'grid' ? '.album-tile' : '.album-print[data-slot="center"]'}
                  titleRef={title}
                  className="album-wrap album-more"
                  errorPrefix="照片加载失败。"
                  variant="paper"
                />
              )}
            </>
          ) : waiting ? <AlbumSkeleton view={view} /> : <AlbumState error={error} loading={loading} onRetry={retryAlbum} />}
        </div>

        <footer className="album-wrap">
          <div className="album-colophon">
            <p>© {new Date().getFullYear()} 映墨</p>
            <span className="album-colophon-tail">
              <button type="button" onClick={() => scrollToTop(title.current)}>↑ 回到顶部</button>
              <FolioMark />
            </span>
          </div>
        </footer>
      </main>
    </div>
  )
}
