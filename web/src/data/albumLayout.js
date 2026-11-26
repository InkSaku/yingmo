import { dayNumber, dayOfMonthLabel, monthKey, monthLabel, photoSourceTitle } from './feedFormat.js'
import { publicImageAspectRatio } from '../media/PublicImage.jsx'

const COMMON_RATIOS = [
  [16 / 9, '16:9'],
  [3 / 2, '3:2'],
  [4 / 3, '4:3'],
  [5 / 4, '5:4'],
  [1, '1:1'],
  [4 / 5, '4:5'],
  [3 / 4, '3:4'],
  [2 / 3, '2:3'],
  [9 / 16, '9:16'],
]

export function frameCode(index) {
  return `${String(index + 1).padStart(2, '0')}A`
}

export function frameNumber(index) {
  return `№ ${String(index + 1).padStart(2, '0')}`
}

export function frameAspectRatio(photo, min = 0.65, max = 2.45) {
  const ratio = publicImageAspectRatio(photo)
  if (!ratio) return 4 / 3
  return Math.min(max, Math.max(min, ratio))
}

export function ratioLabel(photo) {
  const ratio = publicImageAspectRatio(photo)
  if (!ratio) return ''
  if (ratio >= 2.05) return `${ratio.toFixed(1)}:1`
  if (ratio <= 0.52) return `1:${(1 / ratio).toFixed(1)}`
  let best = COMMON_RATIOS[0]
  let bestDiff = Infinity
  for (const candidate of COMMON_RATIOS) {
    const diff = Math.abs(ratio - candidate[0]) / candidate[0]
    if (diff < bestDiff) {
      bestDiff = diff
      best = candidate
    }
  }
  return bestDiff <= 0.1 ? best[1] : `${ratio.toFixed(2)}:1`
}

export function photoCaption(photo) {
  const raw = String(photo?.caption || photo?.alt_text || '').trim()
  if (!raw) return ''
  const title = photoSourceTitle(photo.post).trim()
  return raw === title ? '' : raw
}

export function summarizeAlbum(items) {
  const postIds = new Set()
  const months = new Set()
  for (const photo of items) {
    if (photo?.post?.id != null) postIds.add(photo.post.id)
    const key = monthKey(photo?.created_at)
    if (key !== 'unknown') months.add(key)
  }
  return {
    photoCount: items.length,
    postCount: postIds.size,
    monthCount: months.size,
  }
}

function decorateItem(photo, index) {
  const naturalRatio = publicImageAspectRatio(photo) ?? 4 / 3
  const ratio = frameAspectRatio(photo)
  return {
    photo,
    index,
    code: frameCode(index),
    ratio,
    naturalRatio,
    ratioText: ratioLabel(photo),
    caption: photoCaption(photo),
    isPanorama: naturalRatio >= 1.92,
    isPortrait: naturalRatio <= 0.84,
  }
}

function spansForPair(a, b) {
  const rA = Math.min(1.9, Math.max(0.65, a.ratio))
  const rB = Math.min(1.9, Math.max(0.65, b.ratio))
  const spanA = Math.min(8, Math.max(4, Math.round((12 * rA) / (rA + rB))))
  return [spanA, 12 - spanA]
}

function spansForTrio(a, b, c) {
  const ratios = [a, b, c].map((item) => Math.min(1.85, Math.max(0.65, item.ratio)))
  const total = ratios[0] + ratios[1] + ratios[2]
  const raw = ratios.map((r) => (12 * r) / total)
  const spans = raw.map((v) => Math.min(6, Math.max(3, Math.round(v))))
  let diff = 12 - (spans[0] + spans[1] + spans[2])
  while (diff !== 0) {
    let pick = -1
    let bestScore = -Infinity
    for (let i = 0; i < 3; i += 1) {
      const next = spans[i] + Math.sign(diff)
      if (next < 3 || next > 6) continue
      const score = diff > 0 ? raw[i] - spans[i] : spans[i] - raw[i]
      if (score > bestScore) {
        bestScore = score
        pick = i
      }
    }
    if (pick < 0) break
    spans[pick] += Math.sign(diff)
    diff -= Math.sign(diff)
  }
  return spans
}

/**
 * Lay out a roll's decorated photos into balanced 12-column editorial rows
 * without reordering any frame or forcing unnatural crops.
 */
export function planRollTiles(rollItems) {
  const tiles = []
  let i = 0
  let rowIndex = 0

  while (i < rollItems.length) {
    if (rollItems[i].isPanorama) {
      tiles.push({ ...rollItems[i], span: 12, rowKind: 'panorama' })
      i += 1
      rowIndex += 1
      continue
    }

    let runEnd = i
    while (runEnd < rollItems.length && !rollItems[runEnd].isPanorama) runEnd += 1
    let cursor = i

    while (cursor < runEnd) {
      const rem = runEnd - cursor
      let take
      if (rem === 1) take = 1
      else if (rem === 2 || rem === 4) take = 2
      else if (rem === 3) take = 3
      else if (rem === 5) take = 2
      else take = rowIndex % 2 === 0 ? 2 : 3

      if (take === 1) {
        tiles.push({ ...rollItems[cursor], span: 12, rowKind: 'solo' })
      } else if (take === 2) {
        const [s0, s1] = spansForPair(rollItems[cursor], rollItems[cursor + 1])
        tiles.push({ ...rollItems[cursor], span: s0, rowKind: 'pair' })
        tiles.push({ ...rollItems[cursor + 1], span: s1, rowKind: 'pair' })
      } else {
        const [s0, s1, s2] = spansForTrio(rollItems[cursor], rollItems[cursor + 1], rollItems[cursor + 2])
        tiles.push({ ...rollItems[cursor], span: s0, rowKind: 'trio' })
        tiles.push({ ...rollItems[cursor + 1], span: s1, rowKind: 'trio' })
        tiles.push({ ...rollItems[cursor + 2], span: s2, rowKind: 'trio' })
      }
      cursor += take
      rowIndex += 1
    }

    i = runEnd
  }

  return tiles
}

/**
 * Group all photos by Beijing month for the Contact Sheet (胶片印样) view.
 */
export function groupAlbumByMonth(items) {
  const months = []
  items.forEach((photo, index) => {
    const key = monthKey(photo.created_at)
    const entry = decorateItem(photo, index)
    const last = months[months.length - 1]
    if (last && last.key === key) last.items.push(entry)
    else months.push({ key, label: monthLabel(photo.created_at), items: [entry] })
  })
  return months
}

/**
 * Group archive photos (after the featured lead) into Beijing months and consecutive
 * same-post Shoot Rolls, eliminating repeated dates and post titles.
 */
export function groupAlbumRolls(allItems, startIndex = 0) {
  const postTotals = new Map()
  for (const photo of allItems) {
    const postId = photo?.post?.id
    if (postId != null) postTotals.set(postId, (postTotals.get(postId) ?? 0) + 1)
  }

  const months = []
  for (let index = startIndex; index < allItems.length; index += 1) {
    const photo = allItems[index]
    const mKey = monthKey(photo.created_at)
    const entry = decorateItem(photo, index)

    let month = months[months.length - 1]
    if (!month || month.key !== mKey) {
      month = { key: mKey, label: monthLabel(photo.created_at), rolls: [], frameCount: 0 }
      months.push(month)
    }

    const postId = photo.post?.id
    let roll = month.rolls[month.rolls.length - 1]
    if (!roll || roll.post?.id !== postId) {
      roll = {
        key: `${mKey}-${postId ?? 'post'}-${photo.id}`,
        post: photo.post,
        createdAt: photo.created_at,
        dayNum: dayNumber(photo.created_at),
        dayLabel: dayOfMonthLabel(photo.created_at),
        totalInPost: postTotals.get(postId) ?? 1,
        continuedFromLead: startIndex > 0 && allItems[0]?.post?.id === postId && index === startIndex,
        items: [],
      }
      month.rolls.push(roll)
    }

    roll.items.push(entry)
    month.frameCount += 1
  }

  for (const month of months) {
    for (const roll of month.rolls) {
      roll.tiles = planRollTiles(roll.items)
    }
  }

  return months
}

export function needsContainFit(photo) {
  const ratio = publicImageAspectRatio(photo)
  if (!ratio) return false
  return ratio > 1.68 || ratio < 1.02
}

export function groupAllAlbumRolls(items) {
  return groupAlbumRolls(items, 0)
}

