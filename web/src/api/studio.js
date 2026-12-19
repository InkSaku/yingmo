import { api, ApiError } from './client.js'

export const STUDIO_PAGE_SIZE = 12

export async function getStudioPosts(group, postType, { cursor, signal, q = '', localIds }) {
  const query = new URLSearchParams({
    group, post_type: postType, page: cursor || '1', page_size: String(STUDIO_PAGE_SIZE),
  })
  if (q.trim()) query.set('q', q.trim())
  if (localIds) query.set('local_ids', localIds)
  const { data, meta } = await api.get(`/posts/me?${query}`, { signal })
  const { page, has_next, total } = meta.pagination
  return { data, meta: { next_cursor: has_next ? String(page + 1) : null, total, groupTotals: meta.group_totals ?? null } }
}

// 包括等待会话刷新和读取响应体。停止等待并不能证明服务器没有提交。
async function withSaveDeadline(send) {
  const controller = new AbortController()
  let timer
  try {
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => {
        reject(new ApiError('等待保存结果超时。'))
        controller.abort()
      }, 12_000)
    })
    return await Promise.race([send(controller.signal), timeout])
  } finally {
    clearTimeout(timer)
  }
}

export function getStudioPost(id, signal) {
  const read = signal => api.get(`/posts/me/${id}`, { signal })
  return signal ? read(signal) : withSaveDeadline(read)
}

export function createStudioDraft(key, fields, postType = 'article') {
  return withSaveDeadline(signal => api.post('/posts', { post_type: postType, client_draft_key: key, ...fields }, { signal }))
}

export function saveStudioPost(id, fields, autosave) {
  return withSaveDeadline(signal => api.patch(`/posts/${id}${autosave ? '/autosave' : ''}`, fields, { signal }))
}

export function publishStudioPost(id, fields) {
  return withSaveDeadline(signal => api.post(`/posts/${id}/publish`, fields, { signal }))
}

export function deleteStudioPost(id, version) {
  return api.delete(`/posts/${id}`, { body: { expected_version: version } })
}

export function undoStudioDeletion(id, token) {
  return api.post(`/posts/${id}/undo-delete`, { undo_token: token })
}

export function getStudioArticlePins(signal) {
  return api.get('/posts/me/article-pins', { signal })
}

export function setStudioArticlePin(id, pinned) {
  const path = `/posts/me/article-pins/${id}`
  return pinned ? api.put(path) : api.delete(path)
}

export function previewStudioMarkdown(body, signal, postType) {
  return api.post('/posts/preview', { body, post_type: postType }, { signal })
}

// 正文里单独成段的链接（D-180）：没抓过的由后端现在抓，返回整篇的链接预览。
export function refreshStudioLinkPreviews(body, signal) {
  return api.post('/posts/link-previews', { body }, { signal })
}

// 文章附件（D-179）：PDF 等文件，正文里写成 [[ym-file:ID]]。
export function uploadStudioFile(file, signal, onProgress) {
  const body = new FormData()
  body.set('file', file)
  return api.post('/uploads/files', body, { signal, onProgress })
}

export function downloadStudioFile(path, signal) {
  return api.get(path, { signal, responseType: 'blob' })
}

export function uploadStudioImage(file, signal, onProgress) {
  const body = new FormData()
  body.set('file', file)
  return api.post('/uploads/images', body, { signal, onProgress })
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
