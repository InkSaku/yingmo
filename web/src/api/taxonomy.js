import { api } from './client.js'

export const TAXONOMY_PAGE_SIZE = 20

export function getCategories(signal) {
  return api.get('/categories', { signal, auth: false })
}

export function getCategoryDetail(slug, { page = 1, pageSize = TAXONOMY_PAGE_SIZE, signal } = {}) {
  const query = new URLSearchParams({
    page: String(page),
    page_size: String(pageSize),
  })
  // D-052：显式使用 /categories/slug/<slug> 避免 slug="options" 与作者选项路径冲突。
  return api.get(`/categories/slug/${encodeURIComponent(slug)}?${query}`, { signal, auth: false })
}

export function getTags(signal) {
  return api.get('/tags', { signal, auth: false })
}

export function getTagDetail(slug, { page = 1, pageSize = TAXONOMY_PAGE_SIZE, postType = '', signal } = {}) {
  const query = new URLSearchParams({
    page: String(page),
    page_size: String(pageSize),
  })
  if (postType === 'article' || postType === 'note') {
    query.set('post_type', postType)
  }
  return api.get(`/tags/${encodeURIComponent(slug)}?${query}`, { signal, auth: false })
}

export function getCategoryOptions(signal) {
  return api.get('/categories/options', { signal })
}

export function createCategory(payload) {
  return api.post('/categories', payload)
}

export function updateCategory(id, payload) {
  return api.patch(`/categories/${id}`, payload)
}

export function searchTagOptions({ q = '', limit = 10, signal } = {}) {
  const query = new URLSearchParams({ limit: String(limit) })
  if (q) query.set('q', q)
  return api.get(`/tags/options/search?${query}`, { signal })
}

export function updateTag(id, payload) {
  return api.patch(`/tags/${id}`, payload)
}

export function mergeTag(sourceId, { target_id, reason }) {
  return api.post(`/tags/${sourceId}/merge`, { target_id, reason })
}
