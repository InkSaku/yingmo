import { useEffect, useMemo, useReducer, useState } from 'react'
import { getPostBySlug } from '../api/posts.js'
import { cacheGeneration, findCachedItem, peekCached, sameContent, writeCached } from './readerCache.js'
import { claimPrefetch, prefetchInto } from './readerPrefetch.js'

const cacheKey = (slug) => `post:${slug}`

function loadPost(slug, signal) {
  const generation = cacheGeneration()
  return getPostBySlug(slug, { signal }).then(({ data }) => {
    writeCached(cacheKey(slug), data, generation)
    if (data?.slug && data.slug !== slug) writeCached(cacheKey(data.slug), data, generation)
    return data
  })
}

// 文章列表给的这几项齐了，正文到达前就能排出整个卷首：篇名、导语、日期、阅读时长、分类和封面（D-117）。
const PREVIEW_FIELDS = ['title', 'summary', 'published_at', 'reading_minutes', 'category', 'cover_media']

// 归档、分类、标签和搜索结果给的少一些，也先排出篇名和日期，缺的几项等正文（D-201）。
function peekPostPreview(slug) {
  const entry = (item) => item.slug === slug && typeof item.url === 'string' && item.url.startsWith('/posts/')
  return findCachedItem((item) => entry(item) && PREVIEW_FIELDS.every((field) => field in item))
    ?? findCachedItem((item) => entry(item) && 'title' in item && Boolean(item.published_at))
}

export function prefetchPost(slug) {
  return prefetchInto(cacheKey(slug), (signal) => loadPost(slug, signal))
}

export function usePost(slug) {
  const [settled, setSettled] = useState(null)
  const [attempt, retry] = useReducer((value) => value + 1, 0)
  const fresh = settled?.attempt === attempt && (settled.slug === slug || settled.post?.slug === slug)
    ? settled : null
  // 读过的文章先用上次的内容排出来，同时到后台取最新的；读者点了重试就只认新取回的。
  const cached = !fresh && attempt === 0 ? peekCached(cacheKey(slug)) : undefined
  const result = fresh ?? (cached ? { post: cached } : null)

  useEffect(() => {
    if (fresh) return
    const controller = new AbortController()
    const claim = attempt === 0 ? claimPrefetch(cacheKey(slug)) : null
    // 刚在链接上预取回来的那份不再重取（D-114）。
    const primed = claim?.fresh ? peekCached(cacheKey(slug)) : undefined
    if (primed) {
      setSettled({ slug, attempt, post: primed })
      return undefined
    }

    ;(claim?.pending ?? loadPost(slug, controller.signal)).then((data) => {
      if (controller.signal.aborted) return
      // 内容没变就沿用已经排好的那份，正文不重排，阅读位置不动。
      setSettled({ slug, attempt, post: cached && sameContent(cached, data) ? cached : data })
    }, (error) => {
      if (controller.signal.aborted) return
      // 已有内容时，只有文章确实不在了才换成报错；断网等情况继续显示读过的那份。
      if (cached && error?.status !== 404) setSettled({ slug, attempt, post: cached })
      else setSettled({ slug, attempt, error })
    })

    return () => controller.abort()
  }, [slug, attempt, fresh, cached])

  // 正文还在路上时，读过的列表里如果有这一篇，就先用它排出卷首。
  const loading = !result
  const preview = useMemo(() => (loading && attempt === 0 ? peekPostPreview(slug) : null), [loading, attempt, slug])

  return { post: result?.post, error: result?.error, loading, retry, preview }
}
