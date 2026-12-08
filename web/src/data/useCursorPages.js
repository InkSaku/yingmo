import { useCallback, useEffect, useRef, useState } from 'react'
import { cacheGeneration, peekCached, sameContent, writeCached } from './readerCache.js'

const MAX_PAGE_SIZE = 100
const EMPTY_PAGE = { items: [], nextCursor: null, meta: null, error: null }

function cachedPage(cacheKey, getPage) {
  const cached = cacheKey ? peekCached(cacheKey) : undefined
  return cached ? { ...cached, error: null, owner: getPage, key: cacheKey, generation: cacheGeneration() } : null
}

// cacheKey：回到看过的列表时先显示上次的内容，同时在后台取最新的一份。
// keepPrevious：换成另一组（比如另一个分类）还没取到时，先留着上一组，shownKey 指明正在显示哪一组。
export function useCursorPages(getPage, pageSize, initialSize = pageSize, { cacheKey = null, keepPrevious = false } = {}) {
  const [page, setPage] = useState(() => cachedPage(cacheKey, getPage)
    ?? { ...EMPTY_PAGE, owner: getPage, key: cacheKey, generation: cacheGeneration() })
  const [inFlight, setInFlight] = useState(() => !cachedPage(cacheKey, getPage))
  const pending = useRef(null)

  const loadPage = useCallback(async (cursor, size, { silent = false } = {}) => {
    if (pending.current) {
      if (silent || !pending.current.silent) return
      // 读者要翻页或重试时，先停掉后台刷新。
      pending.current.controller.abort()
    }
    const controller = new AbortController()
    pending.current = { controller, silent }
    if (!silent) setInFlight(true)
    const generation = cacheGeneration()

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

      setPage((current) => {
        const loaded = {
          items: cursor && current.owner === getPage ? [...current.items, ...incoming] : incoming,
          nextCursor: next,
          meta: latestMeta,
          error: null,
          owner: getPage,
          key: cacheKey,
          generation,
        }
        // 后台刷新取回的和正在显示的一样时，不重排页面。
        if (silent && current.owner === getPage && !current.error
          && sameContent([current.items, current.nextCursor, current.meta], [loaded.items, loaded.nextCursor, loaded.meta])) {
          return current
        }
        return loaded
      })
    } catch (error) {
      // 后台刷新失败时继续显示已有内容；登录失效由接口客户端清掉会话和缓存。
      if (!controller.signal.aborted && !silent) {
        setPage((current) => ({
          ...(current.owner === getPage ? current : EMPTY_PAGE),
          error,
          owner: getPage,
          key: cacheKey,
          generation,
        }))
      }
    } finally {
      if (pending.current?.controller === controller) {
        pending.current = null
        if (!silent) setInFlight(false)
      }
    }
  }, [getPage, cacheKey])

  useEffect(() => {
    const cached = cachedPage(cacheKey, getPage)
    if (cached) {
      setPage((current) => (current.owner === getPage && current.key === cacheKey && !current.error ? current : cached))
      setInFlight(false)
      loadPage(null, Math.max(initialSize, cached.items.length), { silent: true })
    } else {
      loadPage(null, initialSize)
    }
    return () => {
      pending.current?.controller.abort()
      pending.current = null
    }
  }, [loadPage, initialSize, cacheKey, getPage])

  useEffect(() => {
    if (!cacheKey || page.owner !== getPage || page.key !== cacheKey || page.error || !page.meta) return
    writeCached(cacheKey, { items: page.items, nextCursor: page.nextCursor, meta: page.meta }, page.generation)
  }, [cacheKey, getPage, page])

  // 换组后的第一帧，缓存里有就直接显示，不等副作用把它放进状态。
  const view = page.owner === getPage ? page : cachedPage(cacheKey, getPage) ?? page
  const sameOwner = view.owner === getPage
  const shown = sameOwner || keepPrevious ? view : EMPTY_PAGE
  const error = sameOwner ? view.error : null
  const nextCursor = sameOwner ? view.nextCursor : null

  return {
    items: shown.items,
    meta: shown.meta,
    shownKey: sameOwner ? cacheKey : view.key,
    hasMore: Boolean(nextCursor),
    loading: inFlight || (!sameOwner && !error),
    error,
    loadNextPage: () => loadPage(nextCursor, nextCursor ? pageSize : initialSize),
    removeItems: (predicate) => setPage((current) => ({
      ...current,
      items: current.items.filter((item) => !predicate(item)),
    })),
    reload: (size = initialSize) => {
      pending.current?.controller.abort()
      pending.current = null
      return loadPage(null, size)
    },
  }
}
