import { api } from './client.js'

export function getAlbumPhotos({ cursor, pageSize, signal }) {
  const query = new URLSearchParams({ page_size: String(pageSize) })
  if (cursor) query.set('cursor', cursor)
  return api.get(`/uploads/album?${query}`, { signal, auth: false })
}
