import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  createContinuationDraft,
  getContinuationCandidates,
  linkContinuation,
  unlinkContinuation,
} from '../api/studio.js'

const PAGE_SIZE = 8
const INITIAL_RESULTS = { rows: [], pagination: null, loading: false, error: '' }
const LOADING_RESULTS = { ...INITIAL_RESULTS, loading: true }

export function useContinuationCandidates({ postId, enabled, direction, query, page, attempt }) {
  const [result, setResult] = useState(null)
  const q = query.trim()
  const request = useMemo(() => (enabled && postId ? { postId, direction, q, page, attempt } : null),
    [postId, enabled, direction, q, page, attempt])

  useEffect(() => {
    if (!request) return undefined
    const { postId, direction, q, page } = request
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const { data, meta } = await getContinuationCandidates(
          postId, { direction, q, page, pageSize: PAGE_SIZE }, controller.signal,
        )
        if (!controller.signal.aborted) {
          setResult({
            request,
            rows: data ?? [],
            pagination: meta?.pagination ?? null,
            loading: false,
            error: '',
          })
        }
      } catch (failure) {
        if (!controller.signal.aborted) {
          setResult({
            ...INITIAL_RESULTS,
            request,
            error: failure.message || '候选文章加载失败。',
          })
        }
      }
    }, q ? 240 : 0)

    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [request])

  if (!request) return INITIAL_RESULTS
  return result?.request === request ? result : LOADING_RESULTS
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
