import { useCallback, useEffect, useState } from 'react'
import {
  TAXONOMY_PAGE_SIZE,
  getCategories,
  getCategoryDetail,
  getCategoryOptions,
  getTagDetail,
  getTags,
} from '../api/taxonomy.js'

const EMPTY_PAGINATION = {
  page: 1,
  page_size: TAXONOMY_PAGE_SIZE,
  total: 0,
  total_pages: 0,
  has_next: false,
  has_previous: false,
}

export function useTaxonomyIndex(kind) {
  const [state, setState] = useState({ items: [], loading: true, error: null })
  const [attempt, setAttempt] = useState(0)

  const retry = useCallback(() => setAttempt((v) => v + 1), [])

  useEffect(() => {
    const controller = new AbortController()
    let active = true
    Promise.resolve().then(() => {
      if (active) setState((prev) => ({ ...prev, loading: true, error: null }))
    })
    const fetcher = kind === 'tags' ? getTags : getCategories
    fetcher(controller.signal)
      .then(({ data }) => {
        if (!active || controller.signal.aborted) return
        setState({ items: data ?? [], loading: false, error: null })
      })
      .catch((error) => {
        if (!active || controller.signal.aborted || error.code === 'REQUEST_ABORTED') return
        setState({ items: [], loading: false, error })
      })
    return () => {
      active = false
      controller.abort()
    }
  }, [kind, attempt])

  return { ...state, retry }
}

export function useTaxonomyDetail(kind, slug, { page = 1, postType = '', enabled = true } = {}) {
  const [state, setState] = useState({
    subject: null,
    posts: [],
    visiblePostCount: 0,
    pagination: EMPTY_PAGINATION,
    loading: enabled,
    error: null,
  })
  const [attempt, setAttempt] = useState(0)

  const retry = useCallback(() => setAttempt((v) => v + 1), [])

  useEffect(() => {
    if (!enabled || !slug) return undefined
    const controller = new AbortController()
    let active = true
    Promise.resolve().then(() => {
      if (active) setState((prev) => ({ ...prev, loading: true, error: null }))
    })
    const req = kind === 'tags'
      ? getTagDetail(slug, { page, pageSize: TAXONOMY_PAGE_SIZE, postType, signal: controller.signal })
      : getCategoryDetail(slug, { page, pageSize: TAXONOMY_PAGE_SIZE, signal: controller.signal })

    req
      .then(({ data, meta }) => {
        if (!active || controller.signal.aborted) return
        setState({
          subject: kind === 'tags' ? data?.tag ?? null : data?.category ?? null,
          posts: data?.posts ?? [],
          visiblePostCount: data?.visible_post_count ?? 0,
          pagination: meta?.pagination ?? { ...EMPTY_PAGINATION, page },
          loading: false,
          error: null,
        })
      })
      .catch((error) => {
        if (!active || controller.signal.aborted || error.code === 'REQUEST_ABORTED') return
        setState({
          subject: null,
          posts: [],
          visiblePostCount: 0,
          pagination: EMPTY_PAGINATION,
          loading: false,
          error,
        })
      })
    return () => {
      active = false
      controller.abort()
    }
  }, [kind, slug, page, postType, enabled, attempt])

  return { ...state, retry }
}

export function useCategoryOptions(enabled = true) {
  const [state, setState] = useState({ items: [], loading: enabled, error: null })
  const [attempt, setAttempt] = useState(0)

  const refresh = useCallback(() => setAttempt((v) => v + 1), [])

  const appendCategory = useCallback((category) => {
    if (!category) return
    setState((prev) => {
      const next = [...prev.items.filter((item) => item.id !== category.id), category]
      next.sort((a, b) => (a.sort_order - b.sort_order) || a.name.localeCompare(b.name, 'zh-CN') || (a.id - b.id))
      return { ...prev, items: next }
    })
  }, [])

  useEffect(() => {
    if (!enabled) return undefined
    const controller = new AbortController()
    let active = true
    Promise.resolve().then(() => {
      if (active) setState((prev) => ({ ...prev, loading: true, error: null }))
    })
    getCategoryOptions(controller.signal)
      .then(({ data }) => {
        if (!active || controller.signal.aborted) return
        setState({ items: data ?? [], loading: false, error: null })
      })
      .catch((error) => {
        if (!active || controller.signal.aborted || error.code === 'REQUEST_ABORTED') return
        setState((prev) => ({ ...prev, loading: false, error }))
      })
    return () => {
      active = false
      controller.abort()
    }
  }, [enabled, attempt])

  return { ...state, refresh, appendCategory }
}
