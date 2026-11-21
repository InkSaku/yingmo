const HAN_CHARACTER = /\p{Script=Han}/u
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

export function validArticleSlug(value) {
  const slug = value.trim().toLowerCase()
  return slug.length <= 180 && SLUG.test(slug)
}

export async function articleSlugFromTitle(value) {
  const title = value.trim()
  if (!title) return ''
  let words = title
  if (HAN_CHARACTER.test(title)) {
    const { pinyin } = await import('pinyin-pro')
    words = pinyin(title, { toneType: 'none', type: 'array', nonZh: 'consecutive' }).join('-')
  }
  const slug = words.replace(/ü/g, 'v')
    .normalize('NFKD').replace(/\p{Mark}/gu, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 180).replace(/-+$/g, '')
  if (slug) return slug
  let hash = 2166136261
  for (const character of title) hash = Math.imul(hash ^ character.codePointAt(0), 16777619)
  return `article-${(hash >>> 0).toString(36)}`
}
