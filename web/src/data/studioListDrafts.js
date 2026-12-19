// 搜索时仅把匹配的已有编号交给作者接口。首存前的稿件没有编号，始终在本机筛选。
export function matchingDrafts(drafts, query) {
  const term = query.trim().toLowerCase()
  const ids = []
  const fresh = []
  for (const [id, draft] of drafts) {
    const { title, body, summary } = draft.form
    if (term && ![title, body, summary].some(text => typeof text === 'string' && text.toLowerCase().includes(term))) continue
    if (typeof id === 'number') ids.push(id)
    else fresh.push(draft)
  }
  ids.sort((a, b) => drafts.get(b).savedAt - drafts.get(a).savedAt)
  return { ids: ids.slice(0, 100).join(','), matches: ids, fresh }
}

function localRow(post, draft) {
  const { form, savedAt, preview } = draft
  const excerpt = form.body.replace(/\[\[ym-(?:media|file):\d+\]\]/g, '').trim().replace(/^#{1,6}\s+/, '')
  return {
    ...post,
    thumbnail_media: preview ? preview.thumbnail_media : post.thumbnail_media,
    visual_count: preview ? preview.visual_count : post.visual_count,
    title: form.title.trim(),
    content_excerpt: excerpt.slice(0, 120),
    updated_at: new Date(savedAt).toISOString(),
    local: true,
    needsReview: post.id != null && (post.edit_version !== draft.baseVersion || post.created_at !== draft.createdAt),
  }
}

// 列表不可达时只取上次服务端确认的分组，不按表单里尚未保存的可见范围重新归类。
export function savedGroup(post) {
  if (!post || post.status === 'draft') return 'draft'
  return post.status === 'published' && post.visibility === 'public' ? 'published' : 'private'
}

export function studioListRows(items, drafts, fresh, postType, fallback) {
  if (!drafts.size) return items
  // 服务器已收到首存、浏览器还没拿到编号时，保留同一条恢复入口。重开会复用创建键核对。
  const pending = new Set(fresh.map(draft => draft.draftKey))
  const received = new Set()
  const rows = []
  for (const post of items) {
    if (pending.has(post.client_draft_key)) {
      received.add(post.client_draft_key)
      continue
    }
    const draft = drafts.get(post.id)
    rows.push(draft ? localRow(post, draft) : post)
  }
  if (fallback) {
    const seen = new Set(items.map(post => post.id))
    for (const id of fallback.ids) {
      const draft = drafts.get(id)
      if (seen.has(id) || !draft || draft.group !== fallback.group) continue
      rows.push(localRow({
        id, post_type: postType, localOnly: true, edit_version: draft.baseVersion, created_at: draft.createdAt,
      }, draft))
    }
  }
  for (const draft of fresh) {
    const { draftKey } = draft
    rows.push(localRow({ post_type: postType, status: 'draft', draftKey, received: received.has(draftKey) }, draft))
  }
  return rows.sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at))
}
