import { useCallback, useEffect, useState } from 'react'
import { getHomeContents } from '../api/home.js'
import { calendarParts, chineseMonthDayLabel } from './feedFormat.js'

const LOADING = { contents: null, loading: true, error: null }

export function useHomeContents(enabled) {
  const [state, setState] = useState(LOADING)
  const [reloadTick, setReloadTick] = useState(0)
  const reload = useCallback(() => setReloadTick((n) => n + 1), [])

  useEffect(() => {
    if (!enabled) {
      setState(LOADING)
      return undefined
    }
    const controller = new AbortController()
    setState((prev) => ({ ...prev, loading: true }))
    getHomeContents({ signal: controller.signal })
      .then(({ data }) => {
        if (!data || typeof data !== 'object') throw new Error('目次无法读取。')
        if (!controller.signal.aborted) setState({ contents: data, loading: false, error: null })
      })
      .catch((error) => {
        if (!controller.signal.aborted) setState({ contents: null, loading: false, error })
      })
    return () => controller.abort()
  }, [enabled, reloadTick])

  return { ...state, reload }
}

function count(section) {
  const value = Number(section?.count)
  return Number.isInteger(value) && value >= 0 ? value : null
}

// 目次四行：数量、单位和一句说明。数据没到或取不到时只留入口名（D-109）。
export function homeIndexRows(contents, now = new Date()) {
  const articles = count(contents?.articles)
  const notes = count(contents?.notes)
  const photos = count(contents?.photos)
  const firstAt = contents?.archive?.first_at
  const firstYear = firstAt ? calendarParts(firstAt)?.year : null
  const known = Boolean(contents)

  return [
    {
      key: 'articles', name: '文章', to: '/posts', unit: '篇', count: articles || null,
      meta: !known ? '' : articles ? `最近一篇 · ${chineseMonthDayLabel(contents.articles.latest_at, now)}` : '还没有发表文章',
    },
    {
      key: 'notes', name: '随记', to: '/notes', unit: '条', count: notes || null,
      meta: !known ? '' : notes ? `最近一条 · ${chineseMonthDayLabel(contents.notes.latest_at, now)}` : '还没有随记',
    },
    {
      key: 'album', name: '相册', to: '/album', unit: '张', count: photos || null,
      meta: !known ? '' : photos ? '原比例冲印，按月翻看' : '还没放照片',
    },
    {
      key: 'archive', name: '归档', to: '/archive', unit: '年起', count: firstYear || null,
      // 年份已经写在右侧的大字里，这里只写月日。
      meta: !known ? '' : firstAt ? `${chineseMonthDayLabel(firstAt, new Date(firstAt))}起` : '还没有内容',
    },
  ]
}
