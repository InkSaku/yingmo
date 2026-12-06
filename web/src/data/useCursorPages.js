import { useCallback, useEffect, useRef, useState } from 'react'

const MAX_PAGE_SIZE = 100

export function useCursorPages(getPage, pageSize, initialSize = pageSize) {
  const [page, setPage] = useState({ items: [], nextCursor: null, meta: null, error: null, owner: getPage })
  const [inFlight, setInFlight] = useState(true)
  const pending = useRef(null)

  const loadPage = useCallback(async (cursor, size) => {
    if (pending.current) return
    const controller = new AbortController()
    pending.current = controller
    setInFlight(true)

    try {
      const incoming = []
      let next = cursor
      let latestMeta = null
      do {
        const { data, meta } = await getPage({
          cursor: next,
          pageSize: Math.min(size - incoming.length, MAX_PAGE_SIZE),
          signal: controller.signal,
        })
        if (controller.signal.aborted) return
        incoming.push(...data)
        next = meta.next_cursor
        latestMeta = meta
        if (!data.length) break
      } while (next && incoming.length < size)

      setPage((current) => ({
        items: cursor && current.owner === getPage ? [...current.items, ...incoming] : incoming,
        nextCursor: next,
        meta: latestMeta,
        error: null,
        owner: getPage,
      }))
    } catch (error) {
      if (!controller.signal.aborted) {
        setPage((current) => ({
          ...(current.owner === getPage ? current : { items: [], nextCursor: null, meta: null }),
          error,
          owner: getPage,
        }))
      }
    } finally {
      if (pending.current === controller) {
        pending.current = null
        setInFlight(false)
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

  const sameOwner = page.owner === getPage
  const items = sameOwner ? page.items : []
  const nextCursor = sameOwner ? page.nextCursor : null
  const meta = sameOwner ? page.meta : null
  const error = sameOwner ? page.error : null

  return {
    items, meta, hasMore: Boolean(nextCursor), loading: inFlight || (!sameOwner && !error), error,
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
