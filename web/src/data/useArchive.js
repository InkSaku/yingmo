import { useCallback, useEffect, useMemo, useState } from 'react'
import { ARCHIVE_PAGE_SIZE, getArchive } from '../api/archive.js'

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

export function useArchive({ year = null, month = null, page = 1, enabled = true } = {}) {
  const [state, setState] = useState({
    items: [],
    facets: [],
    pagination: { page: 1, page_size: ARCHIVE_PAGE_SIZE, total: 0, total_pages: 0, has_next: false, has_previous: false },
    loading: enabled,
    error: null,
  })
  const [attempt, setAttempt] = useState(0)

  const retry = useCallback(() => {
    setAttempt((value) => value + 1)
  }, [])

  useEffect(() => {
    if (!enabled) return undefined
    const controller = new AbortController()
    let active = true

    Promise.resolve().then(() => {
      if (active) setState((prev) => ({ ...prev, loading: true, error: null }))
    })

    getArchive({ year, month, page, pageSize: ARCHIVE_PAGE_SIZE, signal: controller.signal })
      .then(({ data, meta }) => {
        if (!active || controller.signal.aborted) return
        setState({
          items: data?.items ?? [],
          facets: data?.month_facets ?? [],
          pagination: meta?.pagination ?? {
            page,
            page_size: ARCHIVE_PAGE_SIZE,
            total: 0,
            total_pages: 0,
            has_next: false,
            has_previous: page > 1,
          },
          loading: false,
          error: null,
        })
      })
      .catch((error) => {
        if (!active || controller.signal.aborted || error.code === 'REQUEST_ABORTED') return
        setState((prev) => ({ ...prev, loading: false, error }))
      })

    return () => {
      active = false
      controller.abort()
    }
  }, [year, month, page, enabled, attempt])

  const summary = useMemo(() => summarizeArchiveFacets(state.facets), [state.facets])
  const groups = useMemo(() => groupArchiveItems(state.items), [state.items])

  return {
    ...state,
    ...summary,
    groups,
    retry,
  }
}
