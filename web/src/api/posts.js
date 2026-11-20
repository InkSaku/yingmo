import { api } from './client.js'

export function getLatestPosts({ cursor, signal }) {
  const query = new URLSearchParams({ page_size: '6' })
  if (cursor) query.set('cursor', cursor)
  return api.get(`/posts/latest?${query}`, { auth: false, signal })
}
