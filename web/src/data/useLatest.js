import { getLatestPosts } from '../api/posts.js'
import { useCursorPages } from './useCursorPages.js'

export function useLatest(initialSize) {
  const { items: posts, ...page } = useCursorPages(getLatestPosts, 6, initialSize)
  return { posts, ...page }
}
