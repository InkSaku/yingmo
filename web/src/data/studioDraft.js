export const AUTOSAVE_DELAY = 1200

export function articleForm(post) {
  return {
    title: post?.title ?? '',
    body: post?.body ?? '',
    content_format: post?.content_format ?? 'markdown',
    slug: post?.slug ?? '',
    cover_media_id: post?.cover_media_id ?? null,
    visibility: post?.visibility ?? 'public',
    show_location: post?.show_location ?? false,
    location: post?.location ?? '',
  }
}

function articlePayload(form) {
  return {
    ...form,
    title: form.title.trim() || null,
    body: form.body || null,
    slug: form.slug.trim().toLowerCase() || null,
    location: form.location.trim() || null,
  }
}

export function pendingImages(post, uploads) {
  const bound = new Set(post?.bound_media?.map(({ id }) => id))
  return uploads.filter(({ id }) => !bound.has(id))
}

export function articleChanges(post, form, uploads) {
  const baseline = articlePayload(articleForm(post))
  const fields = Object.entries(articlePayload(form)).filter(([field, value]) => value !== baseline[field])
  const changes = Object.fromEntries(fields)
  const imageIds = pendingImages(post, uploads).map(({ id }) => id)
  if (imageIds.length) changes.attach_image_ids = imageIds
  return changes
}

export function hasArticleChanges(post, form, uploads) {
  return Object.keys(articleChanges(post, form, uploads)).length > 0
}
