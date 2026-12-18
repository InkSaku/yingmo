// 在 Jupyter 里，每个 Markdown 单元格单独排版；拼成一篇正文后，上一格没写完的代码块、标签，
// 重名的引用和脚注都会影响别的单元格。这里让每一格自成一体（D-198）。只处理字符串，不依赖浏览器。
const CODE_SPAN_RE = /(?<![\\`])(`+)(?!`)([\s\S]*?)(?<!`)\1(?!`)/g
const MATH_RE = /(?<!\\)\$\$[\s\S]*?(?<!\\)\$\$|(?<![\\$])\$(?!\$)(?:\\.|[^$\\\n])+?\$(?!\$)|\\\([\s\S]*?\\\)|\\\[[\s\S]*?\\\]|\\begin\{([a-z]+\*?)\}[\s\S]*?\\end\{\1\}/g
const FENCE_RE = /^ {0,3}(`{3,}|~{3,})(.*)$/
const ITEM_RE = /^( *)([-*+]|\d{1,9}[.)])( +|$)/
const QUOTE_RE = /^(?: {0,3}>[ \t]?)+/
const LEADING_RE = /^[ \t]*(?:(?:[-*+]|\d{1,9}[.)])[ \t]+)?/
// 这些标签里的内容原样保留；math/tex 脚本是公式，另行处理。
const LITERAL_RE = /<!--|<(pre|style|textarea|script)\b(?![^>]*(?:math\/tex|x-(?:la)?tex))[^>]*>/i
const TABLE_RULE_RE = /^ *\|? *:?-+:? *(?:\| *:?-+:? *)*\|? *$/
const KEPT_LINE_RE = /^\uE002\d+\uE003$/

// 先把不该改的片段换成记号，处理完再放回去。
function createMask() {
  const kept = []
  const restore = (text, limit = kept.length) => text.replace(/\uE002(\d+)\uE003/g,
    (mark, index) => (Number(index) < limit ? restore(kept[Number(index)], Number(index)) : mark))
  return { keep: (text) => `\uE002${kept.push(text) - 1}\uE003`, restore }
}

function maskMath(text) {
  const { keep, restore } = createMask()
  // 记号与外层的代码记号同形，编号从外层接着排会冲突，所以换一对字符。
  const masked = text.replace(MATH_RE, (math) => keep(math).replace('\uE002', '\uE004').replace('\uE003', '\uE005'))
  return {
    text: masked,
    restore: (value) => value.replace(/\uE004(\d+)\uE005/g, (mark, index) => restore(`\uE002${index}\uE003`)),
  }
}

/** 缩进里的 Tab 按四格一停展开，和正文渲染一致。 */
function expandLeadingTabs(line) {
  const lead = line.match(LEADING_RE)[0]
  if (!lead.includes('\t')) return line
  let expanded = ''
  for (const char of lead) expanded += char === '\t' ? ' '.repeat(4 - (expanded.length % 4)) : char
  return expanded + line.slice(lead.length)
}

/** 逐行跟踪引用和列表，算出每一行相对所在容器的缩进。 */
export function createContainers() {
  const columns = []
  let quoteDepth = 0
  return (line) => {
    const quote = line.match(QUOTE_RE)?.[0] || ''
    const depth = (quote.match(/>/g) || []).length
    if (depth !== quoteDepth) { columns.length = 0; quoteDepth = depth }
    const content = line.slice(quote.length)
    const indent = content.match(/^ */)[0].length
    if (content.trim()) while (columns.length && columns.at(-1) > indent) columns.pop()
    const item = (indent <= 3 || columns.length) ? content.match(ITEM_RE) : null
    if (item) columns.push(item[0].length)
    const base = columns.at(-1) || 0
    return { quote, depth, content, indent, item, base, relative: content.slice(item ? item[0].length : Math.min(base, indent)) }
  }
}

/**
 * 换下单元格里的代码（围栏、缩进代码、行内代码）、<pre> 一类原样内容和注释，并把没有收尾的补上。
 * 代码按整行换下，处理其余文字时不会碰到它们。
 */
export function protectCode(source) {
  const { keep, restore } = createMask()
  const lines = source.split('\n').map(expandLeadingTabs)
  const output = []
  const locate = createContainers()
  let fence = null
  let indentedCode = false
  let previousBlank = true

  const closeFence = () => {
    if (output.slice(fence.start + 1).some(({ raw }) => raw.trim())) output.push({ text: keep(fence.prefix + fence.marker), raw: '' })
    else output.length = fence.start
    fence = null
  }

  for (let index = 0; index < lines.length; index += 1) {
    let line = lines[index]
    if (fence) {
      const quote = line.match(QUOTE_RE)?.[0] || ''
      const content = line.slice(quote.length)
      const indent = content.match(/^ */)[0].length
      const left = (quote.match(/>/g) || []).length < fence.depth || (content.trim() && indent < fence.base)
      if (!left) {
        output.push({ text: keep(line), raw: line.slice(quote.length) })
        const close = content.slice(fence.base).match(FENCE_RE)
        if (close && close[1][0] === fence.marker[0] && close[1].length >= fence.marker.length && !close[2].trim()) fence = null
        previousBlank = true
        continue
      }
      // 列表项或引用已经结束，里面的代码块跟着结束。
      closeFence()
      previousBlank = true
    }

    const { quote, depth, content, indent, item, base, relative } = locate(line)
    const blank = !content.trim()
    const deep = !item && !blank && indent - base >= 4
    if ((deep && (previousBlank || indentedCode)) || (indentedCode && blank)) {
      indentedCode = true
      output.push({ text: keep(line), raw: line })
      continue
    }
    indentedCode = false
    const open = relative.match(FENCE_RE)
    if (open && !(open[1][0] === '`' && open[2].includes('`'))) {
      fence = { marker: open[1], base, depth, prefix: quote + ' '.repeat(item ? base : indent), start: output.length }
      output.push({ text: keep(line), raw: line })
      continue
    }
    // 找 <pre>、注释等的收尾，可能在后面几行；行内代码里提到的标签不算。
    for (let from = 0; ;) {
      const bare = line.replace(CODE_SPAN_RE, (span) => ' '.repeat(span.length))
      const literal = bare.slice(from).match(LITERAL_RE)
      if (!literal) break
      const start = from + literal.index
      const ending = literal[1] ? `</${literal[1].toLowerCase()}>` : '-->'
      const rest = [line.slice(start), ...lines.slice(index + 1)].join('\n')
      const found = rest.toLowerCase().indexOf(ending, literal[0].length)
      const region = found < 0 ? `${rest}${ending}` : rest.slice(0, found + ending.length)
      const [tail, ...remaining] = found < 0 ? [''] : rest.slice(found + ending.length).split('\n')
      const mark = keep(region)
      line = line.slice(0, start) + mark + tail
      from = start + mark.length
      lines.splice(index + 1, lines.length, ...remaining)
    }
    output.push({ text: line, raw: line, prose: true, starts: Boolean(item) || /^ {0,3}#{1,6}\s/.test(relative) })
    previousBlank = blank
  }
  if (fence) closeFence()

  // 行内代码可以跨行，但不会跨段落。
  const result = []
  for (let index = 0; index < output.length; index += 1) {
    const { text, prose } = output[index]
    if (!prose || !text.trim()) { result.push(text); continue }
    let end = index + 1
    while (end < output.length && output[end].prose && output[end].text.trim() && !output[end].starts) end += 1
    result.push(output.slice(index, end).map((line) => line.text).join('\n').replace(CODE_SPAN_RE, (span) => keep(span)))
    index = end - 1
  }
  return { text: result.join('\n'), restore }
}

function referenceKey(label) {
  return label.trim().replace(/\s+/g, ' ').toLowerCase()
}

/** 引用式链接和图片就地改成行内写法，再去掉定义：别的单元格可能用同样的编号指向别处。 */
export function inlineReferences(source) {
  if (!/\]:/.test(source)) return source
  const { text, restore } = maskMath(source)
  const references = new Map()
  let afterText = false
  const lines = []
  for (const line of text.split('\n')) {
    const match = line.match(/^((?:[ \t]*>)*[ \t]*)\[(?!\^)((?:\\.|[^[\]\\])+)\]:[ \t]*(?:<([^<>]*)>|(\S+))(?:[ \t]+(?:"([^"]*)"|'([^']*)'|\(([^()]*)\)))?[ \t]*$/)
    if (!match) {
      lines.push(line)
      afterText = Boolean(line.trim()) && !KEPT_LINE_RE.test(line) && !/^ {0,3}#{1,6}\s/.test(line)
      continue
    }
    // 紧跟在一段文字后面的不是定义，Jupyter 会把它显示出来。
    if (afterText) { lines.push(line.replace('[', '&#91;')); continue }
    const key = referenceKey(match[2])
    if (!references.has(key)) {
      const target = match[3] ?? match[4]
      const title = match[5] ?? match[6] ?? match[7]
      references.set(key, `(${/[\s()]/.test(target) ? `<${target}>` : target}${title ? ` "${title}"` : ''})`)
    }
    if (match[1].includes('>')) lines.push(match[1].trimEnd())
  }
  if (!references.size) return restore(lines.join('\n'))
  const inline = (match, label, alternative, offset, whole) => {
    if (whole[offset + match.length] === '(') return ''
    return references.get(referenceKey(alternative?.trim() ? alternative : label)) || ''
  }
  const resolved = lines.join('\n')
    .replace(/(?<!\\)!\[((?:\\.|[^[\]\\])*)\](?:\[((?:\\.|[^[\]\\])*)\])?/g, (match, label, alternative, offset, whole) => {
      const target = inline(match, label, alternative, offset, whole)
      return target ? `![${label}]${target}` : match
    })
    .replace(/(?<![\\!])\[((?:\\.|\[(?:\\.|[^[\]\\])*\]|[^[\]\\])+)\](?:\[((?:\\.|[^[\]\\])*)\])?/g, (match, label, alternative, offset, whole) => {
      const target = label.startsWith('^') ? '' : inline(match, label, alternative, offset, whole)
      return target ? `[${label}]${target}` : match
    })
  return restore(resolved)
}

const FOOTNOTE_RE = /^(?:[ \t]*>)*[ \t]*\[\^([^\]\n]+)\]:/gm

/** 一段 Markdown 里定义了哪些脚注。 */
export function footnoteLabels(source) {
  return new Set(Array.from(protectCode(source).text.matchAll(FOOTNOTE_RE), (match) => match[1]))
}

/** 脚注与前面的重名时换一个名字；used 记下用过的名字。 */
export function renameFootnotes(source, used) {
  const labels = new Set(Array.from(source.matchAll(FOOTNOTE_RE), (match) => match[1]))
  if (!labels.size) return source
  const renamed = new Map()
  for (const label of labels) {
    let name = label
    for (let count = 2; used.has(name) || (name !== label && labels.has(name)); count += 1) name = `${label}-${count}`
    if (name !== label) renamed.set(label, name)
    used.add(name)
  }
  if (!renamed.size) return source
  const { text, restore } = maskMath(source)
  return restore(text.replace(/\[\^([^\]\n]+)\]/g, (match, label) => (renamed.has(label) ? `[^${renamed.get(label)}]` : match)))
}

function tableCells(row) {
  const text = row.replace(/\\\|/g, '').trim()
  return text.includes('|') ? text.replace(/^\||\|$/g, '').split('|').length : 0
}

/** 找出表格占的行。表格行里不能换行，图片和公式只能留在原处。 */
export function tableLines(lines) {
  const rows = new Set()
  const content = (line) => line.replace(QUOTE_RE, '')
  for (let index = 1; index < lines.length; index += 1) {
    const rule = content(lines[index])
    if (!rule.includes('|') || !TABLE_RULE_RE.test(rule) || tableCells(content(lines[index - 1])) !== tableCells(rule)) continue
    rows.add(index - 1)
    while (index < lines.length && content(lines[index]).trim()) { rows.add(index); index += 1 }
  }
  return rows
}

// 属性要写得像属性才算标签，“a<b 且 c>d” 不是。
const ATTRIBUTES = /(?:\s+[a-z_:@][\w.:@-]*(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*\s*\/?/.source
const TAG = (names) => new RegExp(`<(/?)(${names})(${ATTRIBUTES})>`, 'gi')
const SHELL_RE = TAG('div|center|p|section|article|figure|figcaption|details|summary|main|header|footer|aside|nav')

function oneLine(text) {
  return text.replace(/[ \t]*\n[ \t]*(?:>[ \t]*)*/g, ' ')
}

/** 跨行的图片标签、链接里的图片、折叠标题收成一行，后面按行处理。 */
export function joinHtmlLines(text) {
  return text
    .replace(/<img\b[^<>]*>/gi, oneLine)
    .replace(/(<a\b[^<>]*>)\s*(<img\b[^<>]*>)\s*(<\/a\s*>)/gi, '$1$2$3')
    .replace(/<summary\b[^>]*>[\s\S]*?<\/summary\s*>/gi, oneLine)
}

/** 去掉只管排版的外壳（居中、提示框、折叠块），里面的文字照常当 Markdown 排版；折叠标题改成加粗的一段。 */
export function removeHtmlShells(line) {
  return line
    .replace(/<summary\b[^>]*>(.*?)<\/summary\s*>/gi, (match, label) => {
      const title = label.replace(/<\/?[a-z][^>]*>/gi, '').replace(/^\s*#{1,6}\s+/, '').replace(/\*\*/g, '').trim()
      return title ? `\n\n**${title}**\n\n` : '\n\n'
    })
    .replace(SHELL_RE, (match, closing, name, attributes) => {
      const id = closing ? null : attributes.match(/\sid\s*=\s*(?:"([-\w]+)"|'([-\w]+)'|([-\w]+))/i)
      return id ? `\n\n<a id="${id[1] ?? id[2] ?? id[3]}"></a>\n\n` : '\n\n'
    })
}

const FORMATTING = 'a|abbr|b|big|cite|code|del|em|font|i|ins|kbd|label|mark|q|s|samp|small|span|strike|strong|sub|sup|tt|u|var'
const BLOCKS = 'address|audio|blockquote|button|canvas|caption|colgroup|dd|dl|dt|fieldset|form|h[1-6]|iframe|legend|li|map|math|menu|noscript|object|ol|option|output|progress|select|svg|table|tbody|td|tfoot|th|thead|tr|ul|video'
const BALANCED_RE = TAG(`${FORMATTING}|${BLOCKS}`)
const FORMATTING_RE = new RegExp(`^(?:${FORMATTING})$`)

/** 没有收尾的标签会一直影响到文末：锚点和标题就地收住，表格、列表在单元格末尾收住，加粗一类去掉开头。 */
export function closeHtmlTags(source) {
  if (!source.includes('<')) return source
  const { text, restore } = maskMath(source)
  const open = []
  const unclosed = []
  for (const match of text.matchAll(BALANCED_RE)) {
    const name = match[2].toLowerCase()
    if (!match[1]) { open.push({ name, at: match.index, end: match.index + match[0].length }); continue }
    const from = open.findLastIndex((tag) => tag.name === name)
    if (from < 0) continue
    unclosed.push(...open.splice(from).slice(1).filter((tag) => FORMATTING_RE.test(tag.name)))
  }
  let result = text
  const tail = []
  for (const tag of [...unclosed, ...open].sort((left, right) => right.at - left.at)) {
    if (tag.name === 'a') result = `${result.slice(0, tag.end)}</a>${result.slice(tag.end)}`
    else if (FORMATTING_RE.test(tag.name)) result = result.slice(0, tag.at) + result.slice(tag.end)
    else if (/^h[1-6]$/.test(tag.name)) {
      const end = result.indexOf('\n', tag.end)
      result = end < 0 ? `${result}</${tag.name}>` : `${result.slice(0, end)}</${tag.name}>${result.slice(end)}`
    } else tail.push(`</${tag.name}>`)
  }
  return restore(tail.length ? `${result.replace(/\s+$/, '')}\n${tail.join('')}` : result)
}

// 上一段以列表结尾、下一段又是从头编号的列表（或缩进的内容）时，正文会把它们并成一个列表。
function continuesList(previous, next) {
  const start = next.match(/^ {0,3}(\d{1,9})[.)] /)
  if (!start && !/^(?: {2,}|\t)\S/.test(next)) return false
  const lines = previous.trimEnd().split('\n')
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    const line = lines[index]
    if (!line.trim() || /^(?: {2}|\t)/.test(line)) continue
    const item = line.match(/^ ?(?:[-*+]|(\d{1,9})[.)]) /)
    if (item) return start ? Boolean(item[1]) && Number(start[1]) !== Number(item[1]) + 1 : true
    if (index === 0 || !lines[index - 1].trim()) return false
  }
  return false
}

/** 把各段接成正文；会连成一个列表的两段之间放一个不显示的注释隔开。 */
export function joinBlocks(blocks) {
  return blocks.map((block, index) => {
    if (!index) return block
    return `${continuesList(blocks[index - 1], block) ? '\n\n<!-- -->\n\n' : '\n\n'}${block}`
  }).join('')
}
