import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useTheme } from '../app/theme.js'
import { copyText } from '../content/copyText.js'
import { clockTime, monthDayPair } from '../data/feedFormat.js'
import { publishedLead, seriesCount } from '../data/studioPublished.js'
import { useImage } from '../data/useImage.js'
import { usePublishedOrdinal } from '../data/usePublishedOrdinal.js'
import { BANDS, openBook, PUBLISH_HOLD } from '../motion/bookOpening.js'
import { prefersReducedMotion } from '../motion/photoMotion.js'
import { Phrases } from './Phrases.jsx'
import { PublishedCoverArt } from './PublishedCoverArt.jsx'
import { StudioEditorMark } from './StudioEditorMark.jsx'
import '../styles/studio-published.css'

const STACKED = '(max-width: 720px)'
const COPY_LABEL = { copied: '已复制', failed: '复制失败' }

function titleSize(title) {
  return title.length > 60 ? 'longest' : title.length > 16 ? 'long' : undefined
}

function PublishedNote({ isPublic, updated, dirty, ordinal, series }) {
  if (updated && dirty) return '提交后又有改动，记得再保存一次。'
  if (!isPublic) return '只有你能看到，不会出现在博客上。'
  if (updated) return '读者现在就能读到新版。'
  return <>
    {ordinal && <span>映墨的第 {ordinal} 篇文章，</span>}
    {series > 0 && <span>同系列 {series} 篇一起公开，</span>}
    <span>读者现在就能读到。</span>
  </>
}

// 动画中各段共用同一份正反面，只有第一段参与读屏。落定后保留一份完整的内页。
function BookCover({ flat, children }) {
  return (
    <div className="published-leaf published-cover" data-book="cover">
      {Array.from({ length: flat ? 1 : BANDS }, (_, i) => (
        <div key={i} className="published-band" aria-hidden={i > 0 || undefined}
          style={{ '--offset': i / BANDS, '--bands': BANDS }}>
          {children}
          <div className="published-light" />
        </div>
      ))}
      <div className="published-edge" data-book="edge" />
    </div>
  )
}

/**
 * 首次发布、改成公开和保存修改后翻开同一本小书（D-193、D-194、D-202、D-206）。
 * onRead 只给仅自己可见的文章用。
 */
export function StudioPublished({ post, result, dirty, onClose, onEdit, onRead }) {
  const dialog = useRef(null)
  const book = useRef(null)
  const primary = useRef(null)
  const ready = useRef(false)
  const [flat, setFlat] = useState(prefersReducedMotion)
  const [copied, setCopied] = useState('')
  const doneId = useId()
  const aboutId = useId()
  const theme = useTheme()
  const night = theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)

  const isPublic = post.visibility === 'public'
  const updated = result === 'updated'
  const heading = updated ? '已更新' : result === 'opened' ? '已公开' : isPublic ? '已发布' : '已收好'
  const ordinal = usePublishedOrdinal(!flat && isPublic && result === 'published', PUBLISH_HOLD)
  const series = result === 'opened' ? seriesCount(post) : 0
  const cover = post.cover_media
  const image = useImage(cover?.manage_display_path || cover?.manage_thumbnail_path || null)
  const drawing = Boolean(cover && (cover.is_illustration || cover.is_notebook_diagram))
  const timestamp = updated ? post.updated_at : post.published_at
  const date = monthDayPair(timestamp)
  const lead = publishedLead(post)
  const path = `/posts/${post.slug}`

  useLayoutEffect(() => {
    const element = dialog.current
    element.showModal()
    element.focus({ preventScroll: true })
    ready.current = false
    book.current = openBook(element, {
      stacked: window.matchMedia(STACKED).matches,
      updated,
      onReady: () => {
        ready.current = true
        setFlat(true)
        if (document.activeElement === element) primary.current?.focus({ preventScroll: true })
      },
    })
    return () => {
      book.current.stop()
      if (element.open) element.close()
    }
  }, [updated])

  useEffect(() => {
    if (!copied) return undefined
    const timer = setTimeout(() => setCopied(''), 2000)
    return () => clearTimeout(timer)
  }, [copied])

  // 先关掉原生对话框，焦点才能交回编辑器。
  const leave = then => book.current.close(() => {
    dialog.current?.close()
    then()
  })

  async function copyLink() {
    try {
      await copyText(new URL(path, window.location.origin).href)
      setCopied('copied')
    } catch {
      setCopied('failed')
    }
  }

  return (
    <dialog
      ref={dialog}
      className="studio-published"
      tabIndex={-1}
      aria-labelledby={doneId}
      aria-describedby={aboutId}
      // 还没翻开时，点一下或按任意键先落到最后一页，不误触按钮。
      onClickCapture={event => {
        if (ready.current) return
        event.preventDefault()
        event.stopPropagation()
        book.current.skip()
      }}
      onKeyDownCapture={event => {
        if (ready.current || event.key === 'Escape' || event.metaKey || event.ctrlKey || event.altKey) return
        event.preventDefault()
        if (!event.repeat) book.current.skip()
      }}
      onClick={event => {
        if (event.target === event.currentTarget || event.target.dataset.book === 'veil') leave(onClose)
      }}
      onCancel={event => {
        event.preventDefault()
        if (ready.current) leave(onClose)
        else book.current.skip()
      }}
      onClose={event => {
        if (!event.currentTarget.open) onClose()
      }}
    >
      <div className="published-veil" data-book="veil" />
      <div className="published-book" data-book="book">
        <div className="published-cast" data-book="cast" />
        <section className="published-leaf published-page">
          <button type="button" className="published-close" aria-label="关闭" onClick={() => leave(onClose)}>
            <StudioEditorMark name="close" size={18} />
          </button>
          <h2 className="published-done" id={doneId}>{heading}</h2>
          <div className="published-about" id={aboutId}>
            <p className="published-name">《{post.title}》</p>
            <p className="published-note">
              <PublishedNote isPublic={isPublic} updated={updated} dirty={dirty} ordinal={ordinal} series={series} />
            </p>
          </div>
          {isPublic && (
            <div className="published-address">
              <code title={path}>{path}</code>
              <button type="button" onClick={() => void copyLink()}><span>{COPY_LABEL[copied] || '复制链接'}</span></button>
              <span className="ps-sr-only" role="status">{COPY_LABEL[copied]}</span>
            </div>
          )}
          <div className="published-actions">
            {isPublic ? (
              <Link ref={primary} className="published-go" to={path} target="_blank" rel="noopener" onClick={() => leave(onClose)}>
                去看文章 <StudioEditorMark name="upRight" size={15} />
              </Link>
            ) : (
              <button ref={primary} type="button" className="published-go" onClick={() => leave(onRead)}>看看成稿</button>
            )}
            <button type="button" className="published-edit" onClick={() => leave(onEdit)}>继续修改</button>
          </div>
          <div className="published-shade" data-book="shade" />
        </section>
        <BookCover flat={flat}>
          <div className="published-face published-back" data-cover={image?.url ? (drawing ? 'drawing' : 'photo') : undefined}>
            <div className="published-plate">
              {image?.url && <img src={image.url} alt="" decoding="async" />}
            </div>
            <div className="published-imprint">
              {date && <time dateTime={timestamp}>
                <b>{date.month}.{date.day}</b>
                <small>{date.year}<span>{clockTime(timestamp)}</span></small>
              </time>}
              {lead && <p>{lead}</p>}
            </div>
          </div>
          {!flat && (
            <div className="published-face published-front" data-night={night || undefined} aria-hidden="true">
              <p className="published-brand">映墨 <i lang="en">Yingmo.</i></p>
              <PublishedCoverArt night={night} />
              <p className="published-title" data-size={titleSize(post.title)}><Phrases text={post.title} /></p>
            </div>
          )}
        </BookCover>
      </div>
    </dialog>
  )
}
