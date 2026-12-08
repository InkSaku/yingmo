import { useCallback, useEffect, useState } from 'react'
import { getAlbumPhotos } from '../api/album.js'
import { getLatestPosts } from '../api/posts.js'
import { cleanPlainExcerpt, dotDateLabel, photoSourceTitle } from './feedFormat.js'
import { cacheGeneration, peekCached, sameContent, writeCached } from './readerCache.js'

export function formatHomeDate(value, now = new Date()) {
  const date = dotDateLabel(value)
  const year = dotDateLabel(now).split('.')[0]
  return date.startsWith(`${year}.`) ? date.slice(year.length + 1) : date
}

export function homeExcerptLead(raw) {
  const text = cleanPlainExcerpt(raw)
  const characters = Array.from(text)
  if (characters.length <= 100) return text
  const sentence = text.match(/^.{6,}?[。！？!?]/u)?.[0]
  if (sentence && Array.from(sentence).length <= 100) return sentence
  return characters.slice(0, 99).join('').trimEnd() + '…'
}

// 标题按字宽估算：汉字算 1，西文与数字算半个。超过 14 个字宽就换小一号的字。
export function homeTitleIsLong(title) {
  let width = 0
  for (const char of String(title || '')) width += /[\u2E80-\uFFFF]/.test(char) ? 1 : 0.55
  return width > 14
}

// 首页照片的出处：有标题写书名号，没有标题沿用相册的叫法（某日的随记、没有标题的文章）。
export function homePhotoSource(post) {
  if (!post) return ''
  return post.title ? `出自《${post.title}》` : `出自${photoSourceTitle(post)}`
}

const EMPTY_STATE = {
  items: [],
  loading: true,
  error: null,
}

function cachedState(enabled, cacheKey) {
  const items = enabled ? peekCached(cacheKey) : undefined
  return items ? { items, loading: false, error: null } : EMPTY_STATE
}

// 回到首页时先显示上次的「最近写的」和「照片」，同时在后台取最新的（D-112）。
function useShowcaseSection(enabled, getPage, pageSize, cacheKey) {
  const [state, setState] = useState(() => cachedState(enabled, cacheKey))
  const [reloadTick, setReloadTick] = useState(0)

  const reload = useCallback(() => {
    setReloadTick((n) => n + 1)
  }, [])

  useEffect(() => {
    if (!enabled) {
      setState(EMPTY_STATE)
      return undefined
    }

    const controller = new AbortController()
    const generation = cacheGeneration()
    const cached = reloadTick === 0 ? peekCached(cacheKey) : undefined
    setState((prev) => (cached ? (prev.items === cached ? prev : { items: cached, loading: false, error: null }) : { ...prev, loading: true }))
    getPage({ pageSize, signal: controller.signal })
      .then(({ data }) => {
        if (!Array.isArray(data)) throw new Error('返回的列表无法读取。')
        if (controller.signal.aborted) return
        writeCached(cacheKey, data, generation)
        // 内容没变就沿用已经排好的那份，图片和版面都不动。
        setState((prev) => {
          if (prev.error || !sameContent(prev.items, data)) return { items: data, loading: false, error: null }
          return prev.loading ? { ...prev, loading: false } : prev
        })
      })
      .catch((error) => {
        if (controller.signal.aborted) return
        // 后台刷新失败时继续显示上次的内容。
        setState((prev) => (cached ? { items: prev.items, loading: false, error: null } : { items: [], loading: false, error }))
      })

    return () => controller.abort()
  }, [enabled, getPage, pageSize, cacheKey, reloadTick])

  return { ...state, reload }
}

export function useHomeShowcase(enabled) {
  const latest = useShowcaseSection(enabled, getLatestPosts, 1, 'home:latest')
  const album = useShowcaseSection(enabled, getAlbumPhotos, 5, 'home:album')
  return { latest, album }
}
