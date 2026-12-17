import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { copyText } from '../content/copyText.js'
import { clockTime, monthDayPair } from '../data/feedFormat.js'
import { publishedLead, seriesCount } from '../data/studioPublished.js'
import { useImage } from '../data/useImage.js'
import { usePublishedOrdinal } from '../data/usePublishedOrdinal.js'
import { openBook } from '../motion/bookOpening.js'
import { Phrases } from './Phrases.jsx'
import { StudioEditorMark } from './StudioEditorMark.jsx'
import '../styles/studio-published.css'

const STACKED = '(max-width: 720px)'
const COPY_LABEL = { copied: '已复制', failed: '复制失败' }

function titleSize(title) {
  return title.length > 60 ? 'longest' : title.length > 16 ? 'long' : undefined
}

/**
 * 文章第一次发布，或从仅自己改成公开（opened）后的提示：一本小书翻开（D-193、D-194）。
 * onRead 只给仅自己可见的文章用。
 */
export function StudioPublished({ post, opened = false, onClose, onEdit, onRead }) {
  const dialog = useRef(null)
  const book = useRef(null)
  const primary = useRef(null)
  const ready = useRef(false)
  const [copied, setCopied] = useState('')
  const doneId = useId()
  const aboutId = useId()

  const isPublic = post.visibility === 'public'
  const ordinal = usePublishedOrdinal(isPublic && !opened)
  const series = opened ? seriesCount(post) : 0
  const cover = post.cover_media
  const image = useImage(cover?.manage_display_path || cover?.manage_thumbnail_path || null)
  const drawing = Boolean(cover && (cover.is_illustration || cover.is_notebook_diagram))
  const date = monthDayPair(post.published_at)
  const lead = publishedLead(post)
  const path = `/posts/${post.slug}`

  useLayoutEffect(() => {
    const element = dialog.current
    element.showModal()
    element.focus({ preventScroll: true })
    ready.current = false
    book.current = openBook(element, {
      stacked: window.matchMedia(STACKED).matches,
      onReady: () => {
        ready.current = true
        if (document.activeElement === element) primary.current?.focus({ preventScroll: true })
      },
    })
    return () => {
      book.current.stop()
      if (element.open) element.close()
    }
  }, [])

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
          <button type="button" className="published-close" data-book="close" aria-label="关闭" onClick={() => leave(onClose)}>
            <StudioEditorMark name="close" size={18} />
          </button>
          <h2 className="published-done" id={doneId} data-rise>{opened ? '已公开' : isPublic ? '已发布' : '已收好'}</h2>
          <div className="published-about" id={aboutId}>
            <p className="published-name" data-rise>《{post.title}》</p>
            <p className="published-note" data-rise>
              {isPublic ? <>
                {ordinal && <span>映墨的第 {ordinal} 篇文章，</span>}
                {series > 0 && <span>同系列 {series} 篇一起公开，</span>}
                <span>读者现在就能读到。</span>
              </> : '只有你能看到，不会出现在博客上。'}
            </p>
          </div>
          {isPublic && (
            <div className="published-address" data-rise>
              <code title={path}>{path}</code>
              <button type="button" onClick={() => void copyLink()}><span>{COPY_LABEL[copied] || '复制链接'}</span></button>
              <span className="ps-sr-only" role="status">{COPY_LABEL[copied]}</span>
            </div>
          )}
          <div className="published-actions" data-rise>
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
        <div className="published-leaf published-cover" data-book="cover">
          <div className="published-face published-back" data-book="back" data-cover={image?.url ? (drawing ? 'drawing' : 'photo') : undefined}>
            <div className="published-plate" data-book="plate">
              {image?.url && <img src={image.url} alt="" decoding="async" />}
            </div>
            <div className="published-imprint" data-book="imprint">
              {date && <time dateTime={post.published_at}>
                <b>{date.month}.{date.day}</b>
                <small>{date.year}<span>{clockTime(post.published_at)}</span></small>
              </time>}
              {lead && <p>{lead}</p>}
            </div>
            <div className="published-dim" data-book="back-dim" />
          </div>
          <div className="published-face published-front" data-book="front" aria-hidden="true">
            <p className="published-brand">映墨 <i lang="en">Yingmo.</i></p>
            <p className="published-title" data-size={titleSize(post.title)}><Phrases text={post.title} /></p>
            <div className="published-dim" data-book="front-dim" />
          </div>
        </div>
      </div>
    </dialog>
  )
}
