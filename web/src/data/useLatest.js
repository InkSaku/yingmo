import { useCallback, useEffect, useRef, useState } from 'react'
import { getLatestPosts } from '../api/posts.js'

const PAGE_SIZE = 6
const MAX_PAGE_SIZE = 100

export function useLatest(initialSize = PAGE_SIZE) {
  const [{ posts, nextCursor }, setPage] = useState({ posts: [], nextCursor: null })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const pending = useRef(null)

  const loadPage = useCallback(async (cursor, size) => {
    if (pending.current) return
    const controller = new AbortController()
    pending.current = controller
    setLoading(true)

    try {
      const incoming = []
      let next = cursor
      do {
        const { data, meta } = await getLatestPosts({
          cursor: next,
          pageSize: Math.min(size - incoming.length, MAX_PAGE_SIZE),
          signal: controller.signal,
        })
        if (controller.signal.aborted) return
        incoming.push(...data)
        next = meta.next_cursor
      } while (next && incoming.length < size)

      setPage((current) => ({
        posts: cursor ? [...current.posts, ...incoming] : incoming,
        nextCursor: next,
      }))
      setError(null)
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
    loadPage(null, initialSize)
    return () => {
      pending.current?.abort()
      pending.current = null
    }
  }, [loadPage, initialSize])

  return {
    posts, hasMore: Boolean(nextCursor), loading, error,
    loadNextPage: () => loadPage(nextCursor, nextCursor ? PAGE_SIZE : initialSize),
  }
}
