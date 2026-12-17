// D-029。表单保存不带偏移量的北京时间，日历按 UTC 字段运算，避开设备时区与夏令时。
export function beijingDateTime(value) {
  if (value == null || value === '') return ''
  const instant = new Date(value).getTime()
  return new Date(instant + 8 * 60 * 60 * 1000).toISOString().slice(0, 16)
}

export function twoDigits(number) {
  return String(number).padStart(2, '0')
}

export function shiftDate(day, { days = 0, months = 0 }) {
  const date = new Date(day + 'T00:00:00Z')
  if (months) {
    const original = date.getUTCDate()
    date.setUTCMonth(date.getUTCMonth() + months + 1, 0)
    date.setUTCDate(Math.min(original, date.getUTCDate()))
  }
  date.setUTCDate(date.getUTCDate() + days)
  if (date.getUTCFullYear() < 1 || date.getUTCFullYear() > 9999) return null
  return date.toISOString().slice(0, 10)
}

export function monthDays(month) {
  const first = month + '-01'
  const offset = new Date(first + 'T00:00:00Z').getUTCDay()
  return Array.from({ length: 42 }, (_, index) => shiftDate(first, { days: index - offset }))
}
