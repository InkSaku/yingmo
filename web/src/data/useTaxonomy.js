import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  TAXONOMY_PAGE_SIZE,
  getCategories,
  getCategoryDetail,
  getCategoryOptions,
  getTagDetail,
  getTags,
} from '../api/taxonomy.js'
import { cacheGeneration, findCachedItem, peekCached, writeCached } from './readerCache.js'
import { useHeld } from './useHeld.js'

const EMPTY_PAGINATION = {
  page: 1,
  page_size: TAXONOMY_PAGE_SIZE,
  total: 0,
  total_pages: 0,
  has_next: false,
  has_previous: false,
}
const EMPTY_ITEMS = []

export function useTaxonomyIndex(kind, { retain = false } = {}) {
  const [state, setState] = useState(null)
  const [attempt, setAttempt] = useState(0)
  const requestKey = JSON.stringify([kind, attempt])
  const cacheKey = retain ? `taxonomy-index:${kind}` : null

  const retry = useCallback(() => setAttempt((v) => v + 1), [])

  useEffect(() => {
    const controller = new AbortController()
    const generation = cacheGeneration()
    let active = true
    const fetcher = kind === 'tags' ? getTags : getCategories
    fetcher(controller.signal)
      .then(({ data }) => {
        if (!active || controller.signal.aborted) return
        const result = { items: data ?? EMPTY_ITEMS }
        if (cacheKey) writeCached(cacheKey, result, generation)
        setState({ requestKey, ...result })
      })
      .catch((error) => {
        if (!active || controller.signal.aborted || error.code === 'REQUEST_ABORTED') return
        const cached = cacheKey ? peekCached(cacheKey) : null
        setState({ ...cached, requestKey, error })
      })
    return () => {
      active = false
      controller.abort()
    }
  }, [kind, requestKey, cacheKey])

  const cached = cacheKey && attempt === 0 ? peekCached(cacheKey) : null
  const result = state?.requestKey === requestKey ? state : cached
  return { items: result?.items ?? EMPTY_ITEMS, loading: !result, error: result?.error ?? null, retry }
}

// 刚点的分类、标签，名字多半已经在读过的目录、文章或搜索结果里，先用它排出标题（D-201）。
function peekSubject(kind, slug) {
  const match = (item) => item?.slug === slug && typeof item.name === 'string'
  const lists = kind === 'tags' ? ['tags', 'tagFacets'] : ['categoryFacets']
  const index = peekCached(`taxonomy-index:${kind}`)?.items?.find(match)
  if (index) return index
  const holder = findCachedItem((item) => (kind !== 'tags' && match(item.category))
    || lists.some((key) => Array.isArray(item[key]) && item[key].some(match)))
  if (!holder) return null
  return kind !== 'tags' && match(holder.category) ? holder.category
    : lists.flatMap((key) => holder[key] ?? []).find(match)
}

// 分类、标签详情也在这次打开的页面里留一份：从文章返回时先排出上次的列表，再到后台取最新的。
export function useTaxonomyDetail(kind, slug, { page = 1, postType = '', enabled = true } = {}) {
  const [state, setState] = useState(null)
  const [attempt, setAttempt] = useState(0)
  const subjectKey = JSON.stringify([kind, slug])
  const requestKey = JSON.stringify([subjectKey, page, postType, attempt])
  const cacheKey = `taxonomy-detail:${JSON.stringify([kind, slug, page, postType])}`
  const canLoad = enabled && Boolean(slug)

  const retry = useCallback(() => setAttempt((v) => v + 1), [])

  useEffect(() => {
    if (!canLoad) return undefined
    const controller = new AbortController()
    const generation = cacheGeneration()
    let active = true
    const req = kind === 'tags'
      ? getTagDetail(slug, { page, pageSize: TAXONOMY_PAGE_SIZE, postType, signal: controller.signal })
      : getCategoryDetail(slug, { page, pageSize: TAXONOMY_PAGE_SIZE, signal: controller.signal })

    req
      .then(({ data, meta }) => {
        if (!active || controller.signal.aborted) return
        const result = {
          subjectKey,
          scope: { page, postType },
          subject: kind === 'tags' ? data?.tag ?? null : data?.category ?? null,
          plate: data?.plate ?? null,
          posts: data?.posts ?? EMPTY_ITEMS,
          visiblePostCount: data?.visible_post_count ?? 0,
          pagination: meta?.pagination ?? { ...EMPTY_PAGINATION, page },
        }
        writeCached(cacheKey, result, generation)
        setState({ requestKey, ...result })
      })
      .catch((error) => {
        if (!active || controller.signal.aborted || error.code === 'REQUEST_ABORTED') return
        setState((prev) => {
          const knownSubject = error.status !== 404 && prev?.subjectKey === subjectKey ? prev : null
          return {
            subjectKey,
            requestKey,
            subject: knownSubject?.subject,
            plate: knownSubject?.plate ?? null,
            visiblePostCount: knownSubject?.visiblePostCount,
            error,
          }
        })
      })
    return () => {
      active = false
      controller.abort()
    }
  }, [kind, slug, page, postType, canLoad, requestKey, subjectKey, cacheKey])

  const cached = canLoad && attempt === 0 ? peekCached(cacheKey) : null
  const knownSubject = state?.subjectKey === subjectKey ? state : cached
  const result = (canLoad && state?.requestKey === requestKey ? state : null) ?? cached
  // 同一个分类、标签里翻页或换筛选时，上一份先留着；换到另一个就不留。
  const held = useHeld(canLoad ? (result ? (result.error ? null : result) : undefined) : null)
  const shown = held?.subjectKey === subjectKey ? held : null
  const known = useMemo(() => (canLoad ? peekSubject(kind, slug) : null), [canLoad, kind, slug])
  return {
    subject: knownSubject?.subject ?? null,
    // 内容还没到时先显示的名字。
    knownName: known?.name ?? '',
    plate: knownSubject?.plate ?? null,
    visiblePostCount: knownSubject?.visiblePostCount ?? 0,
    scope: shown?.scope ?? null,
    posts: shown?.posts ?? EMPTY_ITEMS,
    pagination: shown?.pagination ?? EMPTY_PAGINATION,
    loading: canLoad && !result && !shown,
    switching: canLoad && !result && Boolean(shown),
    error: result?.error ?? null,
    retry,
  }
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
