export const MAX_POST_TAGS = 20
export const MAX_TAG_LENGTH = 80

export function normalizeTagName(value) {
  return String(value || '').trim().replace(/\s+/g, ' ')
}

export function tagKey(value) {
  return normalizeTagName(value).toLowerCase().replace(/ß/g, 'ss')
}

export function selectedTagNames(value) {
  const seen = new Set()
  const parts = Array.isArray(value) ? value : String(value || '').split(/[,，]/)
  return parts
    .map(normalizeTagName)
    .filter((name) => {
      const key = tagKey(name)
      if (!name || seen.has(key)) return false
      seen.add(key)
      return true
    })
    .slice(0, MAX_POST_TAGS)
}

export function sameTagNames(left = [], right = []) {
  const a = selectedTagNames(left)
  const b = selectedTagNames(right)
  if (a.length !== b.length) return false
  for (let i = 0; i < a.length; i += 1) {
    if (tagKey(a[i]) !== tagKey(b[i])) return false
  }
  return true
}

export function summarizeTaxonomyItems(items = []) {
  const counts = items.map((item) => {
    const value = Number(item?.visible_post_count)
    return Number.isFinite(value) && value > 0 ? value : 0
  })

  return {
    itemCount: items.length,
    postCount: counts.reduce((sum, count) => sum + count, 0),
    maxCount: counts.length ? Math.max(...counts) : 0,
  }
}

export function taxonomyTagProminence(item, maxCount) {
  const count = Number(item?.visible_post_count) || 0
  if (!maxCount || count <= 0) return 'quiet'
  if (count >= maxCount * 0.66) return 'prominent'
  if (count >= maxCount * 0.33) return 'regular'
  return 'quiet'
}
