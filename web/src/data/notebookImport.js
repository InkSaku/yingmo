// 把 Jupyter Notebook（.ipynb，nbformat 4）转换成正文 Markdown。只搬运内容，不执行代码：
// Markdown 单元格保留内容并统一公式写法；代码单元格变成代码块；运行结果按“LaTeX > 图片 > Markdown >
// 表格 > 纯文本”的顺序取一种呈现。图片先用占位符记下，由编辑器上传为文章图片后再替换。
import {
  closeHtmlTags, createContainers, footnoteLabels, inlineReferences, joinBlocks, joinHtmlLines,
  protectCode, removeHtmlShells, renameFootnotes, tableLines,
} from './notebookCell.js'
import { MAX_NOTEBOOK_BODY_BYTES } from './notebookFile.js'
import { normalizeNotebookMath, notebookLatexBlock, notebookMathFromHtml } from './notebookMath.js'

const RASTER_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp']
const IMAGE_EXTENSIONS = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' }
const OUTPUT_LANGUAGE = 'output'
// 终端颜色与标题控制序列（ESC[…m、ESC]…BEL）。
// eslint-disable-next-line no-control-regex
const ANSI_RE = /\u001b\[[0-9;?]*[ -/]*[@-~]|\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)/g
// 文件名带空格时 Jupyter / VS Code 会写成 ![](<attachment:截屏 02.50.png>)，两种写法都要认。
const MD_IMAGE_OPEN_RE = /(?<!\\)!\[(?:\\.|[^\]\\\n])*\]\([ \t]*/g
// 一律不越过下一个 “<”，免得一串没写完的标签把匹配拖到几十秒。
const HTML_IMAGE_RE = /<img\b[^<>]*?\bsrc\s*=\s*(?:"([^"<>]*)"|'([^'<>]*)'|([^\s<>"']+))[^<>]*>/gi
const DATA_IMAGE_RE = /^data:(image\/(?:png|jpeg|gif|webp|svg\+xml));base64,([A-Za-z0-9+/=\s]+)$/i
const REMOTE_URL_RE = /^(?:https?:)?\/\//i
const WIDGET_TYPES = ['application/vnd.jupyter.widget-view+json', 'application/vnd.jupyter.widget-state+json']
// 训练日志这类输出在文章里只留头尾；单行过长（打印整个数组）也截断。
const OUTPUT_MAX_LINES = 60
const OUTPUT_HEAD_LINES = 40
const OUTPUT_TAIL_LINES = 12
const OUTPUT_MAX_LINE_LENGTH = 2000
const OBJECT_REPR_RE = /^<[\w.]+ object>$/

function joined(value) {
  return Array.isArray(value) ? value.join('') : String(value ?? '')
}

function withoutEdgeNewlines(value) {
  return value.replace(/^\n+/, '').replace(/\s+$/, '')
}

function clipOutput(text, stats) {
  let clipped = false
  let lines = text.replace(/\n+$/, '').split('\n').map((line) => {
    if (line.length <= OUTPUT_MAX_LINE_LENGTH) return line
    clipped = true
    return `${line.slice(0, OUTPUT_MAX_LINE_LENGTH)} …（本行共 ${line.length} 个字符，已截断）`
  })
  if (lines.length > OUTPUT_MAX_LINES) {
    clipped = true
    const omitted = lines.length - OUTPUT_HEAD_LINES - OUTPUT_TAIL_LINES
    lines = [...lines.slice(0, OUTPUT_HEAD_LINES), `…（中间省略 ${omitted} 行）…`, ...lines.slice(-OUTPUT_TAIL_LINES)]
  }
  if (clipped) stats.truncatedOutputs += 1
  return lines.join('\n')
}

function fenced(body, language = '') {
  const content = body.replace(/\n+$/, '')
  const longest = (content.match(/`+/g) || []).reduce((length, run) => Math.max(length, run.length), 0)
  const fence = '`'.repeat(Math.max(3, longest + 1))
  return `${fence}${language}\n${content}\n${fence}`
}

// 终端输出：去掉颜色控制符，并像终端一样只保留回车（进度条）后最后一次写入的内容。
function terminalText(value) {
  return joined(value)
    .replace(ANSI_RE, '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => {
      const settled = line.replace(/\r+$/, '')
      return settled.slice(settled.lastIndexOf('\r') + 1)
    })
    .join('\n')
}

function notebookLanguage(notebook) {
  const metadata = notebook.metadata || {}
  const raw = metadata.language_info?.name || metadata.kernelspec?.language || 'python'
  return String(raw).trim().toLowerCase().replace(/[^-\w+.]/g, '') || 'python'
}

// 同一张图用了几次也只传一次。没传上去时，正文里留下 marker，重试成功后按它换成图片。
function addImage(images, mime, data) {
  const known = images.find((image) => image.mime === mime && image.data === data)
  if (known) return known.token
  const index = images.length
  const token = `\uE000ym-notebook-image-${index}\uE000`
  images.push({ token, mime, data, name: `notebook-image-${index + 1}` })
  return token
}

function safeDecode(value) {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

function localName(target) {
  const clean = safeDecode(String(target).split(/[?#]/)[0])
  return clean.split(/[\\/]/).filter(Boolean).pop() || clean
}

function replaceMarkdownImages(line, replace) {
  let result = ''
  let cursor = 0
  MD_IMAGE_OPEN_RE.lastIndex = 0
  for (let match; (match = MD_IMAGE_OPEN_RE.exec(line));) {
    const start = MD_IMAGE_OPEN_RE.lastIndex
    let depth = 1
    let angle = false
    let quote = ''
    let end = start
    for (; end < line.length; end += 1) {
      const char = line[end]
      if (char === '\\') { end += 1; continue }
      if (quote) { if (char === quote) quote = ''; continue }
      if (angle) { if (char === '>') angle = false; continue }
      if (char === '<' && end === start) angle = true
      else if ((char === '"' || char === "'") && /\s/.test(line[end - 1] || '')) quote = char
      else if (char === '(') depth += 1
      else if (char === ')' && --depth === 0) break
    }
    if (depth !== 0) continue
    const raw = line.slice(match.index, end + 1)
    let target = line.slice(start, end).trim().replace(/[ \t]+(?:"[^"]*"|'[^']*')[ \t]*$/, '').trim()
    if (target.startsWith('<') && target.endsWith('>')) target = target.slice(1, -1)
    target = target.replace(/\\([\\()[\]<> ])/g, '$1')
    result += line.slice(cursor, match.index) + replace(raw, target, match.index, line)
    cursor = end + 1
    MD_IMAGE_OPEN_RE.lastIndex = cursor
  }
  return result + line.slice(cursor)
}

// 图片夹在链接文字里时不能另起一段，否则链接会断开。
function insideLink(before, after) {
  const text = before.replace(/\\./g, '')
  const depth = (text.match(/\[/g) || []).length - (text.match(/\]/g) || []).length
  return (depth > 0 && /^[^[\]]*\]\(/.test(after)) || (/<a\b[^<>]*>(?:(?!<\/a).)*$/i.test(before) && /<\/a/i.test(after))
}

// Markdown 单元格里的图片：附件和内嵌的 base64 图片上传为文章图片，通常自成一段；表格、标题和链接里的
// 留在原处。网络图片不去抓取，改成指向原图的链接；本机文件（images/a.png）浏览器读不到，留下一句说明。
// position 是图片所在的位置：block、inline（表格行、标题）或 html（HTML 表格）。
function replaceImages(line, position, { attachments, images, stats }) {
  const note = (text, linked = false) => (position === 'html' || linked ? `（${text}）` : `*（${text}）*`)
  const replace = (match, target, offset, whole) => {
    if (!target || target.startsWith('#')) return match
    const linked = insideLink(whole.slice(0, offset), whole.slice(offset + match.length))
    const put = (mime, data) => {
      const token = addImage(images, mime, data)
      return position === 'block' && !linked ? `\n\n${token}\n\n` : token
    }
    if (REMOTE_URL_RE.test(target)) {
      stats.remoteImages += 1
      const alt = (match.match(/^!\[((?:\\.|[^\]\\])*)\]/)?.[1] ?? match.match(/\balt\s*=\s*(?:"([^"]*)"|'([^']*)')/i)?.slice(1).find(Boolean) ?? '').trim()
      if (linked) return alt || '图片'
      const label = `网络图片${alt ? `「${alt}」` : ''}未导入`
      const url = target.startsWith('//') ? `https:${target}` : target
      return position === 'html'
        ? note(`${label}，<a href="${url.replace(/"/g, '%22')}">查看原图</a>`)
        : note(`${label}，[查看原图](${/[\s()]/.test(url) ? `<${url}>` : url})`)
    }
    if (/^attachment:/i.test(target)) {
      const name = target.slice('attachment:'.length)
      const bundle = attachments && typeof attachments === 'object' ? attachments[name] || attachments[safeDecode(name)] : null
      const mime = bundle && [...RASTER_TYPES, 'image/svg+xml'].find((type) => bundle[type])
      if (mime) return put(mime, joined(bundle[mime]))
      stats.localImages += 1
      return note(`附件图片「${localName(name)}」缺失，未能导入`, linked)
    }
    const embedded = target.match(DATA_IMAGE_RE)
    if (embedded) {
      const mime = embedded[1].toLowerCase()
      const data = mime === 'image/svg+xml' ? safeAtob(embedded[2]) : embedded[2]
      if (data) return put(mime, data)
    }
    stats.localImages += 1
    if (/^data:/i.test(target)) return note('内嵌图片的格式不支持，未能导入', linked)
    return note(`本地图片「${localName(target)}」未随 Notebook 导入`, linked)
  }
  return replaceMarkdownImages(line, replace)
    .replace(HTML_IMAGE_RE, (match, double, single, bare, offset, whole) => replace(match, (double ?? single ?? bare ?? '').trim(), offset, whole))
}

function safeAtob(value) {
  try {
    return new TextDecoder().decode(base64Bytes(value))
  } catch {
    return ''
  }
}

// Jupyter 里 $ a + b $ 也是公式；正文的规则要求美元符号内侧不留空格，这里按 Jupyter 的配对方式收紧空格。
// 收紧后仍不构成公式的（结尾美元符号后跟数字，如 “$5 和 $6”）保持原样。
function tidyInlineMath(line) {
  const marks = []
  for (let index = 0; index < line.length; index += 1) {
    if (line[index] === '\\') index += 1
    else if (line[index] === '$') {
      if (line[index + 1] === '$') {
        while (line[index + 1] === '$') index += 1
      } else marks.push(index)
    }
  }
  let result = line
  for (let pair = (marks.length >> 1) - 1; pair >= 0; pair -= 1) {
    const open = marks[pair * 2]
    const close = marks[pair * 2 + 1]
    const inner = result.slice(open + 1, close)
    if (!/^\s|\s$/.test(inner) || !inner.trim() || /[\d$]/.test(result[close + 1] || '')) continue
    result = `${result.slice(0, open + 1)}${inner.trim()}${result.slice(close)}`
  }
  return result
}

// 夹在一行文字中间的 $$…$$：普通段落和列表项里拆成独立的公式块；标题、引用、表格里改成行内公式。
function splitInlineDisplayMath(line, inline) {
  if (!line.includes('$$') || /^\s*\$\$[^$]*\$\$\s*$/.test(line) || /^\s*\$\$\s*$/.test(line)) return line
  const pattern = /(?<!\\)\$\$(?!\$)(.+?)(?<![\\$])\$\$(?!\$)/g
  if (!pattern.test(line)) return line
  pattern.lastIndex = 0
  if (inline || /^\s*(?:>|\||#{1,6}\s)/.test(line) || /\|\s*$/.test(line)) return line.replace(pattern, (match, body) => `$${body.trim()}$`)
  const marker = line.match(/^(\s*)(?:[-*+]|\d{1,9}[.)])\s+/)
  const indent = ' '.repeat(marker ? marker[0].length : line.match(/^\s*/)[0].length)
  const pieces = []
  let cursor = 0
  for (const match of line.matchAll(pattern)) {
    const before = line.slice(cursor, match.index)
    if (before.trim()) pieces.push(cursor === 0 ? before.trimEnd() : indent + before.trim())
    pieces.push(`${indent}$$${match[1].trim()}$$`)
    cursor = match.index + match[0].length
  }
  const rest = line.slice(cursor)
  if (rest.trim()) pieces.push(indent + rest.trim())
  if (marker && pieces[0].trim().startsWith('$$')) pieces[0] = marker[0] + pieces[0].trim()
  return pieces.join('\n\n')
}

// 逐行整理 Markdown 单元格（代码原样跳过）：图片、行内公式的空格、夹在行中的 $$…$$、只管排版的 HTML 外壳；
// Jupyter 允许直接写 \begin{align}…\end{align}，单独成段、尚未处于 $$ 中的公式环境补上 $$。
function tidyMarkdownCell(markdown, context) {
  const { text, restore } = protectCode(markdown)
  const lines = renameFootnotes(inlineReferences(joinHtmlLines(text)), context.footnotes).split('\n')
  const tables = tableLines(lines)
  const locate = createContainers()
  const output = []
  let insideDisplay = false
  let htmlTables = 0
  let dedent = 0
  for (let index = 0; index < lines.length; index += 1) {
    let line = lines[index]
    if (/^\uE002\d+\uE003$/.test(line)) { output.push(line); continue }
    // 多余的连续空行在 Markdown 里没有意义，整理成单个空行。
    if (!line.trim()) {
      dedent = 0
      if (insideDisplay || !output.length || output.at(-1).trim()) output.push(line)
      continue
    }
    if (insideDisplay) {
      if ((line.match(/(?<!\\)\$\$/g) || []).length % 2) insideDisplay = false
      output.push(line)
      continue
    }
    let place = locate(line)
    const opened = (line.match(/<table\b/gi) || []).length
    const closed = (line.match(/<\/table\b/gi) || []).length
    const html = htmlTables > 0 || opened > 0
    htmlTables = Math.max(0, htmlTables + opened - closed)
    // HTML 里缩进着写的内容，去掉外壳后会被当成缩进代码，连同后面几行一起往左移。
    const above = (output.at(-1) || '').split('\n').at(-1).replace(/^[\s>]+/, '')
    if (!html && !dedent && !place.item && place.indent - place.base >= 4 && !above) dedent = place.indent - place.base
    if (dedent && !html) {
      line = place.quote + place.content.slice(Math.min(dedent, place.indent))
      place = locate(line)
    }
    const inline = tables.has(index) || /^(?:\||#{1,6}\s)/.test(place.relative)
    const position = html ? 'html' : inline ? 'inline' : 'block'
    const shelled = html ? line : removeHtmlShells(line)
    const prose = tidyInlineMath(splitInlineDisplayMath(
      replaceImages(shelled, position, context).replace(/\n/g, `\n${place.quote}${' '.repeat(place.base)}`),
      inline,
    ))
    if ((prose.match(/(?<!\\)\$\$/g) || []).length % 2) insideDisplay = true
    output.push(prose)
  }
  const tidied = normalizeNotebookMath(output.join('\n'))
    .replace(/(\uE000\n\n)[ \t]*<br\s*\/?>/gi, '$1')
    .replace(/\n(?:[ \t]*\n){2,}/g, '\n\n')
  return restore(closeHtmlTags(tidied))
}

function plainTitle(value) {
  return value
    .replace(/\s*\{#[^}]*\}\s*$/, '')
    .replace(/<[^>]+>/g, '')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 240)
}

// 第一个单元格以一级标题开头时，把它提为文章标题，避免正文里重复出现。
function liftTitle(markdown) {
  const match = markdown.match(/^\s*#[ \t]+(.+?)[ \t]*#*[ \t]*(?:\n|$)/)
  const title = match ? plainTitle(match[1]) : ''
  return title ? { title, markdown: markdown.slice(match[0].length) } : { title: '', markdown }
}

function cellText(value) {
  return value.textContent.replace(/\s+/g, ' ').trim()
    .replace(/[\\|*_`]/g, '\\$&')
    .replace(/</g, '&lt;')
}

// pandas DataFrame 等 HTML 表格转成 Markdown 表格；含合并单元格的复杂表格退回纯文本。
function htmlTableToMarkdown(html) {
  if (typeof DOMParser === 'undefined' || !/<table[\s>]/i.test(html)) return ''
  const document = new DOMParser().parseFromString(html, 'text/html')
  const tables = document.querySelectorAll('table')
  if (tables.length !== 1) return ''
  const table = tables[0]
  if (table.querySelector("[colspan]:not([colspan='1']), [rowspan]:not([rowspan='1'])")) return ''
  const cells = (row) => Array.from(row.cells, cellText)
  const headRows = table.tHead ? Array.from(table.tHead.rows, cells) : []
  let bodyRows = Array.from(table.tBodies).flatMap((body) => Array.from(body.rows, cells))
  if (!headRows.length) {
    if (!bodyRows.length) return ''
    headRows.push(bodyRows[0])
    bodyRows = bodyRows.slice(1)
  }
  const width = Math.max(...headRows.map((row) => row.length), ...bodyRows.map((row) => row.length))
  if (!width) return ''
  const header = Array.from({ length: width }, (_, column) => headRows.map((row) => row[column] || '').filter(Boolean).join(' '))
  const line = (row) => `| ${Array.from({ length: width }, (_, column) => row[column] || '').join(' | ')} |`
  const notes = Array.from(document.querySelectorAll('p'), (paragraph) => cellText(paragraph)).filter(Boolean)
  return [[line(header), line(Array(width).fill('---')), ...bodyRows.map(line)].join('\n'), ...notes].join('\n\n')
}

function richOutput(data, context) {
  const { images, stats } = context
  const html = data['text/html'] ? joined(data['text/html']) : ''
  const latex = data['text/latex'] ? joined(data['text/latex']) : ''
  const math = notebookLatexBlock(latex) || notebookMathFromHtml(html)
  if (math) return math
  const raster = RASTER_TYPES.find((type) => data[type])
  if (raster) return addImage(images, raster, joined(data[raster]))
  if (data['image/svg+xml']) return addImage(images, 'image/svg+xml', joined(data['image/svg+xml']))
  if (data['text/markdown']) return withoutEdgeNewlines(tidyMarkdownCell(joined(data['text/markdown']).replace(/\r\n?/g, '\n'), context))
  const table = html ? htmlTableToMarkdown(html) : ''
  if (table) return table
  const plain = data['text/plain'] ? terminalText(data['text/plain']) : ''
  // 只有 HTML/JS 才能显示的结果（如 <IPython.core.display.HTML object>）在文章里没有意义。
  if (!plain.trim() || (OBJECT_REPR_RE.test(plain.trim()) && Object.keys(data).length > 1)) return latex.trim() ? fenced(latex, 'latex') : ''
  // 小组件（进度条、滑块）的文字描述，如 HBox(children=(…))，不是运行结果。
  if (WIDGET_TYPES.some((type) => data[type])) return ''
  return fenced(clipOutput(plain, stats), OUTPUT_LANGUAGE)
}

function outputBlocks(outputs, context) {
  const { stats } = context
  const blocks = []
  let stream = null
  const flush = () => {
    const content = stream ? terminalText(stream.text) : ''
    if (content.trim()) blocks.push(fenced(clipOutput(content, stats), OUTPUT_LANGUAGE))
    stream = null
  }
  for (const output of Array.isArray(outputs) ? outputs : []) {
    const type = output?.output_type
    if (type === 'stream') {
      const name = output.name || 'stdout'
      if (stream && stream.name !== name) flush()
      stream ||= { name, text: '' }
      stream.text += joined(output.text)
      continue
    }
    flush()
    let block = ''
    if (type === 'error') {
      const traceback = Array.isArray(output.traceback) ? output.traceback.join('\n') : ''
      const content = terminalText(traceback || `${output.ename || 'Error'}: ${output.evalue || ''}`)
      block = content.trim() ? fenced(clipOutput(content, stats), OUTPUT_LANGUAGE) : ''
    } else if (type === 'execute_result' || type === 'display_data') {
      block = richOutput(output.data || {}, context)
    }
    if (block) blocks.push(block)
    else stats.skippedOutputs += 1
  }
  flush()
  return blocks
}

/**
 * @param {string} source .ipynb 文件文本
 * @param {{ fileName?: string, liftTitle?: boolean, existingBody?: string }} options liftTitle 为真时提取标题
 *   （找不到一级标题就用文件名）；existingBody 是已有的正文，导入的脚注不和它重名。
 */
export function convertNotebook(source, { fileName = '', liftTitle: shouldLiftTitle = false, existingBody = '' } = {}) {
  let notebook
  try {
    notebook = JSON.parse(source)
  } catch {
    throw new Error('文件内容不是有效的 Notebook。')
  }
  if (!notebook || typeof notebook !== 'object' || !Array.isArray(notebook.cells)) {
    if (Array.isArray(notebook?.worksheets)) throw new Error('这是旧版 Notebook 格式，请先在 Jupyter 中重新保存一次再导入。')
    throw new Error('文件中没有找到 Notebook 单元格。')
  }
  if (notebook.nbformat !== 4) throw new Error('仅支持 nbformat 4，请先在 Jupyter 中重新保存一次再导入。')

  const language = notebookLanguage(notebook)
  const images = []
  const blocks = []
  const stats = { cells: 0, skippedOutputs: 0, truncatedOutputs: 0, localImages: 0, remoteImages: 0, hiddenParts: 0 }
  const context = { images, stats, attachments: null, footnotes: footnoteLabels(existingBody) }
  let title = ''
  let sawContent = false

  for (const cell of notebook.cells) {
    if (!cell || typeof cell !== 'object') continue
    const tags = new Set(Array.isArray(cell.metadata?.tags) ? cell.metadata.tags : [])
    if (tags.has('remove-cell')) continue
    const text = joined(cell.source).replace(/\r\n?/g, '\n')
    const parts = []

    if (cell.cell_type === 'markdown') {
      let markdown = text
      if (!sawContent && shouldLiftTitle && markdown.trim()) {
        ({ title, markdown } = liftTitle(markdown))
      }
      markdown = withoutEdgeNewlines(tidyMarkdownCell(markdown, { ...context, attachments: cell.attachments }))
      if (markdown) parts.push(markdown)
    } else if (cell.cell_type === 'code') {
      // JupyterLab 里折叠起来的代码或输出（“隐藏所选代码 / 输出”）按看到的样子处理，不导入。
      const folded = cell.metadata?.jupyter || {}
      const hasOutputs = Array.isArray(cell.outputs) && cell.outputs.length > 0
      if (folded.source_hidden && text.trim()) stats.hiddenParts += 1
      else if (!tags.has('remove-input') && text.trim()) parts.push(fenced(text, language))
      if (folded.outputs_hidden && hasOutputs) stats.hiddenParts += 1
      else if (!tags.has('remove-output')) parts.push(...outputBlocks(cell.outputs, context))
    } else if (cell.cell_type === 'raw' && text.trim()) {
      parts.push(fenced(text))
    }

    if (parts.length || text.trim()) sawContent = true
    if (!parts.length) continue
    stats.cells += 1
    blocks.push(...parts)
  }

  if (shouldLiftTitle && !title) title = plainTitle(fileName.replace(/\.ipynb$/i, ''))
  const markdown = joinBlocks(blocks)
  if (new TextEncoder().encode(markdown).byteLength > MAX_NOTEBOOK_BODY_BYTES) throw new Error('转换后的正文超过 16 MB，请拆分 Notebook 后再导入。')
  return { title, markdown, images, stats }
}

function base64Bytes(value) {
  const binary = atob(value.replace(/\s+/g, ''))
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
  return bytes
}

async function rasterizeSvg(svg, name) {
  // Inline SVG in Jupyter can omit xmlns; an SVG loaded as an image cannot.
  const svgDocument = new DOMParser().parseFromString(svg, 'image/svg+xml')
  const root = svgDocument.documentElement
  if (root.localName !== 'svg' || svgDocument.querySelector('parsererror')) throw new Error('SVG 图片内容无效。')
  if (!root.getAttribute('xmlns')) root.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  const source = new XMLSerializer().serializeToString(root)
  const url = URL.createObjectURL(new Blob([source], { type: 'image/svg+xml' }))
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const width = image.naturalWidth || 800
    const height = image.naturalHeight || 600
    const scale = Math.min(2, 4096 / Math.max(width, height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(width * scale))
    canvas.height = Math.max(1, Math.round(height * scale))
    const context = canvas.getContext('2d')
    context.fillStyle = '#fff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise((resolve, reject) => {
      canvas.toBlob((value) => (value ? resolve(value) : reject(new Error('SVG 图片转换失败。'))), 'image/png')
    })
    return new File([blob], `${name}.png`, { type: 'image/png' })
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** 把 convertNotebook 返回的一张图片变成可上传的文件；SVG 先转成 PNG。 */
export async function notebookImageFile(image) {
  if (image.mime === 'image/svg+xml') return rasterizeSvg(image.data, image.name)
  return new File([base64Bytes(image.data)], `${image.name}.${IMAGE_EXTENSIONS[image.mime]}`, { type: image.mime })
}

// 说明里带上文件名和序号，每张都不一样，重试时才找得到地方。
function failedImageNote(image, fileName) {
  const name = fileName.replace(/\.ipynb$/i, '').replace(/[\\*_`~$|<>[\]]+/g, ' ').trim()
  return `*（${name ? `「${name}」` : 'Notebook '}第 ${image.name.match(/\d+$/)[0]} 张图片未能导入）*`
}

/** 用上传结果替换图片占位符；没传上去的图片在正文中留下说明。 */
export function fillNotebookImages(markdown, images, media, fileName = '') {
  let result = markdown
  for (const image of images) {
    const item = media.get(image)
    result = result.replaceAll(image.token, item ? `[[ym-media:${item.id}]]` : failedImageNote(image, fileName))
  }
  return result.replace(/^\n+|\n+$/g, '')
}

/** 正文里还留着说明、等着补传的图片。 */
export function missingNotebookImages(body, images, fileName) {
  return images.filter((image) => body.includes(failedImageNote(image, fileName)))
}

/** 重试传上去的图片换掉正文里的说明，其余不动。 */
export function refillNotebookImages(body, media, fileName) {
  let result = body
  for (const [image, item] of media) result = result.replaceAll(failedImageNote(image, fileName), `[[ym-media:${item.id}]]`)
  return result
}

/**
 * 逐张上传。次数用完、断网或登录失效时，后面的图也传不上去，立即停下。
 * @returns {Promise<{ media: Map, failures: Array<{ image, reason: string, retryable: boolean }> }>}
 */
export async function uploadNotebookImages(images, { upload, signal, onProgress, toFile = notebookImageFile }) {
  const media = new Map()
  const failures = []
  let stopped = ''
  for (const [index, image] of images.entries()) {
    if (signal?.aborted) break
    if (stopped) {
      failures.push({ image, reason: stopped, retryable: true })
      continue
    }
    onProgress?.(index + 1)
    let file
    try {
      file = await toFile(image)
    } catch {
      failures.push({ image, reason: '图片内容无法识别。', retryable: false })
      continue
    }
    try {
      const { data } = await upload(file, signal)
      if (!data?.id) throw new Error('服务器返回了无法识别的图片。')
      media.set(image, data)
    } catch (error) {
      if (signal?.aborted) break
      const status = error.status ?? 500
      const blocked = [0, 401, 403, 429].includes(status)
      failures.push({ image, reason: error.message, retryable: blocked || status >= 500 })
      if (blocked) stopped = error.message
    }
  }
  return { media, failures }
}
