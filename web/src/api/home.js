import { api } from './client.js'

export const FEED_TYPES = ['all', 'note', 'article']
export const FEED_PAGE_SIZE = 12

// 首页时间流：GET /home/feed，按游标往前翻
export function fetchHomeFeed({ type = 'all', cursor = '', pageSize = FEED_PAGE_SIZE, signal } = {}) {
  const params = new URLSearchParams({ type: FEED_TYPES.includes(type) ? type : 'all', page_size: String(pageSize) })
  if (cursor) params.set('cursor', cursor)
  return api.get(`/home/feed?${params}`, { signal }).then(({ data }) => data)
}

export function fetchHomeCollections({ signal } = {}) {
  return api.get('/collections?page_size=2', { signal }).then(({ data }) => data)
}
