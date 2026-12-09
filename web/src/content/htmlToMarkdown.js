// 把粘贴进来的网页、文档片段转成映墨正文用的 Markdown。
// 只认常见的几种格式：标题、段落、加粗、斜体、删除线、链接、行内代码、代码块、列表、引用、表格、分隔线和 KaTeX 公式。
// 图片、脚本、样式和其余标签只留下文字。片段里没有任何格式时返回空串，交给浏览器按纯文字粘贴。

const SKIPPED = new Set(['script', 'style', 'noscript', 'template', 'head', 'meta', 'link', 'title', 'img', 'picture', 'video', 'audio', 'svg', 'canvas', 'iframe', 'object', 'button', 'input', 'select', 'textarea'])
const BLOCKS = new Set(['p', 'div', 'section', 'article', 'header', 'footer', 'main', 'aside', 'nav', 'figure', 'figcaption', 'address', 'details', 'summary', 'dl', 'dt', 'dd', 'center', 'li'])
const FORMATTED = 'h1, h2, h3, h4, h5, h6, ul, ol, blockquote, pre, table, hr, em, i, code, del, s, strike, .katex, a[href^="http"]'
const ANCHOR_GLYPHS = /^[#¶§🔗\s]*$/u
// 段落边界与代码块占位：只在转换过程中出现，最后换成空行和代码原文。
const BREAK = '\u0000'
const CODE = '\u0001'

function heavy(style) {
  const weight = style.fontWeight
  return weight === 'bold' || weight === 'bolder' || Number(weight) >= 600
}

function light(style) {
  const weight = style.fontWeight
  return weight === 'normal' || weight === 'lighter' || (weight !== '' && Number(weight) < 600)
}

function fenceFor(code, least) {
  const longest = (code.match(/`+/g) || []).reduce((size, run) => Math.max(size, run.length), 0)
  return '`'.repeat(Math.max(least, longest + 1))
}

function texOf(element) {
  return element.querySelector('annotation[encoding="application/x-tex"]')?.textContent.trim() ?? ''
}

function safeHref(href) {
  return href.replace(/\s/g, '%20').replace(/\(/g, '%28').replace(/\)/g, '%29')
}

class Converter {
  constructor() {
    this.code = []
  }

  block(text) {
    const trimmed = text.trim()
    return trimmed ? `${BREAK}${trimmed}${BREAK}` : ''
  }

  // 行内记号要贴着文字：前后的空格挪到记号外面；跨段落的不加。
  wrap(text, marker) {
    const [, lead, core, tail] = text.match(/^(\s*)([\s\S]*?)(\s*)$/)
    if (!core || core.includes(BREAK)) return text
    return `${lead}${marker}${core}${marker}${tail}`
  }

  tidy(text) {
    return text
      .split(BREAK).join('\n\n')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n (?! )/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
  }

  children(element) {
    return [...element.childNodes].map((child) => this.convert(child)).join('')
  }

  list(element) {
    const ordered = element.tagName.toLowerCase() === 'ol'
    let number = Number(element.getAttribute('start')) || 1
    const items = [...element.children]
      .filter((child) => child.tagName.toLowerCase() === 'li')
      .map((item) => {
        const marker = ordered ? `${number++}. ` : '- '
        const lines = this.tidy(this.children(item)).replace(/\n{2,}/g, '\n').split('\n')
        return marker + lines.map((line, index) => (index && line ? ' '.repeat(marker.length) + line : line)).join('\n')
      })
    return this.block(items.join('\n'))
  }

  table(element) {
    const rows = [...element.querySelectorAll('tr')]
      .filter((row) => row.closest('table') === element)
      .map((row) => [...row.children]
        .filter((cell) => /^(td|th)$/i.test(cell.tagName))
        .map((cell) => this.tidy(this.children(cell)).replace(/\n+/g, ' ').replace(/\|/g, '\\|')))
      .filter((cells) => cells.length)
    if (!rows.length) return ''
    const width = Math.max(...rows.map((cells) => cells.length))
    const line = (cells) => `| ${Array.from({ length: width }, (_, index) => cells[index] ?? '').join(' | ')} |`
    return this.block([line(rows[0]), line(Array(width).fill('---')), ...rows.slice(1).map(line)].join('\n'))
  }

  codeBlock(element) {
    const code = element.textContent.replace(/\n$/, '')
    const language = (element.querySelector('code')?.className || element.className).match(/language-([\w+-]+)/)?.[1] ?? ''
    const fence = fenceFor(code, 3)
    this.code.push(`${fence}${language}\n${code}\n${fence}`)
    return this.block(`${CODE}${this.code.length - 1}${CODE}`)
  }

  inlineCode(text) {
    const code = text.replace(/\s+/g, ' ')
    if (!code.trim()) return code
    const fence = fenceFor(code, 1)
    const pad = code.startsWith('`') || code.endsWith('`') ? ' ' : ''
    return `${fence}${pad}${code}${pad}${fence}`
  }

  link(element) {
    const text = this.children(element)
    const href = element.getAttribute('href') ?? ''
    if (!/^https?:/i.test(href) || !text.trim() || text.includes(BREAK)) {
      return href.startsWith('#') && ANCHOR_GLYPHS.test(text) ? '' : text
    }
    const [, lead, core, tail] = text.match(/^(\s*)([\s\S]*?)(\s*)$/)
    return `${lead}[${core}](${safeHref(href)})${tail}`
  }

  convert(node) {
    if (node.nodeType === 3) return node.data.replace(/\s+/g, ' ')
    if (node.nodeType !== 1) return ''
    const tag = node.tagName.toLowerCase()
    if (SKIPPED.has(tag) || node.getAttribute('aria-hidden') === 'true') return ''

    if (node.classList.contains('katex-display')) {
      const tex = texOf(node)
      return tex ? this.block(`$$\n${tex}\n$$`) : ''
    }
    if (node.classList.contains('katex')) {
      const tex = texOf(node)
      return tex ? `$${tex}$` : ''
    }

    if (/^h[1-6]$/.test(tag)) {
      // 正文里的标题从二级起（一级是文章标题），最深到四级。
      const level = Math.min(4, Math.max(2, Number(tag[1]) + (tag === 'h1' ? 1 : 0)))
      return this.block(`${'#'.repeat(level)} ${this.tidy(this.children(node)).replace(/\n+/g, ' ')}`)
    }

    const style = node.style
    switch (tag) {
      // 站点的 Markdown 不把单个换行当成换行，所以网页里的换行按分段处理。
      case 'br': return BREAK
      case 'hr': return this.block('---')
      case 'pre': return this.codeBlock(node)
      case 'code': case 'kbd': case 'samp': return this.inlineCode(node.textContent)
      case 'ul': case 'ol': return this.list(node)
      case 'table': return this.table(node)
      case 'a': return this.link(node)
      case 'blockquote': {
        const quoted = this.tidy(this.children(node))
        return this.block(quoted.split('\n').map((line) => (line ? `> ${line}` : '>')).join('\n'))
      }
      case 'strong': case 'b':
        return light(style) ? this.children(node) : this.wrap(this.children(node), '**')
      case 'em': case 'i': case 'cite': case 'dfn':
        return style.fontStyle === 'normal' ? this.children(node) : this.wrap(this.children(node), '*')
      case 'del': case 's': case 'strike':
        return this.wrap(this.children(node), '~~')
      default:
        break
    }

    let text = this.children(node)
    if (tag === 'span' || tag === 'font') {
      if (heavy(style)) text = this.wrap(text, '**')
      if (style.fontStyle === 'italic') text = this.wrap(text, '*')
    }
    return BLOCKS.has(tag) ? this.block(text) : text
  }

  run(body) {
    return this.tidy(this.convert(body))
      .replace(new RegExp(`${CODE}(\\d+)${CODE}`, 'g'), (_, index) => this.code[Number(index)])
  }
}

function hasFormatting(body) {
  if (body.querySelector(FORMATTED)) return true
  if ([...body.querySelectorAll('strong, b')].some((element) => !light(element.style))) return true
  return [...body.querySelectorAll('span[style], font[style]')]
    .some((element) => heavy(element.style) || element.style.fontStyle === 'italic')
}

/** 网页片段 → Markdown。没有可保留的格式时返回空串。 */
export function htmlToMarkdown(html) {
  if (!html || typeof DOMParser === 'undefined') return ''
  const { body } = new DOMParser().parseFromString(html, 'text/html')
  if (!body || !hasFormatting(body)) return ''
  return new Converter().run(body)
}
