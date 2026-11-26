import { api } from './client.js'

export const STUDIO_PAGE_SIZE = 12

export async function getStudioPosts(group, postType, { cursor, signal }) {
  const query = new URLSearchParams({
    group, post_type: postType, page: cursor || '1', page_size: String(STUDIO_PAGE_SIZE),
  })
  const { data, meta } = await api.get(`/posts/me?${query}`, { signal })
  const { page, has_next } = meta.pagination
  return { data, meta: { next_cursor: has_next ? String(page + 1) : null } }
}

export function getStudioPost(id, signal) {
  return api.get(`/posts/me/${id}`, { signal })
}

export function createStudioDraft(key, fields, postType = 'article') {
  return api.post('/posts', { post_type: postType, client_draft_key: key, ...fields })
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

export function updateStudioMedia(id, fields) {
  return api.patch(`/uploads/manage/media/${id}`, fields)
}

export function createContinuationDraft(id) {
  return api.post(`/posts/${id}/continuations`, {})
}

export function getContinuationCandidates(id, { direction = 'earlier', q = '', page = 1, pageSize = 8 } = {}, signal) {
  const query = new URLSearchParams({
    direction,
    q,
    page: String(page),
    page_size: String(pageSize),
  })
  return api.get(`/posts/${id}/continuation-candidates?${query}`, { signal })
}

export function linkContinuation(id, targetPostId, confirmWidenChain = false) {
  return api.post(`/posts/${id}/continuation-links`, {
    target_post_id: targetPostId,
    ...(confirmWidenChain ? { confirm_widen_chain: true } : {}),
  })
}

export function unlinkContinuation(id) {
  return api.delete(`/posts/${id}/continuation-link`)
}

export function setContinuationChainVisibility(id, visibility) {
  return api.post(`/posts/${id}/continuation-chain/visibility`, { visibility })
}

export function getPostRevisions(id, { page = 1, pageSize = 20 } = {}, signal) {
  const query = new URLSearchParams({
    page: String(page),
    page_size: String(pageSize),
  })
  return api.get(`/posts/me/${id}/revisions?${query}`, { signal })
}

export function getPostRevisionDetail(id, revisionId, signal) {
  return api.get(`/posts/me/${id}/revisions/${revisionId}`, { signal })
}

export function restorePostRevision(id, revisionId, expectedVersion) {
  return api.post(`/posts/me/${id}/revisions/${revisionId}/restore`, {
    expected_version: expectedVersion,
  })
}
