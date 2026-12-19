import { useCallback, useEffect, useEffectEvent, useMemo, useState } from 'react'
import { deleteStudioPost, getStudioPost, getStudioPosts, saveStudioPost, STUDIO_PAGE_SIZE, undoStudioDeletion } from '../api/studio.js'
import { OFFLINE_DRAFTS_CHANGED, listOfflineDrafts, pendingDeletedDrafts } from './offlineStudioDraft.js'
import { matchingDrafts, studioListRows } from './studioListDrafts.js'
import { isTransientSaveError } from './studioDraft.js'
import { useCursorPages } from './useCursorPages.js'

/** 本机还存着未保存改动的稿件；本页、别的标签页存取草稿或回到这个窗口时更新。 */
function useOfflineDrafts(ownerId, postType) {
  const [drafts, setDrafts] = useState(() => listOfflineDrafts(ownerId, postType))
  useEffect(() => {
    const refresh = () => setDrafts(listOfflineDrafts(ownerId, postType))
    refresh()
    window.addEventListener(OFFLINE_DRAFTS_CHANGED, refresh)
    window.addEventListener('storage', refresh)
    window.addEventListener('focus', refresh)
    return () => {
      window.removeEventListener(OFFLINE_DRAFTS_CHANGED, refresh)
      window.removeEventListener('storage', refresh)
      window.removeEventListener('focus', refresh)
    }
  }, [ownerId, postType])
  return drafts
}

export function useStudioPosts(ownerId, group, postType, query, initialSize) {
  const drafts = useOfflineDrafts(ownerId, postType)
  const { ids, matches, fresh } = useMemo(() => matchingDrafts(drafts, query), [drafts, query])
  // 首次保存可能在返回列表之后才完成。副本移除时重新读取服务器编号与分组数。
  const localCount = fresh.length
  const getPage = useCallback(async options => {
    const { data, meta } = await getStudioPosts(group, postType, { ...options, q: query, localIds: ids })
    return { data, meta: { ...meta, localCount } }
  }, [group, postType, query, ids, localCount])
  const page = useCursorPages(getPage, STUDIO_PAGE_SIZE, initialSize)
  const fallback = isTransientSaveError(page.error)
  const items = useMemo(() => studioListRows(page.items, drafts, group === 'draft' ? fresh : [], postType,
    fallback ? { group, ids: matches } : null),
  [page.items, drafts, group, fresh, postType, fallback, matches])

  const groupTotals = useMemo(() => {
    const totals = page.meta?.groupTotals
    if (!totals || fallback) return null
    const extra = group === 'draft' ? items.length - page.items.length : page.meta.localCount
    return { ...totals, draft: totals.draft + extra }
  }, [page.meta, group, items.length, page.items.length, fallback])

  const [deletions, setDeletions] = useState([])

  async function remove(post) {
    const local = pendingDeletedDrafts(ownerId, post)
    const { data } = await deleteStudioPost(post.id, post.edit_version)
    const token = data.undo_token
    const dismiss = () => setDeletions((items) => items.filter((item) => item.token !== token))
    // 即使离开列表，也要按原定时间清理这一批本机稿。
    const expiresAt = Date.now() + 8000
    const timer = setTimeout(() => {
      local.expire()
      dismiss()
    }, 8000)
    setDeletions((items) => [...items, { post, token, local, timer, expiresAt, dismiss }])
    page.removeItems((item) => item.id === post.id)
    void refresh()
  }

  async function undo(item) {
    clearTimeout(item.timer)
    setDeletions((items) => items.map((entry) => entry === item ? { ...entry, busy: true } : entry))
    try {
      const { data } = await undoStudioDeletion(item.post.id, item.token)
      item.local.restore(data.edit_version)
      item.dismiss()
      return data.warnings
    } catch (error) {
      // 请求中断时服务器可能已经恢复了稿件，保留本机内容供核对。
      const remaining = item.expiresAt - Date.now()
      if (remaining > 0 && (!error.status || error.status >= 500)) {
        const timer = setTimeout(item.dismiss, remaining)
        setDeletions(items => items.map(entry => entry.token === item.token ? { ...entry, busy: false, timer } : entry))
      } else {
        item.dismiss()
      }
      throw error
    } finally {
      void refresh()
    }
  }

  async function makePrivate(post, chain) {
    await saveStudioPost(post.id, {
      visibility: 'private',
      expected_version: post.edit_version,
      ...(chain.length ? { sync_chain_visibility: true, expected_chain_ids: chain.map(p => p.id).sort((a, b) => a - b) } : {}),
    })
    void refresh()
  }

  const refresh = useCallback(() => {
    const keepCount = Math.max(initialSize ?? STUDIO_PAGE_SIZE, page.items.length)
    return page.reload(keepCount)
  }, [page, initialSize])

  // 网络可能在离线请求报错前恢复，锁屏或切后台期间也可能错过 online 事件。
  const onReconnect = useEffectEvent(() => { void refresh() })
  const onResume = useEffectEvent(() => {
    if (document.visibilityState === 'visible' && navigator.onLine && page.error) void refresh()
  })
  useEffect(() => {
    window.addEventListener('online', onReconnect)
    document.addEventListener('visibilitychange', onResume)
    window.addEventListener('pageshow', onResume)
    return () => {
      window.removeEventListener('online', onReconnect)
      document.removeEventListener('visibilitychange', onResume)
      window.removeEventListener('pageshow', onResume)
    }
  }, [])

  return { ...page, items, groupTotals, serverCount: page.items.length, remove, undo, deletions, makePrivate, refresh, drafts }
}

export function useDeletionScope(post) {
  const [result, setResult] = useState(null)
  const linked = post?.in_continuation_chain && post.visibility === 'public' && post.status === 'published'
  useEffect(() => {
    if (!linked) return
    const controller = new AbortController()
    getStudioPost(post.id, controller.signal).then(({ data }) => {
      if (!controller.signal.aborted) setResult({ post, chain: data.continuation.chain_posts })
    }).catch(() => {
      if (!controller.signal.aborted) setResult({ post, error: '无法读取系列范围，请重新打开确认框。' })
    })
    return () => controller.abort()
  }, [linked, post])
  if (!linked) return { chain: [] }
  return result?.post === post ? result : { loading: true }
}
