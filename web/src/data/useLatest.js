import { useCallback } from 'react'
import { getLatestPosts } from '../api/posts.js'
import { useCursorPages } from './useCursorPages.js'

export const POSTS_INITIAL_SIZE = 10
const POSTS_PAGE_SIZE = 8

export function useLatest(initialSize = POSTS_INITIAL_SIZE, category = '') {
  const getPage = useCallback(
    (options) => getLatestPosts({ ...options, category: category || undefined, includeFeatured: true }),
    [category],
  )
  const { items: posts, ...page } = useCursorPages(getPage, POSTS_PAGE_SIZE, initialSize)
  return { posts, ...page }
}
