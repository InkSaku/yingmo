import { useCallback } from 'react'
import { deleteStudioPost, getStudioPosts } from '../api/studio.js'
import { removeDeletedDrafts } from './offlineStudioDraft.js'
import { useCursorPages } from './useCursorPages.js'

export function useStudioPosts(ownerId, group) {
  const getPage = useCallback((options) => getStudioPosts(group, options), [group])
  const page = useCursorPages(getPage, 12)

  async function remove(id) {
    try {
      await deleteStudioPost(id)
    } catch (error) {
      if (error.status !== 404) throw error
    }
    removeDeletedDrafts(ownerId, id)
    void page.reload()
  }

  return { ...page, remove }
}
