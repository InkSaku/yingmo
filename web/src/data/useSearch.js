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

export function useSearchResults({ q = '', page = 1, enabled = false } = {}) {
  const [state, setState] = useState({
    posts: [],
    categoryFacets: [],
    tagFacets: [],
    pagination: EMPTY_PAGINATION,
    loading: enabled,
    error: null,
  })
  const [attempt, setAttempt] = useState(0)

  const retry = useCallback(() => setAttempt((v) => v + 1), [])

  useEffect(() => {
    if (!enabled || !q) return undefined
    const controller = new AbortController()
    let active = true
    Promise.resolve().then(() => {
      if (active) setState((prev) => ({ ...prev, loading: true, error: null }))
    })
    searchPosts({ q, page, pageSize: SEARCH_PAGE_SIZE, signal: controller.signal })
      .then(({ data, meta }) => {
        if (!active || controller.signal.aborted) return
        setState({
          posts: data?.posts ?? [],
          categoryFacets: data?.category_facets ?? [],
          tagFacets: data?.tag_facets ?? [],
          pagination: meta?.pagination ?? { ...EMPTY_PAGINATION, page },
          loading: false,
          error: null,
        })
      })
      .catch((error) => {
        if (!active || controller.signal.aborted || error.code === 'REQUEST_ABORTED') return
        setState({
          posts: [],
          categoryFacets: [],
          tagFacets: [],
          pagination: EMPTY_PAGINATION,
          loading: false,
          error,
        })
      })
    return () => {
      active = false
      controller.abort()
    }
  }, [q, page, enabled, attempt])

  if (!enabled || !q) {
    return {
      posts: [],
      categoryFacets: [],
      tagFacets: [],
      pagination: EMPTY_PAGINATION,
      loading: false,
      error: null,
      retry,
    }
  }

  return { ...state, retry }
}

export function useSearchSuggestions(input, active) {
  const trimmed = input.trim()
  const valid = active && trimmed.length >= 1 && trimmed.length <= MAX_SEARCH_LENGTH
  const [state, setState] = useState({ query: '', items: [], loading: false })

  useEffect(() => {
    if (!valid) return undefined
    const controller = new AbortController()
    let alive = true
    const timer = window.setTimeout(() => {
      if (!alive) return
      setState((prev) => ({ ...prev, query: trimmed, loading: true }))
      getSearchSuggestions(trimmed, controller.signal)
        .then(({ data }) => {
          if (!alive || controller.signal.aborted) return
          setState({ query: trimmed, items: data?.post_titles ?? [], loading: false })
        })
        .catch(() => {
          if (!alive || controller.signal.aborted) return
          setState({ query: trimmed, items: [], loading: false })
        })
    }, 180)
    return () => {
      alive = false
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [trimmed, valid])

  if (!valid) return { items: [], loading: false }
  return {
    items: state.query === trimmed ? state.items : [],
    loading: state.loading || state.query !== trimmed,
  }
}
