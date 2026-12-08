import { useEffect, useReducer, useState } from 'react'
import { getNote } from '../api/notes.js'
import { cacheGeneration, peekCached, sameContent, writeCached } from './readerCache.js'

const cacheKey = (id) => `note:${id}`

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
    const generation = cacheGeneration()
    getNote(id, controller.signal).then(({ data }) => {
      if (controller.signal.aborted) return
      writeCached(cacheKey(id), data, generation)
      setSettled({ id, attempt, note: cached && sameContent(cached, data) ? cached : data })
    }, (error) => {
      if (controller.signal.aborted) return
      // 已有内容时，只有随记确实不在了才换成报错；断网等情况继续显示看过的那份。
      if (cached && error?.status !== 404) setSettled({ id, attempt, note: cached })
      else setSettled({ id, attempt, error })
    })
    return () => controller.abort()
  }, [id, attempt, fresh, cached])

  return { note: result?.note, error: result?.error, loading: Boolean(id && !result), retry }
}
