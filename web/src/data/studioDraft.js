import { validArticleSlug } from './studioSlug.js'
import { sameTagNames, selectedTagNames } from './taxonomy.js'

export const AUTOSAVE_DELAY = 1200

function beijingDateTime(value) {
  if (!value) return ''
  // D-029 uses a fixed UTC+8 calendar. A datetime-local field carries no offset.
  return new Date(Date.parse(value) + 8 * 60 * 60 * 1000).toISOString().slice(0, 16)
}

export function studioPostForm(post, postType) {
  const common = {
    title: post?.title ?? '',
    body: post?.body ?? '',
    content_format: post?.content_format ?? 'markdown',
    visibility: post?.visibility ?? 'public',
    show_location: post?.show_location ?? false,
    location: post?.location ?? '',
    tag_names: selectedTagNames((post?.tags ?? []).map((tag) => tag.name)),
  }
  if (postType === 'note') {
    return { ...common, occurred_at: beijingDateTime(post?.occurred_at), removedImageIds: [] }
  }
  return {
    ...common,
    slug: post?.slug ?? '',
    summary: post?.summary ?? '',
    cover_media_id: post?.cover_media_id ?? null,
    category_id: post?.category?.id ?? null,
  }
}

export function hasInvalidDraftSlug(form) {
  return Boolean(form.slug?.trim() && !validArticleSlug(form.slug))
}

function postPayload(form) {
  const payload = {
    ...form,
    title: form.title.trim() || null,
    body: form.body || null,
    location: form.location.trim() || null,
    tag_names: selectedTagNames(form.tag_names),
  }
  delete payload.removedImageIds
  if (form.slug !== undefined) payload.slug = form.slug.trim().toLowerCase() || null
  if (form.summary !== undefined) payload.summary = form.summary.trim() || null
  if (form.category_id !== undefined) payload.category_id = form.category_id ?? null
  if (form.occurred_at !== undefined) {
    payload.occurred_at = form.occurred_at ? `${form.occurred_at}:00+08:00` : null
  }
  return payload
}

export function pendingImages(post, uploads) {
  const bound = new Set(post?.bound_media?.map(({ id }) => id))
  return uploads.filter(({ id }) => !bound.has(id))
}

export function studioPostChanges(post, form, uploads, { skipInvalidSlug = false } = {}) {
  const type = 'occurred_at' in form ? 'note' : 'article'
  const baseline = postPayload(studioPostForm(post, type))
  const fields = Object.entries(postPayload(form)).filter(([field, value]) => {
    if (skipInvalidSlug && field === 'slug' && value && !validArticleSlug(value)) return false
    if (field === 'tag_names') return !sameTagNames(value, baseline[field])
    return value !== baseline[field]
  })
  const changes = Object.fromEntries(fields)
  const imageIds = pendingImages(post, uploads).map(({ id }) => id)
  if (imageIds.length) changes.attach_image_ids = imageIds
  if (form.removedImageIds?.length) {
    const removing = new Set(form.removedImageIds)
    const removedIds = post?.bound_media?.filter(({ id }) => removing.has(id)).map(({ id }) => id)
    if (removedIds?.length) changes.detach_image_ids = removedIds
  }
  return changes
}

export function hasStudioPostChanges(post, form, uploads, options) {
  return Object.keys(studioPostChanges(post, form, uploads, options)).length > 0
}

export function studioSaveTone(studio) {
  if (studio.conflict || studio.saveError || (!studio.localAvailable && studio.dirty)) return 'error'
  if (studio.saving) return 'saving'
  if (studio.dirty) return 'dirty'
  return studio.post ? 'ok' : 'idle'
}

export function studioDraftStats(body) {
  const cleaned = String(body || '')
    .replace(/\[\[ym-media:\d+\]\]/g, ' ')
    .replace(/^\s*(?:`{3,}|~{3,}).*$/gm, ' ')
  const cjk = cleaned.match(/[\u4E00-\u9FFF\u3400-\u4DBF\uF900-\uFAFF]/g)?.length ?? 0
  const words = cleaned.replace(/[\u4E00-\u9FFF\u3400-\u4DBF\uF900-\uFAFF]/g, ' ').match(/[A-Za-z0-9_'-]+/g)?.length ?? 0
  const count = cjk + words
  return { count, readingMinutes: count > 0 ? Math.max(1, Math.round(count / 300)) : 0 }
}

export function studioSaveLabel(studio) {
  if (studio.conflict) return '本机版本待处理'
  if (studio.saving) return '正在保存…'
  if (studio.dirty) {
    if (!studio.localAvailable) return '当前改动尚未保存'
    if (!studio.online) return '离线 · 已存到本机'
    if (studio.saveError) return '已存到本机'
    if (studio.recovered) return '已恢复本机版本'
    return '有待保存的修改'
  }
  if (!studio.post) return '新草稿'
  if (studio.post.status === 'draft') return '草稿已保存'
  if (studio.post.status === 'archived') return '已归档'
  return studio.post.visibility === 'private' ? '已保存 · 仅自己' : '已发布'
}
