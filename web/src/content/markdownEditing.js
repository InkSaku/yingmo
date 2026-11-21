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

export function insertImagePlaceholders(source, position, images) {
  const block = images.map(({ id }) => `[[ym-media:${id}]]`).join('\n\n')
  return insertBlock(source, position, position, block, block.length, block.length)
}

const prefixes = {
  heading: ['## ', /^(## )/, '标题'],
  quote: ['> ', /^(> )/, '引用内容'],
  list: ['- ', /^(- )/, '列表项'],
  ordered: ['1. ', /^\d+\.\s+/, '列表项'],
}

export function markdownShortcut(event) {
  if (event.isComposing || event.repeat || event.altKey || !(event.ctrlKey || event.metaKey)) return null
  if (event.shiftKey) return { Digit7: 'ordered', Digit8: 'list' }[event.code]
  return { b: 'bold', i: 'italic', k: 'link' }[event.key.toLowerCase()]
}

export function applyMarkdownFormat(source, start, end, action) {
  const selected = source.slice(start, end)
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
    const longestRun = (text.match(/`+/g) || []).reduce((size, run) => Math.max(size, run.length), 2)
    const fence = '`'.repeat(longestRun + 1)
    const offset = fence.length + 1
    return insertBlock(source, start, end, `${fence}\n${text}\n${fence}`, offset, offset + text.length)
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
