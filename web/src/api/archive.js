import { api } from './client.js'

export const ARCHIVE_PAGE_SIZE = 30

export function getArchive({ year = null, month = null, page = 1, pageSize = ARCHIVE_PAGE_SIZE, signal } = {}) {
  let path = '/archive'
  if (year !== null) {
    path += `/${year}`
    if (month !== null) path += `/${month}`
  }
  const query = new URLSearchParams({
    page: String(page),
    page_size: String(pageSize),
  })
  return api.get(`${path}?${query}`, { signal, auth: false })
}
