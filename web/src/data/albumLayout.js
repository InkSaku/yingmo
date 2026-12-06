import { monthKey, photoSourceTitle } from './feedFormat.js'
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
  if (bestDiff <= 0.01) return best[1]
  return ratio < 1 ? `1:${(1 / ratio).toFixed(2)}` : `${ratio.toFixed(2)}:1`
}

export function photoCaption(photo) {
  const raw = String(photo?.caption || photo?.alt_text || '').trim()
  if (!raw) return ''
  const title = photoSourceTitle(photo?.post).trim()
  return raw === title ? '' : raw
}

export function albumIndex(index, count, loop) {
  return loop ? ((index % count) + count) % count : Math.max(0, Math.min(index, count - 1))
}

function decorateItem(photo, index) {
  const naturalRatio = publicImageAspectRatio(photo) ?? 4 / 3
  return {
    photo,
    index,
    naturalRatio,
    caption: photoCaption(photo),
  }
}

export function groupAlbumByMonth(items) {
  const months = []
  items.forEach((photo, index) => {
    const key = monthKey(photo.created_at)
    const entry = decorateItem(photo, index)
    const last = months[months.length - 1]
    if (last && last.key === key) last.items.push(entry)
    else months.push({ key, items: [entry] })
  })
  return months
}

/**
 * Pack a month's photos into clean Kobra-style justified rows that preserve
 * each photo's natural aspect ratio with consistent narrow gutters.
 */
export function planJustifiedRows(entries, containerWidth, { isMobile = false, gap = 8 } = {}) {
  const width = containerWidth
  const targetHeight = isMobile ? 168 : 256
  const maxHeight = isMobile ? 260 : 340
  const maxPerRow = isMobile ? 2 : 4

  const rows = []
  let row = []
  let sumRatio = 0

  for (const entry of entries) {
    row.push(entry)
    sumRatio += entry.naturalRatio
    const estWidth = sumRatio * targetHeight + (row.length - 1) * gap
    if (estWidth >= width * 0.92 || row.length >= maxPerRow) {
      rows.push({ items: row, sumRatio, full: true })
      row = []
      sumRatio = 0
    }
  }

  if (row.length) {
    rows.push({ items: row, sumRatio, full: false })
  }

  // 满行按比例铺满整行；最后一行不足一整行时最高放到 1.45 倍目标行高，尽量铺开而不是只占半行
  return rows.map((r) => {
    const availW = width - (r.items.length - 1) * gap
    const fitHeight = availW / r.sumRatio
    const height = Math.min(fitHeight, r.full ? maxHeight : targetHeight * 1.45)
    return {
      height,
      items: r.items.map((item) => ({
        ...item,
        tileWidth: item.naturalRatio * height,
      })),
    }
  })
}
