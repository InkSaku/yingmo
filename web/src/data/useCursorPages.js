import { useCallback, useEffect, useRef, useState } from 'react'

const MAX_PAGE_SIZE = 100

export function useCursorPages(getPage, pageSize, initialSize = pageSize) {
  const [{ items, nextCursor }, setPage] = useState({ items: [], nextCursor: null })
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
        const { data, meta } = await getPage({
          cursor: next,
          pageSize: Math.min(size - incoming.length, MAX_PAGE_SIZE),
          signal: controller.signal,
        })
        if (controller.signal.aborted) return
        incoming.push(...data)
        next = meta.next_cursor
        if (!data.length) break
      } while (next && incoming.length < size)

      setPage((current) => ({
        items: cursor ? [...current.items, ...incoming] : incoming,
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
  }, [getPage])

  useEffect(() => {
    loadPage(null, initialSize)
    return () => {
      pending.current?.abort()
      pending.current = null
    }
  }, [loadPage, initialSize])

  return {
    items, hasMore: Boolean(nextCursor), loading, error,
    loadNextPage: () => loadPage(nextCursor, nextCursor ? pageSize : initialSize),
    removeItems: (predicate) => setPage((current) => ({
      ...current,
      items: current.items.filter((item) => !predicate(item)),
    })),
    reload: (size = initialSize) => {
      pending.current?.abort()
      pending.current = null
      return loadPage(null, size)
    },
  }
}
