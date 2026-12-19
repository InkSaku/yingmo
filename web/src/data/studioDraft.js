import { beijingDateTime } from './pickerDate.js'
import { validArticleSlug } from './studioSlug.js'
import { sameTagNames, selectedTagNames } from './taxonomy.js'

export const AUTOSAVE_DELAY = 1200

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
    return { ...common, occurred_at: beijingDateTime(post?.occurred_at), removedImageIds: [], imageOrder: null }
  }
  return {
    ...common,
    slug: post?.slug ?? '',
    summary: post?.summary ?? '',
    cover_media_id: post?.cover_media_id ?? null,
    // 作者在设置里改了题图是不是插画：{ media_id, value }，随保存提交（D-156）。
    cover_illustration: null,
    image_alt_texts: {},
    category_id: post?.category?.id ?? null,
  }
}

/** 存稿回执并回编辑中的表单：提交后又改过的字段留用作者的，其余以服务器为准。 */
export function acknowledgedForm(post, submitted, current, preservedFields = new Set()) {
  const form = studioPostForm(post, 'occurred_at' in current ? 'note' : 'article')
  for (const field of Object.keys(form)) {
    if (preservedFields.has(field) || current[field] !== submitted[field]) form[field] = current[field]
  }
  // 服务器存的是去掉首尾空格的文字。拿它换掉输入框里的原文，接着打的字会和前一个词连在一起。
  for (const field of ['title', 'summary', 'location']) {
    if (field in form && current[field].trim() === form[field]) form[field] = current[field]
  }
  if (form.image_alt_texts && current.image_alt_texts === submitted.image_alt_texts) {
    form.image_alt_texts = Object.fromEntries(
      Object.entries(current.image_alt_texts).filter(([, text]) => text !== text.trim()),
    )
  }
  return form
}

function knownMedia(post, uploads, id) {
  if (post?.cover_media?.id === id) return post.cover_media
  return post?.bound_media?.find((item) => item.id === id) ?? uploads.find((item) => item.id === id) ?? null
}

function pendingCoverMark(form, cover) {
  const mark = form.cover_illustration
  if (!cover || !mark || mark.media_id !== cover.id || mark.media_id !== form.cover_media_id) return null
  return Boolean(cover.is_illustration) === mark.value ? null : mark.value
}

/** 题图加上还没保存的插画标记，编辑页、校样和设置按作者选的样子显示。 */
export function coverWithPendingMark(cover, form) {
  const mark = pendingCoverMark(form, cover)
  return mark === null ? cover : { ...cover, is_illustration: mark }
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
  delete payload.imageOrder
  delete payload.cover_illustration
  delete payload.image_alt_texts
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

const isNotePhoto = ({ kind }) => kind === 'image' || kind === 'live_photo_image'

/** 随记的照片：作者排过就按排好的先后，没排过的照片（比如刚传的）接在后面。 */
export function notePhotos(post, form, uploads) {
  const removed = new Set(form.removedImageIds)
  const photos = [...(post?.bound_media ?? []), ...pendingImages(post, uploads)]
    .filter((image) => isNotePhoto(image) && !removed.has(image.id))
  if (!form.imageOrder?.length) return photos
  const rank = new Map(form.imageOrder.map((id, index) => [id, index]))
  return photos
    .map((photo, index) => [photo, rank.get(photo.id) ?? form.imageOrder.length + index])
    .sort((a, b) => a[1] - b[1])
    .map(([photo]) => photo)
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
  if (type === 'article' && form.cover_media_id != null) {
    const mark = pendingCoverMark(form, knownMedia(post, uploads, form.cover_media_id))
    if (mark !== null) changes.cover_is_illustration = mark
  }
  if (type === 'article' && form.image_alt_texts) {
    const edits = {}
    for (const [id, text] of Object.entries(form.image_alt_texts)) {
      const image = knownMedia(post, uploads, Number(id))
      if (image && text.trim() !== (image.alt_text ?? '')) edits[id] = text.trim()
    }
    if (Object.keys(edits).length) changes.image_alt_texts = edits
  }
  const imageIds = pendingImages(post, uploads).map(({ id }) => id)
  if (imageIds.length) changes.attach_image_ids = imageIds
  if (form.removedImageIds?.length) {
    const removing = new Set(form.removedImageIds)
    const removedIds = post?.bound_media?.filter(({ id }) => removing.has(id)).map(({ id }) => id)
    if (removedIds?.length) changes.detach_image_ids = removedIds
  }
  if (form.imageOrder?.length) {
    const natural = notePhotos(post, { ...form, imageOrder: null }, uploads)
    const ordered = notePhotos(post, form, uploads).map(({ id }) => id)
    if (imageIds.length || ordered.some((id, index) => id !== natural[index].id)) changes.image_order = ordered
  }
  return changes
}

export function hasStudioPostChanges(post, form, uploads, options) {
  if ((form.body || null) !== (post?.body || null)) return true
  return Object.keys(studioPostChanges(post, form, uploads, options)).length > 0
}

/** 暂时连不上：断网、服务器没有响应或忙不过来。过一会儿再存多半就好。 */
export function isTransientSaveError(error) {
  return error?.code === 'NETWORK_ERROR' || error?.status >= 500 || error?.status === 408 || error?.status === 429
}

/**
 * 保存失败时给作者看的话。暂时连不上时说清改动在哪、接下来会怎样：
 * 草稿会自己补存（retry）；已发布的文章只在作者再点保存时上线。其余错误照服务器原话。
 */
export function studioSaveFailure(error, { draft, publishing = false, offline = false }) {
  if (!offline && !isTransientSaveError(error)) {
    return publishing ? { ...error, message: error.message, publishing } : error
  }
  const retry = draft && !publishing
  const reason = offline ? '现在没有网络' : '暂时连不上服务器'
  const message = publishing
    ? `${reason}，暂时无法确认发布结果。请在发布设置中核对后再试。`
    : retry
      ? `${reason}。改动已存本机，稍后会自动补存。`
      : `${reason}。改动已存本机，稍后请再保存一次。`
  return { code: offline ? 'NETWORK_ERROR' : error.code, status: error?.status ?? 0, message, retry, publishing }
}

export function studioSaveTone(studio) {
  if (studio.conflict || studio.saveError || (!studio.localAvailable && studio.dirty)) return 'error'
  if (studio.saving) return 'saving'
  if (studio.dirty) return 'dirty'
  return studio.post ? 'ok' : 'idle'
}

export function studioDraftStats(body) {
  const cleaned = String(body || '')
    .replace(/\[\[ym-(?:media|file):\d+\]\]/g, ' ')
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
