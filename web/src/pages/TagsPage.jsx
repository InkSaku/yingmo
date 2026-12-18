import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Header } from '../app/Shell.jsx'
import {
  findReadingAnchor,
  prefersReducedMotion,
  readingListLinkState,
  restoreReadingPosition,
  saveReadingPosition,
  scrollToTop,
  useFocusAfterPending,
} from '../app/readingPosition.js'
import { photoCaption } from '../data/albumLayout.js'
import { groupTagsByInitial, INDEX_LETTERS } from '../data/taxonomy.js'
import { useAlbumPreview } from '../data/useAlbum.js'
import { useImage } from '../data/useImage.js'
import { useTaxonomyIndex } from '../data/useTaxonomy.js'
import { publicImagePath } from '../media/PublicImage.jsx'
import { BrowseIndexTabs } from '../ui/BrowseIndexTabs.jsx'
import { FolioMark } from '../ui/FolioMark.jsx'
import { Soft } from '../ui/Soft.jsx'
import { useArrival } from '../ui/useArrival.js'
import '../styles/tags.css'

function groupId(letter) {
  return `tag-index-${letter === '#' ? 'other' : letter}`
}

function TagLetterIndex({ groups, hash }) {
  const available = new Set(groups.map(({ letter }) => letter))
  const letters = available.has('#') ? [...INDEX_LETTERS, '#'] : INDEX_LETTERS

  return (
    <nav className="tags-letter-index" aria-label="按拼音首字母跳转">
      <p>按拼音跳转</p>
      <div className="tags-letter-links">
        {letters.map((letter) => {
          const anchor = '#' + groupId(letter)
          return available.has(letter)
            ? (
              <Link
                key={letter}
                to={anchor}
                replace
                aria-current={hash === anchor ? 'location' : undefined}
                aria-label={letter === '#' ? '跳到其他标签' : `跳到 ${letter} 组`}
              >
                {letter}
              </Link>
            )
            : <span key={letter} aria-hidden="true">{letter}</span>
        })}
      </div>
    </nav>
  )
}

function TagGroups({ groups, hash, listRef }) {
  const linkState = readingListLinkState('/tags')

  function rememberTag(event, tagId) {
    saveReadingPosition(event, 'yingmoTagIndex', {
      tagId,
      offset: event.currentTarget.getBoundingClientRect().top,
    })
  }

  return (
    <div className="tags-groups" ref={listRef}>
      {groups.map(({ letter, tags }) => {
        const id = groupId(letter)
        return (
          <section
            key={letter}
            id={id}
            className="tags-group"
            data-current={hash === '#' + id || undefined}
            aria-labelledby={id + '-title'}
          >
            <h2 id={id + '-title'} className="tags-group-letter" tabIndex={-1}>
              {letter === '#' ? <><span aria-hidden="true">#</span><span className="ps-sr-only">其他标签</span></> : letter}
            </h2>
            <ul>
              {tags.map((tag) => (
                <li key={tag.id}>
                  <Link
                    className="tags-row"
                    to={`/tags/${encodeURIComponent(tag.slug)}`}
                    state={linkState}
                    data-tag-id={tag.id}
                    onClick={(event) => rememberTag(event, tag.id)}
                  >
                    <span className="tags-name" data-long={tag.name.length > 42 || undefined}>{tag.name}</span>
                    <span className="tags-row-count">{tag.visible_post_count} 篇</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )
      })}
    </div>
  )
}

function TagPlate({ photo, url, cached, onError }) {
  const caption = photoCaption(photo) || photo?.post?.title
  const alt = photo?.alt_text?.trim() || ''

  return (
    <figure className="tags-plate" aria-hidden={!url || undefined}>
      <div className="tags-plate-frame latent" data-ready={url || undefined}>
        {url && <img src={url} data-fresh={cached ? undefined : ''} alt={alt === caption ? '' : alt} decoding="async" onError={onError} />}
      </div>
      <figcaption>
        {url && caption && <span>{caption}</span>}
        {url && <Link to="/album">相册 <span aria-hidden="true">→</span></Link>}
      </figcaption>
    </figure>
  )
}

const WAITING_TAGS = [['A', [4, 6, 3]], ['D', [5, 4]], ['S', [6, 3, 5]]]

// 标签在路上（D-117、D-201）：字母组和标签行先虚着排好。
function TagsSkeleton() {
  return (
    <div className="wait-skel tags-spread" aria-hidden="true">
      <div className="tags-letter-index" />
      <div className="tags-groups">
        {WAITING_TAGS.map(([letter, rows], group) => (
          <div key={letter} className="tags-group">
            <p className="tags-group-letter"><Soft chars={1} turn={group * 3} /></p>
            <ul>
              {rows.map((chars, index) => (
                <li key={index} className="tags-row">
                  <span className="tags-name"><Soft chars={chars} turn={group * 3 + index + 1} /></span>
                  <span className="tags-row-count"><Soft chars={2} turn={group * 3 + index + 1} /></span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  )
}

export default function TagsPage() {
  const { hash, key } = useLocation()
  const main = useRef(null)
  const list = useRef(null)
  const title = useRef(null)
  const [savedPosition] = useState(() => window.history.state?.yingmoTagIndex)
  const pendingReturn = useRef(savedPosition)
  const mounted = useRef(false)
  const { items, loading, error, retry } = useTaxonomyIndex('tags', { retain: true })
  const { photo, loading: photoLoading, reload: reloadPhoto } = useAlbumPreview()
  const [failedPhotoUrl, setFailedPhotoUrl] = useState(null)
  const rememberFocus = useFocusAfterPending(loading, title)
  const groups = useMemo(() => groupTagsByInitial(items), [items])
  const ready = !loading && !error && items.length > 0
  const arrived = useArrival(loading)
  const photoPath = ready ? photo?.medium_path || publicImagePath(photo) : null
  const image = useImage(photoPath)
  const photoUrl = image?.url
  // 照片加载期间保留它的尺寸，避免返回时列表的位置被重新计算。
  const showPlate = photoLoading || Boolean(photoPath && !image?.failed && photoUrl !== failedPhotoUrl)

  useLayoutEffect(() => {
    if (loading || error) return
    const saved = pendingReturn.current
    if (saved) {
      pendingReturn.current = null
      mounted.current = true
      const id = CSS.escape(String(saved.tagId))
      const target = list.current?.querySelector(`[data-tag-id="${id}"]`)
      if (target) {
        restoreReadingPosition(target, saved.offset)
        return
      }
      title.current?.focus({ preventScroll: true })
      window.scrollTo({ top: 0, behavior: 'instant' })
      return
    }
    const isSamePageJump = mounted.current
    mounted.current = true
    if (hash) {
      const section = findReadingAnchor(list.current, hash)
      if (section) {
        const heading = section.querySelector('.tags-group-letter') || section
        heading.focus({ preventScroll: true })
        section.scrollIntoView({
          block: 'start',
          behavior: isSamePageJump && !prefersReducedMotion() ? 'smooth' : 'instant',
        })
        return
      }
    }
    window.scrollTo({ top: 0, behavior: 'instant' })
    if (hash === '#main') main.current?.focus({ preventScroll: true })
  }, [hash, key, loading, error])

  function retryIndex(event) {
    rememberFocus(event)
    retry()
    void reloadPhoto()
  }

  return (
    <div className="tags-shell">
      <Header navigation />
      <main className="tags-page" ref={main} id="main" tabIndex={-1} aria-busy={loading || undefined}
        data-arrival={arrived || undefined}>
        <header className="tags-masthead">
          <div className="tags-masthead-title">
            <h1 ref={title} tabIndex={-1}>标签</h1>
            {ready && <p className="tags-total"><span>{items.length}</span> 个标签</p>}
          </div>
          <BrowseIndexTabs active="tags" className="tags-tabs" />
        </header>

        {loading && <p className="ps-sr-only" role="status">正在加载标签…</p>}
        {loading && <TagsSkeleton />}
        {!loading && !ready && (
          <section className="tags-state">
            <div role={error ? 'alert' : undefined}>
              <p className="tags-state-code" data-error={Boolean(error) || undefined} aria-hidden="true">
                {error ? error.status || '—' : 0}
              </p>
              <h2>{error ? '标签没加载出来' : '还没有标签'}</h2>
            </div>
            {error
              ? <button type="button" className="tags-state-action" onClick={retryIndex}>重试加载</button>
              : <Link className="tags-state-action" to="/archive">看归档</Link>}
          </section>
        )}

        {ready && (
          <div className="tags-spread" data-with-photo={showPlate || undefined}>
            <TagLetterIndex groups={groups} hash={hash} />
            <TagGroups groups={groups} hash={hash} listRef={list} />
            {showPlate && <TagPlate photo={photo} url={photoUrl} cached={image?.cached} onError={() => setFailedPhotoUrl(photoUrl)} />}
          </div>
        )}

        <footer className="tags-colophon">
          <p>© {new Date().getFullYear()} 映墨</p>
          <div>
            <button type="button" onClick={() => scrollToTop(title.current)}>↑ 回到顶部</button>
            <FolioMark />
          </div>
        </footer>
      </main>
    </div>
  )
}
