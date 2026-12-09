import { useEffect, useMemo, useReducer, useState } from 'react'
import { getNote } from '../api/notes.js'
import { cacheGeneration, findCachedItem, peekCached, sameContent, writeCached } from './readerCache.js'
import { claimPrefetch, prefetchInto } from './readerPrefetch.js'

const cacheKey = (id) => `note:${id}`

function loadNote(id, signal) {
  const generation = cacheGeneration()
  return getNote(id, signal).then(({ data }) => {
    writeCached(cacheKey(id), data, generation)
    return data
  })
}

// 随记列表、归档和首页给的条目里有标题、时间和地点，够在正文到达前排出卷首（D-117）。
function peekNotePreview(id) {
  return findCachedItem((item) => (item.url === `/notes/${id}` || (item.post_type === 'note' && String(item.id) === id))
    && 'title' in item && 'show_location' in item && Boolean(item.semantic_time || item.published_at))
}

export function prefetchNote(id) {
  return prefetchInto(cacheKey(id), (signal) => loadNote(id, signal))
}

export function useNote(id) {
  const [settled, setSettled] = useState(null)
  const [attempt, retry] = useReducer((value) => value + 1, 0)
  const fresh = settled && settled.id === id && settled.attempt === attempt ? settled : null
  // 看过的随记先用上次的内容排出来，同时到后台取最新的；读者点了重试就只认新取回的（D-112）。
  const cached = id && !fresh && attempt === 0 ? peekCached(cacheKey(id)) : undefined
  const result = fresh ?? (cached ? { note: cached } : null)

  useEffect(() => {
    if (!id || fresh) return
    const controller = new AbortController()
    const claim = attempt === 0 ? claimPrefetch(cacheKey(id)) : null
    // 刚在链接上预取回来的那份不再重取（D-114）。
    const primed = claim?.fresh ? peekCached(cacheKey(id)) : undefined
    if (primed) {
      setSettled({ id, attempt, note: primed })
      return undefined
    }

    ;(claim?.pending ?? loadNote(id, controller.signal)).then((data) => {
      if (controller.signal.aborted) return
      setSettled({ id, attempt, note: cached && sameContent(cached, data) ? cached : data })
    }, (error) => {
      if (controller.signal.aborted) return
      // 已有内容时，只有随记确实不在了才换成报错；断网等情况继续显示看过的那份。
      if (cached && error?.status !== 404) setSettled({ id, attempt, note: cached })
      else setSettled({ id, attempt, error })
    })
    return () => controller.abort()
  }, [id, attempt, fresh, cached])

  const loading = Boolean(id && !result)
  const preview = useMemo(() => (loading && attempt === 0 ? peekNotePreview(id) : null), [loading, attempt, id])

  return { note: result?.note, error: result?.error, loading, retry, preview }
}
