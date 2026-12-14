/*
 * 中文标题按词断行（D-170）。浏览器默认在任意两个汉字之间都能换行，配上 text-wrap: balance，
 * 《雨停后的楼梯间与窗外低云》会被拆成「楼梯 / 间」。这里先用浏览器自带的分词切词，再按几条排版习惯
 * 把词粘成短语，只在短语之间留断行点；外层用 word-break: keep-all 禁掉字间换行，
 * 一个短语长过整行时再由 overflow-wrap: anywhere 兜底硬断。
 *
 * - 单个汉字粘在前一个词后面（「楼梯」+「间」、「窗外」+「低」+「云」）。
 * - 单字介词、连词（与、和、在、从……）改跟后面的词走，免得「与」落在行尾。
 * - 书名号、引号里的内容不拆开。
 * - 标点不出现在行首，开括号、开引号不留在行尾。
 * - 西文之间照旧由空格和连字符断行，不另加断点。
 */

const HAN = /\p{Script=Han}/u
const OPENERS = new Set([...'（《「『“‘〈【〔([{'])
const CLOSERS = new Set([...'）》」』”’〉】〕)]}，。、；：？！…—·,.;:?!%'])
const QUOTE_OPEN = new Set([...'《「『“〈'])
const QUOTE_CLOSE = new Set([...'》」』”〉'])
const LEADING = new Set([...'与和及或跟同在从把被对向为给让往于自'])

let segmenter

function wordSegmenter() {
  if (segmenter === undefined) {
    segmenter = typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function'
      ? new Intl.Segmenter('zh', { granularity: 'word' })
      : null
  }
  return segmenter
}

const cache = new Map()

/** 返回按短语切开的字符串数组；不含汉字、或浏览器不支持分词时返回 null，按原文排。 */
export function phraseChunks(text) {
  if (typeof text !== 'string' || !HAN.test(text)) return null
  if (cache.has(text)) return cache.get(text)
  const words = wordSegmenter()
  if (!words) return null

  const segments = Array.from(words.segment(text), (part) => part.segment)
  const chunks = ['']
  let quoteDepth = 0
  let glueNext = false

  segments.forEach((segment, index) => {
    const current = chunks[chunks.length - 1]
    const first = segment[0]
    const last = current.at(-1)
    const single = [...segment].length === 1 && HAN.test(segment)
    const leadsNext = single && LEADING.has(segment) && HAN.test(segments[index + 1] ?? '')
    const breakable = current !== ''
      && quoteDepth === 0
      && !glueNext
      && !/\s/.test(first) && !/\s/.test(last)
      && !CLOSERS.has(first)
      && !OPENERS.has(last)
      && !(single && !leadsNext)
      && (HAN.test(first) || HAN.test(last) || OPENERS.has(first))

    if (breakable) chunks.push(segment)
    else chunks[chunks.length - 1] = current + segment

    for (const char of segment) {
      if (QUOTE_OPEN.has(char)) quoteDepth += 1
      else if (QUOTE_CLOSE.has(char)) quoteDepth = Math.max(0, quoteDepth - 1)
    }
    glueNext = leadsNext
  })

  const result = chunks.length > 1 ? chunks : null
  if (cache.size > 500) cache.clear()
  cache.set(text, result)
  return result
}
