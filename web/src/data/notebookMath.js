// Normalize explicit Notebook math at import time. Code is protected by the
// caller; plain text, currency and image pixels are never inferred as formulas.
const ENVIRONMENTS = 'equation|align|alignat|gather|multline|eqnarray|flalign|displaymath|math'
const OPEN_MATH_RE = new RegExp(`\\\\begin\\{((?:${ENVIRONMENTS})\\*?)\\}|\\\\\\(|\\\\\\[|\\$\\$|\\$`, 'g')
const DISPLAY_ENV_RE = new RegExp(`^\\s*\\\\begin\\{(?:${ENVIRONMENTS.replace('|math', '')})\\*?\\}`)

function escaped(source, at) {
  let count = 0
  while (at > 0 && source[--at] === '\\') count += 1
  return count % 2 === 1
}

function closingDelimiter(source, delimiter, from) {
  let at = source.indexOf(delimiter, from)
  while (at >= 0) {
    if (!escaped(source, at) && (delimiter !== '$' || (source[at - 1] !== '$' && source[at + 1] !== '$'))) return at
    at = source.indexOf(delimiter, at + delimiter.length)
  }
  return -1
}

function contextAt(source, at) {
  const prefix = source.slice(source.lastIndexOf('\n', at - 1) + 1, at)
  const quote = prefix.match(/^(?:[ \t]*>[ \t]?)+/)?.[0] || ''
  const content = prefix.slice(quote.length)
  const list = content.match(/^[ \t]*(?:[-*+]|\d{1,9}[.)])[ \t]+/)
  const indent = list ? ' '.repeat(list[0].length) : content.match(/^[ \t]*/)[0]
  return {
    quote,
    continuation: quote + indent,
    ownLine: Boolean(list || content.trim()),
    inlineOnly: /^(?:#{1,6}[ \t]|\|)/.test(content.trimStart()),
  }
}

function expressionBody(value, context) {
  return value.split('\n').map((line, index) => {
    if (!index) return line
    if (context.continuation && line.startsWith(context.continuation)) return line.slice(context.continuation.length)
    if (context.quote && line.startsWith(context.quote.trimEnd())) return line.slice(context.quote.trimEnd().length).trimStart()
    return line
  }).join('\n').trim()
}

function displayBlock(expression, context) {
  const prefix = context.ownLine ? `\n${context.quote.trimEnd()}\n${context.continuation}` : ''
  const body = expression.split('\n').map((line) => context.continuation + line).join('\n')
  return `${prefix}$$\n${body}\n${context.continuation}$$`
}

function compatibleExpression(source) {
  const match = source.match(/^\\begin\{(math|displaymath)\}([\s\S]*)\\end\{\1\}$/)
  if (match) return match[2].trim()
  const equation = source.match(/^\\begin\{(eqnarray\*?)\}([\s\S]*)\\end\{\1\}$/)
  if (!equation || /\\(?:tag|label)\b/.test(equation[2])) return source
  // MathJax accepts eqnarray with repeated r/c/l column groups; KaTeX uses
  // array for the same cell structure. Count only the outer alignment cells.
  const body = equation[2]
  let braces = 0
  let environments = 0
  let columns = 1
  let width = 1
  let output = '\\displaystyle '
  for (let index = 0; index < body.length; index += 1) {
    const tail = body.slice(index)
    const environment = tail.match(/^\\(begin|end)\{[^}]+\}/)
    if (environment) {
      environments += environment[1] === 'begin' ? 1 : -1
      output += environment[0]
      index += environment[0].length - 1
    } else if (body[index] === '%') {
      const end = body.indexOf('\n', index)
      output += body.slice(index, end < 0 ? body.length : end)
      index = end < 0 ? body.length : end - 1
    } else if (body[index] === '\\') {
      if (body[index + 1] === '\\' && braces === 0 && environments === 0) {
        const row = tail.match(/^\\\\(?:\[[^\]]*\])?/)[0]
        width = Math.max(width, columns)
        columns = 1
        output += `${row}\\displaystyle `
        index += row.length - 1
      } else {
        output += body.slice(index, index + 2)
        index += 1
      }
    } else {
      if (body[index] === '{') braces += 1
      if (body[index] === '}') braces -= 1
      if (body[index] === '&' && braces === 0 && environments === 0) {
        columns += 1
        output += '&\\displaystyle '
      } else output += body[index]
    }
  }
  width = Math.max(width, columns)
  if (width > 32 || braces !== 0 || environments !== 0) return source
  const alignment = 'rcl'.repeat(Math.ceil(width / 3)).slice(0, width)
  return `\\begin{array}{${alignment}}\n${output.trim()}\n\\end{array}`
}

export function normalizeNotebookMath(source) {
  source = source.replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>|<math\b[^>]*>[\s\S]*?<\/math\s*>/gi,
    (fragment) => notebookMathFromHtml(fragment) || fragment)
  // Delimiters inside a URL or an HTML attribute are literal, as in the editor.
  const literals = [...source.matchAll(/https?:\/\/[^\s<>]+|www\.[^\s<>]+|<(?:script|style|pre|code)\b[^>]*>[\s\S]*?<\/(?:script|style|pre|code)\s*>|<[^>\n]+>/gi)]
    .map((match) => [match.index, match.index + match[0].length, match[0].startsWith('<')])
  const plain = (from, to) => source.slice(from, to).replace(/\$/g, (dollar, offset) => {
    const at = from + offset
    return escaped(source, at) || literals.some(([left, right, html]) => html && at >= left && at < right) ? dollar : '\\$'
  })
  OPEN_MATH_RE.lastIndex = 0
  let result = ''
  let cursor = 0
  for (let match; (match = OPEN_MATH_RE.exec(source));) {
    const start = match.index
    if (escaped(source, start) || literals.some(([from, to]) => start >= from && start < to)) continue
    const open = match[0]
    if (open[0] === '$' && (source[start - 1] === '$' || source[start + open.length] === '$')) continue
    const delimiter = match[1] ? `\\end{${match[1]}}` : open === '\\(' ? '\\)' : open === '\\[' ? '\\]' : open
    const close = closingDelimiter(source, delimiter, start + open.length)
    if (close < 0) continue
    let end = close + delimiter.length
    const context = contextAt(source, start)
    const rawExpression = expressionBody(source.slice(match[1] ? start : start + open.length, match[1] ? end : close), context)
    const expression = compatibleExpression(rawExpression)
    if (!expression) continue
    if (open === '$' && (/\d/.test(source[end] || '') || /\n\s*\n/.test(expression))) {
      OPEN_MATH_RE.lastIndex = end
      continue
    }
    let display = Boolean(match[1] && match[1] !== 'math') || open === '$$' || open === '\\[' || expression.includes('\n') || DISPLAY_ENV_RE.test(rawExpression)
    if (context.inlineOnly && !expression.includes('\n')) display = false
    let replacement
    if (display) {
      replacement = displayBlock(expression, context)
      const lineEnd = source.indexOf('\n', end)
      if (source.slice(end, lineEnd < 0 ? source.length : lineEnd).trim()) {
        replacement += `\n${context.quote.trimEnd()}\n${context.continuation}`
        while (/[ \t]/.test(source[end] || '')) end += 1
      }
    } else {
      // A dollar followed by a digit is literal in article Markdown. Keep the
      // parenthesized delimiter for this adjacency instead of inserting spaces.
      replacement = /\d/.test(source[end] || '') || /(?<!\\)\$/.test(expression) ? `\\(${expression}\\)` : `$${expression}$`
    }
    result += plain(cursor, start) + replacement
    cursor = end
    OPEN_MATH_RE.lastIndex = end
  }
  return result + plain(cursor, source.length)
}

export function notebookLatexBlock(value) {
  let source = String(value || '').trim()
  if (/\\(?:documentclass|includegraphics)\b|\\begin\{(?:document|tabular\*?|longtable|table\*?|figure\*?|tikzpicture|verbatim|lstlisting)\}/.test(source)) return ''
  for (const [open, close] of [['$$', '$$'], ['\\[', '\\]'], ['\\(', '\\)'], ['$', '$']]) {
    if (source.startsWith(open) && source.endsWith(close) && source.length > open.length + close.length) {
      source = source.slice(open.length, -close.length).trim()
      break
    }
  }
  source = compatibleExpression(source)
  return source ? `$$\n${source}\n$$` : ''
}

export function notebookMathFromHtml(html) {
  if (typeof DOMParser === 'undefined' || !/math\/tex|application\/x-tex|application\/x-latex/i.test(html)) return ''
  const document = new DOMParser().parseFromString(html, 'text/html')
  const formulas = []
  for (const script of document.querySelectorAll('script[type]')) {
    if (!/^math\/tex(?:\s*;|$)/i.test(script.getAttribute('type'))) continue
    const formula = notebookLatexBlock(script.textContent)
    if (formula) formulas.push(formula)
    script.remove()
  }
  for (const math of document.querySelectorAll('math')) {
    const annotation = [...math.querySelectorAll('annotation[encoding]')]
      .find((element) => /^application\/x-(?:tex|latex)$/i.test(element.getAttribute('encoding')))
    if (!annotation) continue
    const formula = notebookLatexBlock(annotation.textContent)
    if (formula) formulas.push(formula)
    math.remove()
  }
  // A math-only alternative can replace an output image. Mixed HTML must keep
  // its original fallback rather than silently losing surrounding text.
  return formulas.length && !document.body.textContent.trim() && !document.body.querySelector('img,table,svg,math') ? formulas.join('\n\n') : ''
}
