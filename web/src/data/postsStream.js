import { cleanPlainExcerpt, shortDotMonthDay } from './feedFormat.js'

const ZH_COUNTS = ['', '一', '两', '三', '四', '五', '六', '七', '八', '九', '十']

export function realPhotoOf(post) {
  if (post?.photo && post.photo.is_illustration !== true && post.photo.is_notebook_diagram !== true) {
    return post.photo
  }
  const cover = post?.cover_media
  if (!cover) return null
  if (cover.is_illustration === true || cover.is_notebook_diagram === true) return null
  return cover
}

export function isPortraitMedia(media) {
  return Boolean(media?.width && media?.height && media.height > media.width)
}

export function isLongTitle(title) {
  return [...String(title || '')].length > 42
}

export function isLeadTitleLong(title) {
  return [...String(title || '')].length > 20
}

export function readingMinutesLabel(minutes) {
  if (!Number.isFinite(minutes) || minutes < 0) return ''
  return minutes > 0 ? `约 ${minutes} 分钟` : '少于 1 分钟'
}

export function tocMinutesLabel(minutes) {
  if (!Number.isFinite(minutes) || minutes < 0) return ''
  return minutes > 0 ? `${minutes} 分钟` : '少于 1 分钟'
}

export function volumeTitle(count) {
  return count >= 2 && count < ZH_COUNTS.length ? `${ZH_COUNTS[count]}篇接着写` : `${count} 篇接着写`
}

export function postPlaceLabel(post) {
  if (!post?.show_location) return ''
  return [post.location, post.mood].filter(Boolean).join(' · ')
}

export function leadExcerpt(post) {
  const summary = cleanPlainExcerpt(post?.summary)
  if (summary) return summary
  const text = cleanPlainExcerpt(post?.content_excerpt)
  if (!text || text.length <= 120) return text
  const sentences = text.match(/[^。！？!?]+[。！？!?]/g)
  if (sentences) {
    let picked = ''
    for (const sentence of sentences) {
      if (picked && picked.length + sentence.length > 130) break
      picked += sentence
      if (picked.length >= 60) break
    }
    if (picked) return picked.trim()
  }
  return `${text.slice(0, 118).trimEnd()}…`
}

export function seriesMembersForCategory(post, activeCategorySlug = '') {
  const raw = post?.series?.members
  if (!Array.isArray(raw) || raw.length < 2) return []
  const members = activeCategorySlug
    ? raw.filter((item) => item.category?.slug === activeCategorySlug)
    : raw
  return members.length >= 2 ? members : []
}

export function volumeCategoryName(members) {
  for (let i = members.length - 1; i >= 0; i -= 1) {
    if (members[i]?.category?.name) return members[i].category.name
  }
  return ''
}

export function volumeTotalMinutes(members) {
  return members.reduce((sum, item) => sum + (Number.isFinite(item.reading_minutes) ? item.reading_minutes : 0), 0)
}

export function plateTagText(post) {
  const date = shortDotMonthDay(post?.published_at || post?.semantic_time)
  const place = post?.show_location && post?.location ? post.location : ''
  return [date, place].filter(Boolean).join(' · ')
}

export const postFlipKey = (post) => `post-${post.id}`
export const asideFlipKey = (plate) => `aside-${plate.photo.id}`

export function anthologyFlipKeys(blocks) {
  return blocks.flatMap((block) => {
    switch (block.kind) {
      case 'volume': return [block.key]
      case 'band': {
        const keys = block.entries.map(({ post }) => postFlipKey(post))
        return block.asidePlate ? [...keys, asideFlipKey(block.asidePlate)] : keys
      }
      case 'diptych': return [postFlipKey(block.first.post), postFlipKey(block.second.post)]
      case 'feature-plate': return [postFlipKey(block.entry.post)]
      default: return [postFlipKey(block.post)]
    }
  })
}

export function buildPostsAnthology(featured, posts, activeCategorySlug = '', coverPlates = []) {
  const [lead] = featured
  const featuredIds = new Set(featured.map((post) => post.id))
  const leadSeriesMembers = lead ? seriesMembersForCategory(lead, activeCategorySlug) : []
  const leadSeriesId = leadSeriesMembers.length >= 2 ? lead.series.id : null
  const rawUnits = []
  const boundSeries = new Set()
  const inlinePhotoIds = new Set()
  const inlinePostIds = new Set()
  let entryCounter = 0

  for (const post of posts) {
    const members = seriesMembersForCategory(post, activeCategorySlug)
    if (members.length >= 2) {
      const seriesId = post.series.id
      if (seriesId === leadSeriesId || boundSeries.has(seriesId)) continue
      boundSeries.add(seriesId)
      rawUnits.push({
        kind: 'volume',
        key: `vol-${seriesId}`,
        anchorPostId: post.id,
        members,
      })
      continue
    }
    if (featuredIds.has(post.id)) continue

    const photo = realPhotoOf(post)
    const isEpigraph = Boolean(post.is_short) && !photo && Boolean(cleanPlainExcerpt(post.content_excerpt))
    if (isEpigraph) {
      rawUnits.push({ kind: 'epigraph', key: `epi-${post.id}`, post })
      continue
    }

    entryCounter += 1
    if (photo) {
      inlinePhotoIds.add(photo.id)
      inlinePostIds.add(post.id)
      rawUnits.push({ kind: 'photo-entry', key: `photo-${post.id}`, post, photo, index: entryCounter })
    } else {
      rawUnits.push({ kind: 'text-entry', key: `text-${post.id}`, post, index: entryCounter })
    }
  }

  // 已作为大屏或正文配图展示的篇目不再用作行间伴图。
  const spareAsidePlates = coverPlates.filter((plate) =>
    plate?.photo && !featuredIds.has(plate.post_id) && !inlinePhotoIds.has(plate.photo.id)
    && !inlinePostIds.has(plate.post_id),
  )

  const blocks = []
  let i = 0
  let featurePlateCount = 0
  let asideCursor = 0

  while (i < rawUnits.length) {
    const unit = rawUnits[i]

    if (unit.kind === 'volume' || unit.kind === 'epigraph') {
      blocks.push(unit)
      i += 1
      continue
    }

    if (unit.kind === 'text-entry') {
      const entries = []
      while (i < rawUnits.length && rawUnits[i].kind === 'text-entry') {
        entries.push(rawUnits[i])
        i += 1
      }
      const asidePlate = entries.length >= 2 && asideCursor < spareAsidePlates.length
        ? spareAsidePlates[asideCursor++]
        : null
      blocks.push({
        kind: 'band',
        key: `band-${entries[0].post.id}`,
        entries,
        asidePlate,
      })
      continue
    }

    if (unit.kind === 'photo-entry') {
      const next = rawUnits[i + 1]
      // 第一幅实拍文章或单张实拍走大幅 7:5 对开跨页；之后相邻两篇实拍结成高低错落双联画页
      if (next?.kind === 'photo-entry' && featurePlateCount >= 1) {
        blocks.push({
          kind: 'diptych',
          key: `dip-${unit.post.id}-${next.post.id}`,
          first: unit,
          second: next,
        })
        i += 2
      } else {
        featurePlateCount += 1
        blocks.push({
          kind: 'feature-plate',
          key: `feat-${unit.post.id}`,
          entry: unit,
        })
        i += 1
      }
    }
  }

  return { blocks, leadSeriesMembers }
}
