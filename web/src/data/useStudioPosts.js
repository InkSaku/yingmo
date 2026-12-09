import { useCallback, useEffect, useState } from 'react'
import { deleteStudioPost, getStudioPosts, STUDIO_PAGE_SIZE } from '../api/studio.js'
import { OFFLINE_DRAFTS_CHANGED, offlineDraftPostIds, removeDeletedDrafts } from './offlineStudioDraft.js'
import { useCursorPages } from './useCursorPages.js'

/** 本机还存着未保存改动的稿件；本页、别的标签页存取草稿或回到这个窗口时更新。 */
function useOfflineDraftIds(ownerId) {
  const [ids, setIds] = useState(() => offlineDraftPostIds(ownerId))
  useEffect(() => {
    const refresh = () => setIds(offlineDraftPostIds(ownerId))
    refresh()
    window.addEventListener(OFFLINE_DRAFTS_CHANGED, refresh)
    window.addEventListener('storage', refresh)
    window.addEventListener('focus', refresh)
    return () => {
      window.removeEventListener(OFFLINE_DRAFTS_CHANGED, refresh)
      window.removeEventListener('storage', refresh)
      window.removeEventListener('focus', refresh)
    }
  }, [ownerId])
  return ids
}

export function useStudioPosts(ownerId, group, postType, query = '') {
  const getPage = useCallback((options) => getStudioPosts(group, postType, { ...options, q: query }), [group, postType, query])
  const page = useCursorPages(getPage, STUDIO_PAGE_SIZE)
  const unsavedIds = useOfflineDraftIds(ownerId)

  async function remove(id) {
    try {
      await deleteStudioPost(id)
    } catch (error) {
      if (error.status !== 404) throw error
    }
    removeDeletedDrafts(ownerId, id)
    const keepCount = Math.max(STUDIO_PAGE_SIZE, page.items.length - 1)
    page.removeItems((item) => item.id === id)
    await page.reload(keepCount)
  }

  const refresh = useCallback(() => {
    const keepCount = Math.max(STUDIO_PAGE_SIZE, page.items.length)
    return page.reload(keepCount)
  }, [page])

  return { ...page, remove, refresh, unsavedIds }
}
