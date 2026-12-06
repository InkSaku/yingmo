import { useCallback, useEffect, useState } from 'react'
import { MAX_SEARCH_LENGTH, SEARCH_PAGE_SIZE, getSearchSuggestions, searchPosts } from '../api/search.js'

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
  error: null,
}

export function searchQueryLength(query) {
  return [...query].length
}

export function useSearchResults({ q = '', page = 1, enabled = false } = {}) {
  const [state, setState] = useState(null)
  const [attempt, setAttempt] = useState(0)
  const requestKey = JSON.stringify([q, page, attempt])
  const canLoad = enabled && Boolean(q)

  const retry = useCallback(() => setAttempt((v) => v + 1), [])

  useEffect(() => {
    if (!canLoad) return undefined
    const controller = new AbortController()
    let active = true
    searchPosts({ q, page, pageSize: SEARCH_PAGE_SIZE, signal: controller.signal })
      .then(({ data, meta }) => {
        if (!active || controller.signal.aborted) return
        setState({
          requestKey,
          posts: data?.posts ?? [],
          categoryFacets: data?.category_facets ?? [],
          tagFacets: data?.tag_facets ?? [],
          pagination: meta?.pagination ?? { ...EMPTY_PAGINATION, page },
          error: null,
        })
      })
      .catch((error) => {
        if (!active || controller.signal.aborted || error.code === 'REQUEST_ABORTED') return
        setState({ ...EMPTY_RESULTS, requestKey, error })
      })
    return () => {
      active = false
      controller.abort()
    }
  }, [q, page, canLoad, requestKey])

  const result = canLoad && state?.requestKey === requestKey ? state : null
  return { ...(result ?? EMPTY_RESULTS), loading: canLoad && !result, retry }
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
