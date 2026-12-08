import { useCallback } from 'react'
import { getLatestPosts } from '../api/posts.js'
import { useCursorPages } from './useCursorPages.js'

export const POSTS_INITIAL_SIZE = 10
const POSTS_PAGE_SIZE = 8
const CACHE_PREFIX = 'latest-posts:'

// 换分类时，新分类取到之前先留着上一个分类的文章；shownCategory 是正在显示的那一组。
export function useLatest(initialSize = POSTS_INITIAL_SIZE, category = '') {
  const getPage = useCallback(
    (options) => getLatestPosts({ ...options, category: category || undefined, includeFeatured: true }),
    [category],
  )
  const { items: posts, shownKey, ...page } = useCursorPages(getPage, POSTS_PAGE_SIZE, initialSize, {
    cacheKey: `${CACHE_PREFIX}${category}`,
    keepPrevious: true,
  })
  const shownCategory = shownKey?.startsWith(CACHE_PREFIX) ? shownKey.slice(CACHE_PREFIX.length) : category
  return { posts, shownCategory, ...page }
}
