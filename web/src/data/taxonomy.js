import { COMMUNITY_TIME_ZONE } from './feedFormat.js'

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

// D-070：标签索引按拼音首字母分组。每个声母区间取第一个字作边界，用中文拼音排序比较就能得到首字母，
// 不用在阅读页加载拼音词典。多音字按排序规则只取一个读音，例如「调参」会归到 D。
const pinyinCollator = new Intl.Collator('zh-Hans-CN-u-co-pinyin', { sensitivity: 'base', numeric: true })
const PINYIN_BOUNDARIES = [
  ['A', '阿'], ['B', '八'], ['C', '嚓'], ['D', '哒'], ['E', '妸'], ['F', '发'], ['G', '旮'], ['H', '哈'],
  ['J', '丌'], ['K', '咔'], ['L', '垃'], ['M', '妈'], ['N', '拿'], ['O', '噢'], ['P', '妑'], ['Q', '七'],
  ['R', '冉'], ['S', '仨'], ['T', '他'], ['W', '屲'], ['X', '夕'], ['Y', '丫'], ['Z', '帀'],
]

export const INDEX_LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')

export function taxonomyInitial(name) {
  const first = String(name || '').trim().charAt(0)
  if (/[a-z]/i.test(first)) return first.toUpperCase()
  if (!/[\u3400-\u9fff]/.test(first)) return '#'
  let letter = '#'
  for (const [candidate, boundary] of PINYIN_BOUNDARIES) {
    if (pinyinCollator.compare(first, boundary) < 0) break
    letter = candidate
  }
  return letter
}

export function groupTagsByInitial(items = []) {
  const groups = new Map()
  const sorted = [...items].sort((a, b) => pinyinCollator.compare(String(a?.name || ''), String(b?.name || '')))
  for (const item of sorted) {
    const letter = taxonomyInitial(item?.name)
    if (!groups.has(letter)) groups.set(letter, [])
    groups.get(letter).push(item)
  }
  return [...groups.entries()]
    .sort(([a], [b]) => Number(a === '#') - Number(b === '#') || a.localeCompare(b))
    .map(([letter, tags]) => ({ letter, tags }))
}

// 分类名按字宽估算：汉字算 1，西文算半个，超过 6 个字宽就换小一号的字。
export function categoryNameIsLong(name) {
  let width = 0
  for (const char of String(name || '')) width += /[\u2E80-\uFFFF]/.test(char) ? 1 : 0.55
  return width > 6
}

const tocDateParts = new Intl.DateTimeFormat('en-US', {
  timeZone: COMMUNITY_TIME_ZONE,
  year: 'numeric',
  month: 'numeric',
  day: '2-digit',
})

function dateParts(value) {
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return null
  return Object.fromEntries(tocDateParts.formatToParts(date).map(({ type, value: part }) => [type, part]))
}

// 目录里的日期按北京时间：今年只写「月.日」，往年带上年份。
export function formatTocDate(value, now = new Date()) {
  const parts = value ? dateParts(value) : null
  if (!parts) return ''
  const day = `${parts.month}.${parts.day}`
  return parts.year === dateParts(now)?.year ? day : `${parts.year}.${day}`
}
