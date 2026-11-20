import { useCallback, useEffect, useRef, useState } from 'react'
import { getLatestPosts } from '../api/posts.js'

export function useLatest() {
  const [{ posts, nextCursor }, setPage] = useState({ posts: [], nextCursor: null })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const pending = useRef(null)

  const loadPage = useCallback(async (cursor) => {
    if (pending.current) return
    const controller = new AbortController()
    pending.current = controller
    setLoading(true)
    setError(null)

    try {
      const { data, meta } = await getLatestPosts({ cursor, signal: controller.signal })
      if (controller.signal.aborted) return
      const followingCursor = meta.next_cursor
      setPage((current) => ({
        posts: cursor ? [...current.posts, ...data] : data,
        nextCursor: followingCursor,
      }))
    } catch (error) {
      if (!controller.signal.aborted) setError(error)
    } finally {
      if (pending.current === controller) {
        pending.current = null
        setLoading(false)
      }
    }
  }, [])

  useEffect(() => {
    loadPage(null)
    return () => {
      pending.current?.abort()
      pending.current = null
    }
  }, [loadPage])

  return { posts, hasMore: Boolean(nextCursor), loading, error, loadNextPage: () => loadPage(nextCursor) }
}
