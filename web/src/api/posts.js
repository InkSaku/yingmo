import { api } from './client.js'

export function getLatestPosts({ cursor, pageSize, signal }) {
  const query = new URLSearchParams({ page_size: String(pageSize) })
  if (cursor) query.set('cursor', cursor)
  return api.get(`/posts/latest?${query}`, { auth: false, signal })
}

export function getPostBySlug(slug, { signal }) {
  // 浏览器跟随旧 slug 的 301，从详情读出新页面的 url。
  return api.get(`/posts/slug/${encodeURIComponent(slug)}`, { auth: false, redirect: 'follow', signal })
}
