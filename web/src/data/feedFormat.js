// 映墨的日期显示与分组都按北京时间（D-029）。
export const COMMUNITY_TIME_ZONE = 'Asia/Shanghai'
const zone = { timeZone: COMMUNITY_TIME_ZONE }

const dayFormat = new Intl.DateTimeFormat('zh-CN', { ...zone, month: 'long', day: 'numeric' })
const yearDayFormat = new Intl.DateTimeFormat('zh-CN', { ...zone, year: 'numeric', month: 'long', day: 'numeric' })
const weekdayFormat = new Intl.DateTimeFormat('zh-CN', { ...zone, weekday: 'long' })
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
  const date = value && toDate(value)
  if (!date) return 'unknown'
  const { year, month, day } = calendarDay(date)
  return `${year}-${month}-${day}`
}

export function dateLabel(value) {
  const date = value && toDate(value)
  return date ? yearDayFormat.format(date) : '时间未记录'
}

export function monthKey(value) {
  const date = value && toDate(value)
  if (!date) return 'unknown'
  const { year, month } = calendarDay(date)
  return `${year}-${String(month).padStart(2, '0')}`
}

export function monthLabel(value) {
  const date = value && toDate(value)
  if (!date) return '时间未记录'
  const { year, month } = calendarDay(date)
  return `${year} · ${String(month).padStart(2, '0')}`
}

export function dayNumber(value) {
  const date = value && toDate(value)
  if (!date) return ''
  const { day } = calendarDay(date)
  return String(day).padStart(2, '0')
}

export function dayOfMonthLabel(value) {
  const date = value && toDate(value)
  if (!date) return '时间未记录'
  const { day } = calendarDay(date)
  return `${day}日`
}

export function groupByMonth(items) {
  const groups = []
  for (const item of items) {
    const time = postTime(item)
    const key = monthKey(time)
    const last = groups[groups.length - 1]
    if (last && last.key === key) last.items.push(item)
    else groups.push({ key, label: monthLabel(time), items: [item] })
  }
  return groups
}

export function photoSourceTitle(post) {
  if (post.title) return post.title
  return post.post_type === 'note' ? `${dateLabel(post.semantic_time)}的随记` : '没有标题的文章'
}

// 今天 / 昨天 / 11月17日 / 2024年3月2日
export function dayLabel(value, now = new Date()) {
  const date = value && toDate(value)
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
  const date = value && toDate(value)
  if (!date) return ''
  const label = dayLabel(value, now)
  return label === '今天' || label === '昨天'
    ? `${dayFormat.format(date)} ${weekdayFormat.format(date)}`
    : weekdayFormat.format(date)
}

// 写作后台稿纸眉头的读数：2026.11.23 与 14:32（北京时间）
const clockFormat = new Intl.DateTimeFormat('zh-CN', { ...zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })

export function ledgerDate(value) {
  const date = (value && toDate(value)) || new Date()
  const { year, month, day } = calendarDay(date)
  return `${year}.${String(month).padStart(2, '0')}.${String(day).padStart(2, '0')}`
}

export function clockTime(value) {
  const date = value && toDate(value)
  return date ? clockFormat.format(date) : ''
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
