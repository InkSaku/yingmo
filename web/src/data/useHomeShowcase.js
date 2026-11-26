import { useCallback, useEffect, useState } from 'react'
import { getAlbumPhotos } from '../api/album.js'
import { getLatestPosts } from '../api/posts.js'
import { COMMUNITY_TIME_ZONE, postTime } from './feedFormat.js'

const dotParts = new Intl.DateTimeFormat('en-US', {
  timeZone: COMMUNITY_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

function dateParts(value) {
  const date = value ? new Date(value) : null
  if (!date || Number.isNaN(date.getTime())) return null
  const map = Object.fromEntries(dotParts.formatToParts(date).map(({ type, value: part }) => [type, part]))
  return { year: map.year, month: map.month, day: map.day }
}

export function formatHomeDate(value) {
  const parts = dateParts(value)
  return parts ? `${parts.year}.${parts.month}.${parts.day}` : '未记录'
}

export function formatHomeMonth(value) {
  const parts = dateParts(value)
  return parts ? `${parts.year}.${parts.month}` : ''
}

export function formatHomeExcerpt(raw) {
  if (!raw) return ''
  return String(raw)
    .replace(/[（(]\s*https?:\/\/[^）)\s]+\s*[）)]/g, '')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/\s*\n+\s*/g, ' ')
    .replace(/[ \t]{2,}/g, ' ')
    .trim()
    .replace(/[。.]\.{1,}$|\.{2,}$/, '…')
    .replace(/。…$/, '…')
}

export function homePostKicker(post) {
  if (!post) return '笔记'
  const tags = Array.isArray(post.tags) ? post.tags : []
  const firstTag = tags[0]?.name || (typeof tags[0] === 'string' ? tags[0] : '')
  if (firstTag) return firstTag
  if (post.category?.name) return post.category.name
  if (post.post_type === 'note') return '随记'
  if (Number.isFinite(post.reading_minutes) && post.reading_minutes > 0) {
    return `笔记 · ${post.reading_minutes} min`
  }
  return '笔记'
}

export function latestUpdateDate(posts, photos) {
  const timestamps = [
    ...(posts || []).map((item) => postTime(item)),
    ...(photos || []).map((item) => item?.created_at || item?.post?.semantic_time),
  ]
    .map((v) => (v ? new Date(v).getTime() : NaN))
    .filter((ms) => Number.isFinite(ms))
  if (!timestamps.length) return ''
  return formatHomeDate(Math.max(...timestamps))
}

const EMPTY_STATE = {
  posts: [],
  hasMorePosts: false,
  photos: [],
  hasMorePhotos: false,
  loading: false,
  error: null,
}

// 首页内容橱窗数据钩子：严格遵守 D-040，仅在已登录态请求文章与相册接口；未登录零请求。
export function useHomeShowcase(enabled) {
  const [state, setState] = useState(EMPTY_STATE)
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
    setState((prev) => ({ ...prev, loading: true, error: null }))

    Promise.allSettled([
      getLatestPosts({ pageSize: 4, signal: controller.signal }),
      getAlbumPhotos({ pageSize: 5, signal: controller.signal }),
    ]).then(([postsResult, photosResult]) => {
      if (controller.signal.aborted) return

      const postsOk = postsResult.status === 'fulfilled'
      const photosOk = photosResult.status === 'fulfilled'

      const posts = postsOk && Array.isArray(postsResult.value?.data) ? postsResult.value.data : []
      const hasMorePosts = postsOk ? Boolean(postsResult.value?.meta?.next_cursor) : false
      const photos = photosOk && Array.isArray(photosResult.value?.data) ? photosResult.value.data : []
      const hasMorePhotos = photosOk ? Boolean(photosResult.value?.meta?.next_cursor) : false

      const error = !postsOk && !photosOk
        ? (postsResult.reason || photosResult.reason || new Error('暂时无法读取归档内容。'))
        : null

      setState({
        posts,
        hasMorePosts,
        photos,
        hasMorePhotos,
        loading: false,
        error,
      })
    })

    return () => controller.abort()
  }, [enabled, reloadTick])

  return { ...state, reload }
}
