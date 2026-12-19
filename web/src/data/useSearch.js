import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { subscribeSession } from '../api/client.js'
import { MAX_SEARCH_LENGTH, SEARCH_PAGE_SIZE, getSearchSuggestions, searchPosts } from '../api/search.js'
import { cacheGeneration, peekCached, sameContent, writeCached } from './readerCache.js'
import { useHeld } from './useHeld.js'

const EMPTY_PAGINATION = {
  page: 1,
  page_size: SEARCH_PAGE_SIZE,
  total: 0,
  total_pages: 0,
  has_next: false,
  has_previous: false,
}

const EMPTY_RESULTS = {
  posts: [],
  categoryFacets: [],
  tagFacets: [],
  pagination: EMPTY_PAGINATION,
}

export function searchQueryLength(query) {
  return [...query].length
}

// 建议只带标题，搜索接口按连续子串匹配。长标题取含原词的片段，按字符计数。
export function suggestionQuery(title, keyword) {
  const chars = Array.from(title)
  if (chars.length <= MAX_SEARCH_LENGTH) return title
  const match = title.toLowerCase().indexOf(keyword.toLowerCase())
  const before = match > 0 ? searchQueryLength(title.slice(0, match)) : 0
  const start = Math.min(before, chars.length - MAX_SEARCH_LENGTH)
  return chars.slice(start, start + MAX_SEARCH_LENGTH).join('')
}

export function useSearchResults({ q = '', page = 1, enabled = false } = {}) {
  const [state, setState] = useState(null)
  const [attempt, setAttempt] = useState(0)
  const generation = useSyncExternalStore(subscribeSession, cacheGeneration)
  const cacheKey = `search:${JSON.stringify([q, page])}`
  const canLoad = enabled && Boolean(q)

  const retry = useCallback(() => setAttempt((v) => v + 1), [])

  useEffect(() => {
    if (!canLoad) return undefined
    const controller = new AbortController()
    let active = true
    searchPosts({ q, page, pageSize: SEARCH_PAGE_SIZE, signal: controller.signal })
      .then(({ data, meta }) => {
        if (!active || controller.signal.aborted) return
        const result = {
          scope: { q, page },
          posts: data?.posts ?? [],
          categoryFacets: data?.category_facets ?? [],
          tagFacets: data?.tag_facets ?? [],
          pagination: meta?.pagination ?? { ...EMPTY_PAGINATION, page },
        }
        const cached = peekCached(cacheKey)
        const value = sameContent(cached, result) ? cached : result
        writeCached(cacheKey, value, generation)
        setState({ cacheKey, generation, attempt, value })
      })
      .catch((error) => {
        if (!active || controller.signal.aborted || error.code === 'REQUEST_ABORTED') return
        setState({ cacheKey, generation, attempt, error })
      })
    return () => {
      active = false
      controller.abort()
    }
  }, [q, page, canLoad, cacheKey, attempt, generation])

  // 返回时第一帧就能排出原列表。已有结果时，校验与重试都不占用整页的等待态。
  const current = canLoad && state?.cacheKey === cacheKey && state.generation === generation ? state : null
  const settled = current?.attempt === attempt
  const result = canLoad ? current?.value ?? peekCached(cacheKey) : null
  // 换词、翻页时上一份结果先留着，scope 指明它是哪个词、哪一页的。
  const shown = useHeld(canLoad ? (result ?? (settled ? null : undefined)) : null)
  const waiting = canLoad && !result && !settled
  return {
    ...(shown ?? EMPTY_RESULTS),
    loading: waiting && !shown,
    switching: waiting && Boolean(shown),
    error: !result && settled ? current.error : null,
    refreshError: result ? current?.error : null,
    retrying: Boolean(result && current?.error && !settled),
    retry,
  }
}

export function useSearchSuggestions(input, active) {
  const trimmed = input.trim()
  const valid = active && Boolean(trimmed) && searchQueryLength(trimmed) <= MAX_SEARCH_LENGTH
  const [state, setState] = useState(null)

  useEffect(() => {
    if (!valid) return undefined
    const controller = new AbortController()
    let alive = true
    const timer = window.setTimeout(() => {
      if (!alive) return
      getSearchSuggestions(trimmed, controller.signal)
        .then(({ data }) => {
          if (!alive || controller.signal.aborted) return
          setState({ query: trimmed, items: data?.post_titles ?? [] })
        })
        .catch(() => {
          if (!alive || controller.signal.aborted) return
          setState({ query: trimmed, items: [] })
        })
    }, 180)
    return () => {
      alive = false
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [trimmed, valid])

  return valid && state?.query === trimmed ? state.items : []
}
