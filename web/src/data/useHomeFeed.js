import { useCallback, useEffect, useRef, useState } from 'react'
import { fetchHomeFeed } from '../api/home.js'

const loading = {
  status: 'loading', items: [], firstPageCount: 0, memoryInterlude: null,
  cursor: '', hasMore: false, error: null, more: 'idle', moreError: null,
}

// 合并时按 id 去重（往前翻时接口可能与上一页重叠），移植自旧前端 lib/homeFeed.js
function merge(current, incoming) {
  const seen = new Set()
  return [...current, ...incoming].filter((item) => {
    if (!item?.id || seen.has(item.id)) return false
    seen.add(item.id)
    return true
  })
}

/*
 * 首页时间流：第一页 + 往前翻。type 变化时请在调用处用 key 重新挂载（状态从头开始）。
 * 置顶在翻页途中变了（409 HOME_PINS_CHANGED）就从第一页重读。
 * 旧版的 30 分钟缓存与阅读位置恢复，等文章详情页做好、需要“读完回来”时再移植。
 */
export function useHomeFeed(type) {
  const [state, setState] = useState(loading)
  const [attempt, setAttempt] = useState(0)
  const moreController = useRef(null)

  useEffect(() => {
    const controller = new AbortController()
    fetchHomeFeed({ type, signal: controller.signal }).then(
      (data) => {
        if (controller.signal.aborted) return
        const items = data?.items ?? []
        setState({
          ...loading,
          status: 'ready',
          items,
          firstPageCount: items.length,
          memoryInterlude: data?.memory_interlude ?? null,
          cursor: data?.next_cursor ?? '',
          hasMore: Boolean(data?.has_more),
        })
      },
      (error) => {
        if (!controller.signal.aborted) setState({ ...loading, status: 'error', error })
      },
    )
    return () => {
      controller.abort()
      moreController.current?.abort()
    }
  }, [type, attempt])

  const retry = useCallback(() => {
    setState(loading)
    setAttempt((n) => n + 1)
  }, [])

  const loadMore = useCallback(() => {
    if (state.status !== 'ready' || !state.hasMore || state.more === 'loading') return
    const controller = new AbortController()
    moreController.current = controller
    setState((s) => ({ ...s, more: 'loading', moreError: null }))
    fetchHomeFeed({ type, cursor: state.cursor, signal: controller.signal }).then(
      (data) => {
        if (controller.signal.aborted) return
        setState((s) => ({
          ...s,
          items: merge(s.items, data?.items ?? []),
          cursor: data?.next_cursor ?? '',
          hasMore: Boolean(data?.has_more),
          more: 'idle',
        }))
      },
      (error) => {
        if (controller.signal.aborted) return
        if (error?.code === 'HOME_PINS_CHANGED') retry()
        else setState((s) => ({ ...s, more: 'error', moreError: error }))
      },
    )
  }, [state.status, state.hasMore, state.more, state.cursor, type, retry])

  return { ...state, retry, loadMore }
}
