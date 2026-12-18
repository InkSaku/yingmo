import { useLayoutEffect, useRef, useState } from 'react'
import { cacheGeneration, peekCached, writeCached } from './readerCache.js'

// 长文记住上次读到的地方（D-144）。只存在这台设备的浏览器里，不上传。
// 位置记成「正文第几段 + 段内比例」，另存段首几个字和所在小节，作者改过文章也能找回来。
const STORAGE_KEY = 'yingmo:reading-places'
const MAX_PLACES = 40
const MAX_AGE_MS = 180 * 24 * 60 * 60 * 1000
export const RESUME_MIN_MINUTES = 5
// 读过开头这一小段才算读过；读到篇末算读完，记录清掉。
const START_PROGRESS = .06
const END_PROGRESS = .95
const SAVE_DELAY_MS = 500
const READER_TAKEOVER_EVENTS = ['pointerdown', 'wheel', 'keydown', 'touchstart']
const HOLD_MS = 4000

function readPlaces() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}')
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
  } catch {
    return {}
  }
}

function writePlaces(places) {
  const now = Date.now()
  const kept = Object.entries(places)
    .filter(([, place]) => place && now - place.at < MAX_AGE_MS)
    .sort(([, a], [, b]) => b.at - a.at)
    .slice(0, MAX_PLACES)
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(kept)))
  } catch {
    // 无痕窗口或存储已满时不记，阅读照常。
  }
}

export function readingPlace(slug) {
  if (!slug) return null
  const place = readPlaces()[slug]
  if (!place || !Number.isInteger(place.index) || Date.now() - place.at > MAX_AGE_MS) return null
  return place
}

function storePlace(slug, place) {
  writePlaces({ ...readPlaces(), [slug]: place })
}

function forgetPlace(slug) {
  const places = readPlaces()
  if (!(slug in places)) return
  delete places[slug]
  writePlaces(places)
}

// 打开时读一次：页面上显示的是这次打开之前的位置，读的过程中不跟着变。
export function useSavedReadingPlace(slug) {
  const [place] = useState(() => readingPlace(slug))
  return place
}

function readingLine() {
  const header = document.querySelector('.site-header')
  return Math.max(0, header?.getBoundingClientRect().bottom ?? 0) + 24
}

const FORMULA = '.content-math-inline, .content-math-block'

// 公式和图表排版前后文字不同，一律按原文取，排到一半时也认得出同一段。
function sourceText(element) {
  if (element.matches('.content-diagram')) {
    return element.querySelector('[data-source]')?.dataset.source ?? element.querySelector('pre')?.textContent
  }
  const copy = element.cloneNode(true)
  for (const formula of copy.matches(FORMULA) ? [copy] : copy.querySelectorAll(FORMULA)) {
    formula.textContent = (formula.querySelector('annotation') ?? formula).textContent
  }
  return copy.textContent
}

function fingerprint(element) {
  return (sourceText(element) || '').replace(/\s+/g, '').slice(0, 32)
}

function headingLabel(heading, outline) {
  const item = outline?.find((entry) => entry.id === heading.id)
  if (item?.label) return item.label
  const copy = heading.cloneNode(true)
  for (const hidden of copy.querySelectorAll('[aria-hidden="true"]')) hidden.remove()
  return copy.textContent.trim()
}

function measurePlace(text, outline) {
  const blocks = [...text.children]
  if (!blocks.length) return null
  const box = text.getBoundingClientRect()
  if (!box.height) return null
  const line = readingLine()
  const progress = Math.min(1, Math.max(0, (line - box.top) / box.height))
  let index = blocks.findIndex((block) => {
    const { bottom, height } = block.getBoundingClientRect()
    return height > 0 && bottom > line
  })
  if (index < 0) index = blocks.length - 1
  const block = blocks[index]
  const rect = block.getBoundingClientRect()
  let heading = null
  for (let cursor = index; cursor >= 0; cursor -= 1) {
    if (/^H[1-4]$/.test(blocks[cursor].tagName) && blocks[cursor].id) {
      heading = blocks[cursor]
      break
    }
  }
  return {
    index,
    within: rect.height ? Math.min(1, Math.max(0, (line - rect.top) / rect.height)) : 0,
    print: fingerprint(block),
    heading: heading?.id || null,
    label: heading ? headingLabel(heading, outline).slice(0, 80) : '',
    progress: Math.round(progress * 1000) / 1000,
    at: Date.now(),
  }
}

// 同一篇文章可以在不同历史条目里读到不同段落。屏内位置只留在本次会话，不写进「接着读」。
const historyKey = (slug, key) => `reading:${slug}:${key}`

export function articleHistoryPlace(slug, key) {
  return peekCached(historyKey(slug, key))
}

function measureHistoryPlace(article) {
  const text = article.querySelector('.markdown-content')
  if (!text || window.scrollY <= 0) return null
  const line = readingLine()
  if (text.getBoundingClientRect().top > line) return { scroll: window.scrollY }
  // 同一段公式排版前后的文字不同，按正文节点序号和它到屏幕顶端的距离还原。
  const blocks = [...text.children]
  const index = blocks.findIndex(block => block.getBoundingClientRect().bottom > line)
  if (index < 0) return { bottom: article.getBoundingClientRect().bottom }
  return { index, top: blocks[index].getBoundingClientRect().top }
}

function restoreHistoryPlace(article, place, release) {
  const block = article.querySelector('.markdown-content')?.children[place.index]
  return holdPosition(article, () => {
    if (block) return block.isConnected ? block.getBoundingClientRect().top - place.top : 0
    if (place.bottom != null) return article.getBoundingClientRect().bottom - place.bottom
    return (place.scroll ?? 0) - window.scrollY
  }, release)
}

// 记下读者读到哪里。打开时已有记录的，读者真正往下读之前不覆盖，免得停在卷首就把上次的位置冲掉。
export function useReadingPlaceRecorder(articleRef, post, hadPlace, key, returning) {
  const slug = post?.slug
  const enabled = Boolean(slug && post.rendered_html && post.reading_minutes >= RESUME_MIN_MINUTES)
  const restoring = useRef(false)
  useLayoutEffect(() => {
    const article = articleRef.current
    if (!article || !slug) return
    const generation = cacheGeneration()
    restoring.current = Boolean(returning)
    const stop = returning && restoreHistoryPlace(article, returning, () => { restoring.current = false })
    return () => {
      // 在 React 拆掉正文之前量最后一帧，包括滚动后立即离开的情形。
      writeCached(historyKey(slug, key), measureHistoryPlace(article), generation)
      stop?.()
    }
  }, [articleRef, slug, key, returning])

  useLayoutEffect(() => {
    const article = articleRef.current
    if (!enabled || !article) return undefined
    let armed = !hadPlace || Boolean(returning)
    let timer = 0

    function save() {
      timer = 0
      const text = article.querySelector('.markdown-content')
      if (!text?.isConnected) return
      const place = measurePlace(text, post.outline)
      if (!place) return
      if (place.progress >= END_PROGRESS) {
        forgetPlace(slug)
      } else if (place.progress > START_PROGRESS) {
        armed = true
        storePlace(slug, place)
      } else if (armed) {
        forgetPlace(slug)
      }
    }
    function schedule() {
      if (!restoring.current && !timer) timer = window.setTimeout(save, SAVE_DELAY_MS)
    }
    function flush() {
      if (!timer) return
      window.clearTimeout(timer)
      save()
    }
    const onVisibility = () => { if (document.visibilityState === 'hidden') flush() }

    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('pagehide', flush)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      flush()
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('pagehide', flush)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [articleRef, enabled, slug, post?.outline, hadPlace, key, returning])
}

function findBlock(text, place) {
  const blocks = [...text.children]
  const same = blocks[place.index]
  if (same && (!place.print || fingerprint(same) === place.print)) return { block: same, within: place.within }
  const moved = place.print ? blocks.find((block) => fingerprint(block) === place.print) : null
  if (moved) return { block: moved, within: place.within }
  const heading = place.heading ? blocks.find((block) => block.id === place.heading) : null
  if (heading) return { block: heading, within: 0 }
  // 文章改得认不出来了，就按上次读到的比例找一段。
  const guess = blocks[Math.min(blocks.length - 1, Math.floor((place.progress || 0) * blocks.length))]
  return guess ? { block: guess, within: 0 } : null
}

// 图片、公式和图表随后撑开时继续对齐，读者一动就交还滚动。
function holdPosition(article, distance, release) {
  const align = () => {
    if (!article.isConnected) return
    const shift = distance()
    if (Math.abs(shift) >= 1) window.scrollBy({ top: shift, behavior: 'instant' })
  }
  align()
  const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(align)
  const timer = window.setTimeout(stop, HOLD_MS)
  function stop() {
    observer?.disconnect()
    window.clearTimeout(timer)
    for (const event of READER_TAKEOVER_EVENTS) window.removeEventListener(event, stop, true)
    release?.()
  }
  for (const event of READER_TAKEOVER_EVENTS) window.addEventListener(event, stop, { capture: true, passive: true })
  observer?.observe(article)
  return stop
}

// 「接着读」：把上次那一段放回读的位置。
export function resumeReadingPlace(article, place) {
  const text = article?.querySelector('.markdown-content')
  const found = text && findBlock(text, place)
  if (!found) return false
  const { block, within } = found
  if (!block.hasAttribute('tabindex')) block.setAttribute('tabindex', '-1')
  block.focus({ preventScroll: true })
  holdPosition(article, () => {
    if (!block.isConnected) return 0
    const rect = block.getBoundingClientRect()
    return rect.top + within * rect.height - readingLine()
  })
  return true
}
