import { CODE_SPAN, MATH_SPAN } from './markdownSpans.js'

// 写作后台的「着墨层」：把 Markdown 源码按行切成带语义的片段，
// 垫在透明文本框下面显示。只给颜色和底色，不改字体、字号与字重，
// 所以每个字的位置和文本框完全一致。各片段的文字拼起来必须等于原行。

const FENCE = /^(\s*)(`{3,}|~{3,})(.*)$/
const HEADING = /^(#{1,6})(\s+)(.*)$/
const QUOTE = /^(\s*(?:>\s?)+)(.*)$/
const LIST = /^(\s*)([-*+]|\d+[.)])(\s+)(.*)$/
const RULE = /^\s*([-*_])(?:\s*\1){2,}\s*$/
const MEDIA_LINE = /^\s*\[\[ym-(?:media|file):\d+\]\]\s*$/
const TABLE = /^\s*\|/
const MATH_FENCE = /^\s*\$\$\s*$/
const MATH_LINE = /^\s*\$\$.+\$\$\s*$/

// 行内记号：按出现顺序挑最早、最长的一个
const INLINE = [
  { kind: 'code', re: CODE_SPAN },
  { kind: 'media', re: /\[\[ym-(?:media|file):\d+\]\]/g },
  { kind: 'math', re: MATH_SPAN },
  { kind: 'link', re: /!?\[[^\]\n]*\]\([^)\n]*\)/g },
  { kind: 'strong', re: /\*\*[^*\n]+\*\*|__[^_\n]+__/g },
]

function seg(text, kind = '') {
  return text ? [{ text, kind }] : []
}

const INLINE_HINT = /[`[\]$*_\\!]/

function inline(text) {
  if (!text) return []
  if (!INLINE_HINT.test(text)) return [{ text, kind: '' }]
  const parts = []
  let rest = text
  while (rest) {
    let best = null
    for (const { kind, re } of INLINE) {
      re.lastIndex = 0
      const match = re.exec(rest)
      if (match && (!best || match.index < best.index)) best = { kind, index: match.index, value: match[0] }
    }
    if (!best) {
      parts.push(...seg(rest))
      break
    }
    parts.push(...seg(rest.slice(0, best.index)))
    parts.push(...inlineToken(best.kind, best.value))
    rest = rest.slice(best.index + best.value.length)
  }
  return parts
}

function inlineToken(kind, value) {
  if (kind === 'link') {
    const close = value.indexOf('](')
    const open = value.startsWith('!') ? 2 : 1
    return [
      ...seg(value.slice(0, open), 'mark'),
      ...seg(value.slice(open, close), 'link'),
      ...seg(value.slice(close), 'mark'),
    ]
  }
  if (kind === 'strong') {
    return [...seg(value.slice(0, 2), 'mark'), ...seg(value.slice(2, -2), 'strong'), ...seg(value.slice(-2), 'mark')]
  }
  return seg(value, kind)
}

function line(kind, parts, extra = {}) {
  return { kind, parts, ...extra }
}

export function inkLines(source, cache = null) {
  const lines = String(source ?? '').split('\n')
  const result = []
  const prevNormal = cache?.normal
  const nextNormal = cache ? new Map() : null
  let fence = null
  let math = false

  for (const text of lines) {
    if (fence) {
      const close = text.match(FENCE)
      if (close && close[2][0] === fence.char && close[2].length >= fence.size && !close[3].trim()) {
        result.push(line('fence', seg(text, 'mark'), { block: fence.block, edge: 'end' }))
        fence = null
      } else {
        result.push(line(fence.block, seg(text)))
      }
      continue
    }
    if (math) {
      if (MATH_FENCE.test(text)) {
        result.push(line('math-fence', seg(text, 'mark'), { block: 'math', edge: 'end' }))
        math = false
      } else {
        result.push(line('math', seg(text)))
      }
      continue
    }

    const cached = prevNormal?.get(text)
    if (cached) {
      result.push(cached)
      nextNormal.set(text, cached)
      continue
    }

    const open = text.match(FENCE)
    if (open) {
      const lang = open[3].trim().toLowerCase()
      const block = lang === 'output' ? 'output' : 'code'
      fence = { char: open[2][0], size: open[2].length, block }
      result.push(line('fence', [
        ...seg(open[1] + open[2], 'mark'),
        ...seg(open[3], 'lang'),
      ], { block, edge: 'start' }))
      continue
    }
    if (MATH_FENCE.test(text)) {
      math = true
      result.push(line('math-fence', seg(text, 'mark'), { block: 'math', edge: 'start' }))
      continue
    }
    if (MATH_LINE.test(text)) {
      result.push(line('math', seg(text), { block: 'math', edge: 'both' }))
      continue
    }

    let parsed
    if (MEDIA_LINE.test(text)) {
      parsed = line('media', seg(text, 'media'))
    } else {
      const heading = text.match(HEADING)
      if (heading) {
        parsed = line('heading', [
          ...seg(heading[1] + heading[2], 'mark'),
          ...inline(heading[3]),
        ], { level: heading[1].length })
      } else if (RULE.test(text)) {
        parsed = line('rule', seg(text, 'mark'))
      } else {
        const quote = text.match(QUOTE)
        if (quote) {
          parsed = line('quote', [...seg(quote[1], 'mark'), ...inline(quote[2])])
        } else {
          const list = text.match(LIST)
          if (list) {
            parsed = line('list', [
              ...seg(list[1]),
              ...seg(list[2], 'bullet'),
              ...seg(list[3]),
              ...inline(list[4]),
            ])
          } else if (TABLE.test(text)) {
            parsed = line('table', text.split(/(\|)/).filter(Boolean).map((part) => (
              { text: part, kind: part === '|' ? 'mark' : '' }
            )))
          } else {
            parsed = line(text.trim() ? 'text' : 'blank', inline(text))
          }
        }
      }
    }
    result.push(parsed)
    nextNormal?.set(text, parsed)
  }

  if (cache) cache.normal = nextNormal

  // 给连续的代码、公式、运行结果标出首尾行，好画成一整条底带
  for (let index = 0; index < result.length; index += 1) {
    const current = result[index]
    const block = current.block || (['code', 'output', 'math'].includes(current.kind) ? current.kind : null)
    if (!block) continue
    current.block = block
    const previous = result[index - 1]
    const next = result[index + 1]
    const sameBlock = (other) => other && (other.block === block || other.kind === block) && other.edge !== 'both'
    if (current.edge === 'both') continue
    if (!current.edge) {
      const first = !sameBlock(previous) || previous.edge === 'end'
      const last = !sameBlock(next) || next.edge === 'start'
      if (first && last) current.edge = 'both'
      else if (first) current.edge = 'start'
      else if (last) current.edge = 'end'
    }
  }
  return result
}
