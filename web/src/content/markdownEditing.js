import { CODE_SPAN, MATH_SPAN, codeFence, codeSpan } from './markdownSpans.js'

function blankLineBefore(text) {
  if (!text || text.endsWith('\n\n')) return ''
  return text.endsWith('\n') ? '\n' : '\n\n'
}

function blankLineAfter(text) {
  if (!text || text.startsWith('\n\n')) return ''
  return text.startsWith('\n') ? '\n' : '\n\n'
}

function replace(source, start, end, text, selectStart = 0, selectEnd = text.length) {
  return { body: source.slice(0, start) + text + source.slice(end), start: start + selectStart, end: start + selectEnd }
}

function insertBlock(source, start, end, text, selectStart = 0, selectEnd = text.length) {
  const before = blankLineBefore(source.slice(0, start))
  const after = blankLineAfter(source.slice(end))
  return replace(source, start, end, before + text + after, before.length + selectStart, before.length + selectEnd)
}

export function insertImagePlaceholders(source, position, images, files = []) {
  const block = [
    ...images.map(({ id }) => `[[ym-media:${id}]]`),
    ...files.map(({ id }) => `[[ym-file:${id}]]`),
  ].join('\n\n')
  const before = blankLineBefore(source.slice(0, position))
  const rest = source.slice(position)
  // 图片自成一段，下面总空出新的一段放光标：接着打字既不和图片挤在一行，也不会接到后面那段的开头。
  const opened = `${before}${block}\n\n`
  const caret = opened.length
  return replace(source, position, position, opened + (rest ? blankLineAfter(rest) : ''), caret, caret)
}

export function insideCodeFence(source, position) {
  let fence = null
  for (const line of source.slice(0, source.lastIndexOf('\n', position - 1) + 1).split('\n')) {
    const match = line.match(/^\s*(`{3,}|~{3,})(.*)$/)
    if (!match) continue
    if (!fence) fence = { marker: match[1][0], length: match[1].length }
    else if (match[1][0] === fence.marker && match[1].length >= fence.length && !match[2].trim()) fence = null
  }
  return Boolean(fence)
}

const QUOTE_PREFIX = /^(?:[ \t]*>[ \t]?)+/
const LIST_MARKER = /^([ \t]*)(?:([-*+])|(\d{1,9})([.)]))([ \t]+)(\[[ xX]\][ \t]+)?/

/**
 * 在列表项或引用里按回车：下一行接着写同样的记号（有序列表加一）。
 * 这一项是空的就结束列表或引用，空出一行回到正文。其余情况交给浏览器换行。
 */
export function continueMarkdownBlock(source, start, end) {
  if (start !== end || insideCodeFence(source, start)) return null
  const lineStart = source.lastIndexOf('\n', start - 1) + 1
  const newline = source.indexOf('\n', start)
  const lineEnd = newline === -1 ? source.length : newline
  const line = source.slice(lineStart, lineEnd)
  const quote = line.match(QUOTE_PREFIX)?.[0] ?? ''
  const item = line.slice(quote.length).match(LIST_MARKER)
  if (!quote && !item) return null

  const prefixLength = quote.length + (item?.[0].length ?? 0)
  if (start - lineStart < prefixLength) return null
  if (!line.slice(prefixLength).trim()) {
    const lead = lineStart === 0 || source.slice(0, lineStart).endsWith('\n\n') ? '' : '\n'
    return replace(source, lineStart, lineEnd, lead, lead.length, lead.length)
  }

  let marker = quote ? `${quote.trimEnd()} ` : ''
  if (item) {
    const [, indent, bullet, number, delimiter, gap, task] = item
    marker += indent + (bullet ?? `${Number(number) + 1}${delimiter}`) + gap + (task ? '[ ] ' : '')
  }
  const text = `\n${marker}`
  return replace(source, start, start, text, text.length, text.length)
}

/** 选中文字后粘贴一个网址：把选中的字变成指向它的链接。 */
function linkFromPastedUrl(source, start, end, text) {
  const url = text.trim()
  if (start === end || !/^https?:\/\/\S+$/i.test(url)) return null
  const label = source.slice(start, end)
  if (!label.trim() || /[\n[\]]/.test(label) || /^\s*https?:\/\//i.test(label)) return null
  const link = `[${label}](${url.replace(/\(/g, '%28').replace(/\)/g, '%29')})`
  return replace(source, start, end, link, link.length, link.length)
}

/**
 * 粘贴：选中文字时粘网址就成链接；网页、文档里带标题、加粗、链接、列表等格式的内容转成 Markdown。
 * 代码块里、或剪贴板里只有纯文字时返回 null，照浏览器原样粘贴。
 */
export function pasteIntoMarkdown(source, start, end, { text = '', html = '' }, toMarkdown) {
  if (insideCodeFence(source, start)) return null
  const link = linkFromPastedUrl(source, start, end, text)
  if (link) return link
  const markdown = html && toMarkdown?.(html)
  if (!markdown) return null
  if (!markdown.includes('\n')) return replace(source, start, end, markdown, markdown.length, markdown.length)
  return insertBlock(source, start, end, markdown, markdown.length, markdown.length)
}

const prefixes = {
  heading: ['## ', /^(## )/, '标题'],
  quote: ['> ', /^(> )/, '引用内容'],
  list: ['- ', /^(- )/, '列表项'],
  ordered: ['1. ', /^\d+\.\s+/, '列表项'],
}

export function markdownShortcut(event) {
  if (event.isComposing || event.repeat || event.altKey || !(event.ctrlKey || event.metaKey)) return null
  if (event.shiftKey) return { Digit7: 'ordered', Digit8: 'list', KeyK: 'link' }[event.code]
  return { b: 'bold', i: 'italic' }[event.key.toLowerCase()]
}

// 只认同一对记号。选区可以包含记号，也可以只选中记号内的文字。
function toggleInline(source, start, end, code) {
  const selection = source.slice(start, end)
  if (/[\r\n]/.test(selection)) return null
  const text = selection.trim()
  if (selection && !text) return null
  start += selection.length - selection.trimStart().length
  end = start + text.length

  if (text) {
    const lineStart = source.slice(0, start).lastIndexOf('\n') + 1
    const newline = source.indexOf('\n', end)
    const line = source.slice(lineStart, newline < 0 ? undefined : newline)
    const spans = new RegExp(code ? CODE_SPAN : MATH_SPAN, 'g')
    for (const match of line.matchAll(spans)) {
      const span = match[0]
      const size = code ? match[1].length : span.startsWith('$') ? 1 : 2
      const raw = span.slice(size, -size)
      const from = lineStart + match.index
      const to = from + span.length
      const pad = code && raw.startsWith(' ') && raw.endsWith(' ') && (raw[1] === '`' || raw.at(-2) === '`')
      const inset = size + Number(pad)
      if ((start === from && end === to) || (start === from + inset && end === to - inset)) {
        return replace(source, from, to, pad ? raw.slice(1, -1) : raw)
      }
    }
  }

  const content = text || (code ? '代码' : 'x')
  // 右侧紧跟数字时，美元符会被当成金额。这里沿用渲染器支持的另一种行内写法。
  const parens = /[$\d]/.test(source[end] || '') || /[$\\]/.test(source[start - 1] || '') || /(?<!\\)\$/.test(content)
  const wrapped = code ? codeSpan(content) : parens ? `\\(${content}\\)` : `$${content}$`
  const offset = (wrapped.length - content.length) / 2
  return replace(source, start, end, wrapped, offset, offset + content.length)
}

export function applyMarkdownFormat(source, start, end, action) {
  const selected = source.slice(start, end)
  if (action === 'inlineCode' || action === 'inlineMath') {
    return toggleInline(source, start, end, action === 'inlineCode')
  }
  if (action === 'bold' || action === 'italic') {
    const marker = action === 'bold' ? '**' : '*'
    const size = marker.length
    if (start >= size && source.slice(start - size, start) === marker && source.slice(end, end + size) === marker) {
      return replace(source, start - size, end + size, selected)
    }
    if (selected.length > size * 2 && selected.startsWith(marker) && selected.endsWith(marker)) {
      return replace(source, start, end, selected.slice(size, -size))
    }
    const text = selected || (action === 'bold' ? '加粗文字' : '倾斜文字')
    return replace(source, start, end, marker + text + marker, size, size + text.length)
  }
  if (action === 'link') {
    const label = selected || '链接文字'
    const urlStart = label.length + 3
    return replace(source, start, end, `[${label}](https://)`,
      selected ? urlStart : 1, selected ? urlStart + 'https://'.length : 1 + label.length)
  }
  if (action === 'code') {
    const text = selected || '代码'
    const fence = codeFence(text, 3)
    const offset = fence.length + 1
    return insertBlock(source, start, end, `${fence}\n${text}\n${fence}`, offset, offset + text.length)
  }
  if (action === 'math') {
    const text = selected || 'E = mc^2'
    return insertBlock(source, start, end, `$$\n${text}\n$$`, 3, 3 + text.length)
  }
  const [prefix, marker, fallback] = prefixes[action]
  if (!selected) return insertBlock(source, start, end, prefix + fallback, prefix.length, prefix.length + fallback.length)

  const lines = selected.split('\n')
  const unprefix = lines.filter(Boolean).every((line) => marker.test(line))
  let number = 0
  const formatted = lines.map((line) => {
    if (!line) return line
    const text = line.replace(marker, '')
    if (unprefix) return text
    return (action === 'ordered' ? `${++number}. ` : prefix) + text
  }).join('\n')
  return insertBlock(source, start, end, formatted)
}

function cleanHeadingText(raw) {
  return raw
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/[*_~]+/g, '')
    .trim()
}

export function extractMarkdownOutline(body) {
  if (!body) return []
  const source = String(body)
  const outline = []
  let index = 0
  let lineIndex = 0
  let fence = null

  while (index <= source.length) {
    const nl = source.indexOf('\n', index)
    const lineEnd = nl === -1 ? source.length : nl
    const rawLine = source.slice(index, lineEnd)
    const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine

    const fenceMatch = line.match(/^\s*(`{3,}|~{3,})(.*)$/)
    if (fenceMatch) {
      const marker = fenceMatch[1][0]
      const length = fenceMatch[1].length
      if (!fence) {
        fence = { marker, length }
      } else if (fence.marker === marker && length >= fence.length && !fenceMatch[2].trim()) {
        fence = null
      }
    } else if (!fence) {
      const headingMatch = line.match(/^ {0,3}(#{1,6})\s+(.+?)\s*#*\s*$/)
      if (headingMatch) {
        const text = cleanHeadingText(headingMatch[2])
        if (text) {
          outline.push({
            id: `h-${lineIndex}-${index}`,
            level: headingMatch[1].length,
            text,
            lineIndex,
            charOffset: index,
          })
        }
      }
    }

    if (nl === -1) break
    index = nl + 1
    lineIndex += 1
  }

  return outline
}

export function lineOffsetAt(source, position) {
  let line = 0
  let lineStart = 0
  for (let nl = source.indexOf('\n'); nl !== -1 && nl < position; nl = source.indexOf('\n', nl + 1)) {
    line += 1
    lineStart = nl + 1
  }
  return { line, column: position - lineStart }
}

// 直接读已经排好的着墨层。另造一份长文会让小数行高的舍入误差逐行累积。
// Markdown 每个源码行独占一块，行内可能还有多个着墨片段。纯文本共用一个文本节点。
export function measureTextareaRange(textarea, start, end = start) {
  const mirror = textarea?.parentElement.querySelector('.canvas-body-mirror')
  if (!mirror) return null
  const box = textarea.getBoundingClientRect()
  if (!box.width) return null

  let root = mirror
  let offset = start
  if (mirror.classList.contains('canvas-ink-layer')) {
    const pos = lineOffsetAt(textarea.value, start)
    root = mirror.children[pos.line]
    if (!root) return null
    offset = pos.column
  }
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  let node = walker.nextNode()
  while (node && offset >= node.length) {
    const next = walker.nextNode()
    if (!next) break
    offset -= node.length
    node = next
  }
  if (!node || offset > node.length) return null
  const range = document.createRange()
  range.setStart(node, offset)
  let remaining = offset + end - start
  while (remaining > node.length) {
    const next = walker.nextNode()
    if (!next) break
    remaining -= node.length
    node = next
  }
  range.setEnd(node, Math.min(remaining, node.length))
  let first = range.getClientRects()[0]
  // Chromium 在空行行首可能不给折叠选区矩形。镜像末尾也有换行，量它本身即可定位这一行。
  if (!first && start === end && node.data[offset] === '\n') {
    range.setEnd(node, offset + 1)
    first = range.getClientRects()[0]
  }
  if (!first) return null
  const { top, bottom, left, width, height } = first
  return {
    top, bottom, left, width, height, centerX: left + width / 2,
    localTop: top - box.top, localLeft: left - box.left,
  }
}
