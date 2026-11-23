import { useCallback, useEffect, useState } from 'react'
import {
  createContinuationDraft,
  getContinuationCandidates,
  linkContinuation,
  unlinkContinuation,
} from '../api/studio.js'

const PAGE_SIZE = 8
const INITIAL_RESULTS = { rows: [], pagination: null, loading: false, error: '' }

export function useContinuationCandidates({ postId, enabled, direction, query, page, attempt }) {
  const [results, setResults] = useState(INITIAL_RESULTS)

  useEffect(() => {
    if (!enabled || !postId) return undefined
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      setResults((previous) => ({ ...previous, loading: true, error: '' }))
      try {
        const result = await getContinuationCandidates(
          postId,
          { direction, q: query.trim(), page, pageSize: PAGE_SIZE },
          controller.signal,
        )
        if (!controller.signal.aborted) {
          setResults({
            rows: result.data ?? [],
            pagination: result.meta?.pagination ?? null,
            loading: false,
            error: '',
          })
        }
      } catch (failure) {
        if (!controller.signal.aborted) {
          setResults({
            rows: [],
            pagination: null,
            loading: false,
            error: failure.message || '候选文章加载失败。',
          })
        }
      }
    }, query ? 240 : 0)

    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [postId, enabled, direction, query, page, attempt])

  return enabled ? results : INITIAL_RESULTS
}

export function useContinuationDraftStarter() {
  const [startingId, setStartingId] = useState(null)
  const [error, setError] = useState('')

  const start = useCallback(async (postId) => {
    if (startingId !== null) return null
    setStartingId(postId)
    setError('')
    try {
      const { data } = await createContinuationDraft(postId)
      return data
    } catch (failure) {
      setError(failure.message || '暂时无法新建续写草稿，请重试。')
      return null
    } finally {
      setStartingId(null)
    }
  }, [startingId])

  const clearError = useCallback(() => setError(''), [])
  return { startingId, error, start, clearError }
}

export { linkContinuation, unlinkContinuation }
