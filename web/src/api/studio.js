import { api } from './client.js'

export async function getStudioPosts(group, { cursor, pageSize, signal }) {
  const query = new URLSearchParams({ group, post_type: 'article', page: cursor || '1', page_size: pageSize })
  const { data, meta } = await api.get(`/posts/me?${query}`, { signal })
  const { page, has_next } = meta.pagination
  return { data, meta: { next_cursor: has_next ? String(page + 1) : null } }
}

export function getStudioPost(id, signal) {
  return api.get(`/posts/me/${id}`, { signal })
}

export function createStudioDraft(key, fields) {
  return api.post('/posts', { post_type: 'article', client_draft_key: key, ...fields })
}

export function saveStudioPost(id, fields, autosave) {
  return api.patch(`/posts/${id}${autosave ? '/autosave' : ''}`, fields)
}

export function publishStudioPost(id, fields) {
  return api.post(`/posts/${id}/publish`, fields)
}

export function deleteStudioPost(id) {
  return api.delete(`/posts/${id}`)
}

export function previewStudioMarkdown(body, signal) {
  return api.post('/posts/preview', { body }, { signal })
}

export function uploadStudioImage(file, signal) {
  const body = new FormData()
  body.set('file', file)
  return api.post('/uploads/images', body, { signal })
}

export function getStudioImage(path, signal) {
  return api.get(path, { signal, responseType: 'image' })
}
