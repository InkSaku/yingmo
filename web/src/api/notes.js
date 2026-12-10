import { api } from './client.js'

export function getNotes({ cursor, pageSize, signal }) {
  const query = new URLSearchParams({ page_size: String(pageSize) })
  if (cursor) query.set('cursor', cursor)
  return api.get(`/posts/notes?${query}`, { signal, auth: false })
}

export function getNote(id, signal) {
  return api.get(`/posts/notes/${id}`, { signal, auth: false })
}
