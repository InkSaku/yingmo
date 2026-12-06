import { useCallback } from 'react'
import { deleteStudioPost, getStudioPosts, STUDIO_PAGE_SIZE } from '../api/studio.js'
import { removeDeletedDrafts } from './offlineStudioDraft.js'
import { useCursorPages } from './useCursorPages.js'

export function useStudioPosts(ownerId, group, postType, query = '') {
  const getPage = useCallback((options) => getStudioPosts(group, postType, { ...options, q: query }), [group, postType, query])
  const page = useCursorPages(getPage, STUDIO_PAGE_SIZE)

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

  return { ...page, remove, refresh }
}
