import { inkLines } from './markdownInk.js'
import { setLayout } from './mermaidLayout.js'

// Python Markdown expands tabs before it extracts fenced code. Only normalize
// the comparison copy so application and reset keep the original whitespace.
function expandTabs(line) {
  if (!line.includes('\t')) return line
  let column = 0
  let result = ''
  for (const char of line) {
    const text = char === '\t' ? ' '.repeat(4 - column % 4) : char
    column += char === '\t' ? text.length : 1
    result += text
  }
  return result
}

// Pair fences by position, including non-flowcharts and duplicate diagrams.
// Skip ambiguous matches instead of replacing the first occurrence of the text.
export function diagramBlocks(body) {
  const blocks = []
  const lines = body.split('\n')
  let start = null
  for (const [index, line] of inkLines(body.replaceAll('\r\n', '\n')).entries()) {
    if (line.kind !== 'fence') continue
    if (line.edge === 'start') {
      const lang = line.parts.find(part => part.kind === 'lang')?.text.trim()
      start = /^\.?mermaid$/i.test(lang) ? index + 1 : null
    } else if (start !== null) {
      const indent = expandTabs(lines[start - 1].match(/^[ \t]*/)[0])
      const source = lines.slice(start, index).map(expandTabs)
        .map(text => text.startsWith(indent) ? text.slice(indent.length) : text).join('\n') + '\n'
      blocks.push({ start, end: index, source: source.replaceAll('\r\n', '\n') })
      start = null
    }
  }
  return blocks
}

export function applyLayout(body, block, settings) {
  const lines = body.split('\n')
  const raw = lines.slice(block.start, block.end).join('\n') + '\n'
  return lines.slice(0, block.start).join('\n') + '\n' + setLayout(raw, settings) + lines.slice(block.end).join('\n')
}
