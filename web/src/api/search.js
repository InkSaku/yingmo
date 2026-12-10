import { api } from './client.js'

export const SEARCH_PAGE_SIZE = 20
export const MAX_SEARCH_LENGTH = 100

export function searchPosts({ q, page = 1, pageSize = SEARCH_PAGE_SIZE, signal }) {
  const query = new URLSearchParams({
    q,
    page: String(page),
    page_size: String(pageSize),
  })
  return api.get(`/search?${query}`, { signal, auth: false })
}

export function getSearchSuggestions(q, signal) {
  const query = new URLSearchParams({ q })
  return api.get(`/search/suggestions?${query}`, { signal, auth: false })
}
