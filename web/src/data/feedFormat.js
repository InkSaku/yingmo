// 时间流的展示规则：摘要清洗、按天分组、时间与可见范围的说法、图片比例分档。
// 摘要清洗与日期说法移植自旧前端 lib/homeFeed.js，补上了代码块与公式的剔除。

// 映墨的日历按北京时间（D-029）：朋友大多在中国，人在别的时区看到的“今天”、分组和钟点也和他们一致。
export const COMMUNITY_TIME_ZONE = 'Asia/Shanghai'
const zone = { timeZone: COMMUNITY_TIME_ZONE }

const dayFormat = new Intl.DateTimeFormat('zh-CN', { ...zone, month: 'long', day: 'numeric' })
const yearDayFormat = new Intl.DateTimeFormat('zh-CN', { ...zone, year: 'numeric', month: 'long', day: 'numeric' })
const weekdayFormat = new Intl.DateTimeFormat('zh-CN', { ...zone, weekday: 'long' })
const timeFormat = new Intl.DateTimeFormat('zh-CN', { ...zone, hour: '2-digit', minute: '2-digit', hour12: false })
const partsFormat = new Intl.DateTimeFormat('en-US', { ...zone, year: 'numeric', month: 'numeric', day: 'numeric' })

function toDate(value) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

// 北京时间的年、月、日
function calendarDay(date) {
  const parts = Object.fromEntries(partsFormat.formatToParts(date).map(({ type, value }) => [type, Number(value)]))
  return { year: parts.year, month: parts.month, day: parts.day }
}

export function postTime(post) {
  return post?.semantic_time || post?.occurred_at || post?.published_at || post?.created_at || null
}

export function dayKey(value) {
  const date = toDate(value)
  if (!date) return 'unknown'
  const { year, month, day } = calendarDay(date)
  return `${year}-${month}-${day}`
}

export function dateLabel(value) {
  const date = value && toDate(value)
  return date ? yearDayFormat.format(date) : '时间未记录'
}

// 今天 / 昨天 / 11月17日 / 2024年3月2日
export function dayLabel(value, now = new Date()) {
  const date = toDate(value)
  if (!date) return '时间未记录'
  const today = calendarDay(now)
  const target = calendarDay(date)
  const days = Math.round((Date.UTC(today.year, today.month - 1, today.day) - Date.UTC(target.year, target.month - 1, target.day)) / 86_400_000)
  if (days === 0) return '今天'
  if (days === 1) return '昨天'
  return target.year === today.year ? dayFormat.format(date) : yearDayFormat.format(date)
}

// 分组标题旁边的小字：今天、昨天补上日期，其余补星期
export function dayDetail(value, now = new Date()) {
  const date = toDate(value)
  if (!date) return ''
  const label = dayLabel(value, now)
  return label === '今天' || label === '昨天'
    ? `${dayFormat.format(date)} ${weekdayFormat.format(date)}`
    : weekdayFormat.format(date)
}

export function clockLabel(value) {
  const date = toDate(value)
  return date ? timeFormat.format(date) : ''
}

export function todayLine(now = new Date()) {
  return `${dayFormat.format(now)}，${weekdayFormat.format(now)}`
}

// 按天分组，保持接口给的顺序
export function groupByDay(items) {
  const groups = []
  for (const item of items) {
    const time = postTime(item)
    const key = dayKey(time)
    const last = groups[groups.length - 1]
    if (last && last.key === key) last.items.push(item)
    else groups.push({ key, time, items: [item] })
  }
  return groups
}

// Markdown 摘要 → 一段干净的文字：去掉代码块、公式、媒体标记、链接语法与标记符号
export function plainExcerpt(post, limit = 280) {
  const source = post?.feed_excerpt || post?.content_excerpt || post?.summary || ''
  const text = String(source)
    .replace(/(```|~~~)[\s\S]*?\1/g, ' ')
    .replace(/\$\$[\s\S]*?\$\$/g, ' ')
    .replace(/\$[^$\n]+\$/g, ' ')
    .replace(/\[\[ym-media:\d+\]\]/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/[*_`>#|~]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return text.length > limit ? `${text.slice(0, limit).trim()}…` : text
}

export function postTypeLabel(post) {
  return post?.post_type === 'article' ? '文章' : '随记'
}

// 可见范围：合集优先；private 且不在合集里 = 只有自己看得到
export function audienceLabel(post) {
  if (post?.collection?.name) return `合集 · ${post.collection.name}`
  return post?.visibility === 'login_only' ? '成员可见' : '仅自己'
}

// 图片比例分档：横 / 竖 / 方；比例夹在 2:3 到 16:9 之间，读图前就占好位置
export function photoShape(media) {
  const w = Number(media?.width) || 4
  const h = Number(media?.height) || 3
  const ratio = Math.min(16 / 9, Math.max(2 / 3, w / h))
  const shape = ratio > 1.12 ? 'landscape' : ratio < 0.9 ? 'portrait' : 'square'
  return { shape, ratio: ratio.toFixed(4) }
}
