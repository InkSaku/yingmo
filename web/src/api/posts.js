import { api } from './client.js'

export function getLatestPosts({ cursor, pageSize, category, includeFeatured = false, signal }) {
  const query = new URLSearchParams({ page_size: String(pageSize) })
  if (cursor) query.set('cursor', cursor)
  if (category) query.set('category', category)
  if (includeFeatured) query.set('include_featured', '1')
  return api.get(`/posts/latest?${query}`, { signal, auth: false })
}

export function getPostBySlug(slug, { signal }) {
  // 浏览器跟随旧 slug 的 301，从详情读出新页面的 url。
  return api.get(`/posts/slug/${encodeURIComponent(slug)}`, { redirect: 'follow', signal, auth: false })
}
