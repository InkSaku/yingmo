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

export function dotDateLabel(value) {
  const date = value && toDate(value)
  if (!date) return '时间未记录'
  const { year, month, day } = calendarDay(date)
  return `${year}.${String(month).padStart(2, '0')}.${String(day).padStart(2, '0')}`
}

const CHINESE_MONTHS = [
  '', '一月', '二月', '三月', '四月', '五月', '六月',
  '七月', '八月', '九月', '十月', '十一月', '十二月',
]

const CHINESE_DAYS = [
  '', '一日', '二日', '三日', '四日', '五日', '六日', '七日', '八日', '九日', '十日',
  '十一日', '十二日', '十三日', '十四日', '十五日', '十六日', '十七日', '十八日', '十九日', '二十日',
  '二十一日', '二十二日', '二十三日', '二十四日', '二十五日', '二十六日', '二十七日', '二十八日', '二十九日', '三十日', '三十一日',
]

const CHINESE_YEAR_DIGITS = ['〇', '一', '二', '三', '四', '五', '六', '七', '八', '九']

export function calendarParts(value) {
  const date = value && toDate(value)
  return date ? calendarDay(date) : null
}

export function chineseMonthDayLabel(value, now = new Date()) {
  const parts = calendarParts(value)
  if (!parts) return '时间未记录'
  const m = CHINESE_MONTHS[parts.month] || `${parts.month}月`
  const d = CHINESE_DAYS[parts.day] || `${parts.day}日`
  const today = calendarDay(now)
  if (parts.year === today.year) return `${m}${d}`
  const yearCn = [...String(parts.year)].map((ch) => CHINESE_YEAR_DIGITS[Number(ch)] ?? ch).join('')
  return `${yearCn}年 ${m}${d}`
}

export function monthDayPair(value) {
  const parts = calendarParts(value)
  if (!parts) return null
  return {
    year: parts.year,
    month: String(parts.month).padStart(2, '0'),
    day: String(parts.day).padStart(2, '0'),
  }
}

export function shortDotMonthDay(value, now = new Date()) {
  const parts = calendarParts(value)
  if (!parts) return ''
  const md = `${String(parts.month).padStart(2, '0')}.${String(parts.day).padStart(2, '0')}`
  const today = calendarDay(now)
  return parts.year === today.year ? md : `${parts.year}.${md}`
}

export function spacedMonthDayLabel(value, now = new Date()) {
  const date = value && toDate(value)
  if (!date) return '时间未记录'
  const { year, month, day } = calendarDay(date)
  const today = calendarDay(now)
  return year === today.year ? `${month} 月 ${day} 日` : `${year} 年 ${month} 月 ${day} 日`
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

export function noteDayDate(value, now = new Date()) {
  const date = value && toDate(value)
  if (!date) return null
  const { year, month, day } = calendarDay(date)
  const weekday = weekdayFormat.format(date)
  return {
    number: String(day).padStart(2, '0'),
    year: year === calendarDay(now).year ? null : year,
    month: CHINESE_MONTHS[month],
    weekday: weekday.replace('星期', '周'),
    label: `${yearDayFormat.format(date)} ${weekday}`,
  }
}

// 写作后台：顶栏状态胶囊用 14:32 写保存时间（北京时间）
const clockFormat = new Intl.DateTimeFormat('zh-CN', { ...zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })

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

/**
 * 清洗后端摘录里残留的 Markdown 括号网址、裸 URL、多余换行与省略号拼贴，
 * 供文章列表、归档详览、分类/标签详情与搜索条目共用。
 */
export function cleanPlainExcerpt(raw) {
  if (!raw) return ''
  return String(raw)
    .replace(/[（(]\s*https?:\/\/[^）)\s]+\s*[）)]/g, '')
    .replace(/https?:\/\/\S+/g, '')
    // 段落接缝在中文标点后直接连上，不留西文空格；其余接缝仍用一个空格。
    .replace(/([。！？；：，、…”’」』）】》])\s*\n+\s*/g, '$1')
    .replace(/\s*\n+\s*/g, ' ')
    .replace(/[ \t]{2,}/g, ' ')
    .trim()
    .replace(/[。.]\.{1,}$|\.{2,}$/, '…')
    .replace(/。…$/, '…')
}
