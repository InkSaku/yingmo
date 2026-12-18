import { useCallback, useEffect, useMemo, useState } from 'react'
import { ARCHIVE_PAGE_SIZE, getArchive } from '../api/archive.js'
import { cacheGeneration, peekCached, sameContent, writeCached } from './readerCache.js'
import { useHeld } from './useHeld.js'

const EMPTY_ITEMS = []
const EMPTY_PLATES = {}
const EMPTY_PAGINATION = { page: 1, page_size: ARCHIVE_PAGE_SIZE, total: 0, total_pages: 0, has_next: false, has_previous: false }

export function parsePositiveInt(raw) {
  if (raw === null || raw === undefined || raw === '') return null
  if (!/^\d+$/.test(raw)) return Number.NaN
  const value = Number(raw)
  return Number.isSafeInteger(value) && value >= 1 ? value : Number.NaN
}

export function parseArchiveQuery(searchParams) {
  const rawYear = searchParams.get('year')
  const rawMonth = searchParams.get('month')
  const rawPage = searchParams.get('page')

  const year = parsePositiveInt(rawYear)
  const month = parsePositiveInt(rawMonth)
  const page = rawPage ? parsePositiveInt(rawPage) : 1

  if (Number.isNaN(year) || (year !== null && (year < 1 || year > 9999))) {
    return { valid: false, reason: '年份参数不合法，请重新选择归档范围。', year: null, month: null, page: 1 }
  }
  if (Number.isNaN(month) || (month !== null && (month < 1 || month > 12))) {
    return { valid: false, reason: '月份参数不合法，请重新选择归档范围。', year, month: null, page: 1 }
  }
  if (month !== null && year === null) {
    return { valid: false, reason: '按月筛选需要同时指定年份。', year: null, month: null, page: 1 }
  }
  if (Number.isNaN(page) || page < 1) {
    return { valid: false, reason: '页码参数不合法。', year, month, page: 1 }
  }

  return { valid: true, reason: '', year, month, page }
}

export function summarizeArchiveFacets(facets = []) {
  const byYear = new Map()
  let totalAll = 0
  for (const facet of facets) {
    const y = Number(facet.year)
    const m = Number(facet.month)
    const count = Number(facet.count) || 0
    if (!Number.isFinite(y) || !Number.isFinite(m) || count <= 0) continue
    totalAll += count
    let entry = byYear.get(y)
    if (!entry) {
      entry = { year: y, total: 0, months: [] }
      byYear.set(y, entry)
    }
    entry.total += count
    entry.months.push({ year: y, month: m, count })
  }
  const years = [...byYear.values()].sort((a, b) => b.year - a.year)
  for (const entry of years) {
    entry.months.sort((a, b) => b.month - a.month)
  }
  return { years, totalAll }
}

export function groupArchiveItems(items = []) {
  const groups = []
  for (const item of items) {
    const year = item.year
    const month = item.month
    const key = `${year}-${String(month).padStart(2, '0')}`
    const label = `${year} · ${String(month).padStart(2, '0')}`
    const last = groups[groups.length - 1]
    if (last && last.key === key) {
      last.items.push(item)
    } else {
      groups.push({ key, year, month, label, items: [item] })
    }
  }
  return groups
}

export function groupArchiveByYear(items = []) {
  const groups = []
  for (const item of items) {
    const last = groups[groups.length - 1]
    if (last && last.year === item.year) {
      last.items.push(item)
    } else {
      groups.push({ year: item.year, items: [item] })
    }
  }
  return groups
}

export function useArchive({ year = null, month = null, page = 1, enabled = true } = {}) {
  const [state, setState] = useState({ facets: EMPTY_ITEMS, yearPlates: EMPTY_PLATES })
  const [attempt, setAttempt] = useState(0)
  const requestKey = JSON.stringify([year, month, page, attempt])
  // 看过的范围先用上次的内容排出来，同时到后台取最新的；读者点了重试就只认新取回的（D-112）。
  const cacheKey = `archive:${JSON.stringify([year, month, page])}`
  const fresh = enabled && state.requestKey === requestKey ? state : null
  const cached = enabled && !fresh && attempt === 0 ? peekCached(cacheKey) : undefined

  const retry = useCallback(() => {
    setAttempt((value) => value + 1)
  }, [])

  useEffect(() => {
    if (!enabled) return undefined
    const controller = new AbortController()
    const generation = cacheGeneration()
    const shown = attempt === 0 ? peekCached(cacheKey) : undefined
    let active = true

    getArchive({ year, month, page, pageSize: ARCHIVE_PAGE_SIZE, signal: controller.signal })
      .then(({ data, meta }) => {
        if (!active || controller.signal.aborted) return
        const loaded = {
          scope: { year, month, page },
          items: data?.items ?? EMPTY_ITEMS,
          facets: data?.month_facets ?? EMPTY_ITEMS,
          yearPlates: data?.year_plates ?? EMPTY_PLATES,
          pagination: meta?.pagination ?? { ...EMPTY_PAGINATION, page },
        }
        writeCached(cacheKey, loaded, generation)
        // 内容没变就沿用已经排好的那份，版面不重排。
        setState({ requestKey, ...(shown && sameContent(shown, loaded) ? shown : loaded), error: null })
      })
      .catch((error) => {
        if (!active || controller.signal.aborted || error.code === 'REQUEST_ABORTED') return
        // 后台刷新失败时继续显示上次的内容。
        if (shown) setState({ requestKey, ...shown, error: null })
        else setState((prev) => ({ requestKey, facets: prev.facets, yearPlates: prev.yearPlates, error }))
      })

    return () => {
      active = false
      controller.abort()
    }
  }, [year, month, page, attempt, enabled, requestKey, cacheKey])

  // 月份索引与年度图版覆盖整个归档，正文和页码只属于发起请求时的范围。
  const result = fresh ?? cached ?? null
  // 换范围时上一份先留着，shown 是正在显示的那一份，scope 指明它属于哪个范围。
  const shown = useHeld(enabled ? (result ? (result.error ? null : result) : undefined) : null)
  const switching = enabled && !result && Boolean(shown)
  const items = shown?.items ?? EMPTY_ITEMS
  const facets = state.facets === EMPTY_ITEMS && cached ? cached.facets : state.facets
  const yearPlates = state.yearPlates === EMPTY_PLATES && cached ? cached.yearPlates : state.yearPlates
  const summary = useMemo(() => summarizeArchiveFacets(facets), [facets])
  const groups = useMemo(() => groupArchiveItems(items), [items])
  const yearGroups = useMemo(() => groupArchiveByYear(items), [items])

  return {
    ...summary,
    items,
    groups,
    yearGroups,
    yearPlates,
    scope: shown?.scope ?? null,
    pagination: shown?.pagination ?? EMPTY_PAGINATION,
    loading: enabled && !result && !shown,
    switching,
    error: result?.error ?? null,
    retry,
  }
}
