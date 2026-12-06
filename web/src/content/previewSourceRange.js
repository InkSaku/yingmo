import { inkLines } from './markdownInk.js'

const SOURCE_ROOT = '[data-studio-preview-source]'
const BLOCK = 'h1, h2, h3, h4, h5, h6, p, li, th, td, pre, .content-math-block, div'
const SKIP = '[aria-hidden="true"], .ps-sr-only, figcaption, summary, .studio-diagram-tools, .content-code-toolbar, .content-diagram-status, .footnote-ref, .footnote-backref'
const MATH = '.content-math-inline, .content-math-block'
const VISIBLE = /[^\s`*_~#|\\[\]{}$<>]+/g
const MARKUP = new RegExp([
  /<!--.*?-->|<\/?[a-z][\w-]*(?:\s+(?:[^<>"']|"[^"]*"|'[^']*')*)?\s*\/?>/.source,
  /\[\[ym-media:\d+\]\]|\[\^[^\]\n]+\]:?|\{#ym-h-[\w-]+\}/.source,
  /\]\[(?!\^)[^\]\n]*\]|\]\((?:\\.|[^()\\]|\([^()]*\))*\)/.source,
  /&(?:#x[\da-f]+|#\d+|[a-z][a-z0-9]+);/.source,
].join('|'), 'gi')
const HIDDEN_PARTS = new Set(['mark', 'bullet', 'lang', 'media'])

function elementOf(node) {
  return node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement
}

function appendText(projected, text, offset, entityEnd) {
  for (const { 0: chunk, index } of text.matchAll(VISIBLE)) {
    projected.parts.push(chunk)
    for (let indexInChunk = 0; indexInChunk < chunk.length; indexInChunk += 1) {
      const start = offset + index + indexInChunk
      projected.starts.push(entityEnd ? offset : start)
      if (projected.ends) projected.ends.push(entityEnd || start + 1)
    }
  }
}

function projectText(text) {
  const projection = { parts: [], starts: [] }
  appendText(projection, text, 0)
  return { text: projection.parts.join(''), starts: projection.starts }
}

function projectMarkdown(source) {
  const projection = { parts: [], starts: [], ends: [] }
  const decoder = document.createElement('textarea')
  let offset = 0
  for (const line of inkLines(source)) {
    let taskMarker = line.kind === 'list'
    for (const { text, kind } of line.parts) {
      if (!HIDDEN_PARTS.has(kind)) {
        if (kind === 'code' || line.kind === 'code' || line.kind === 'output') {
          appendText(projection, text, offset)
        } else {
          // These are hidden syntax or entities, while the surrounding text keeps its original offsets.
          const task = taskMarker ? /^\s*\[[ xX]\](?=\s|$)/.exec(text) : null
          let cursor = task?.[0].length || 0
          for (const { 0: markup, index } of text.matchAll(MARKUP)) {
            if (index < cursor) continue
            appendText(projection, text.slice(cursor, index), offset + cursor)
            cursor = index + markup.length
            if (markup.startsWith('&')) {
              decoder.innerHTML = markup
              appendText(projection, decoder.value, offset + index, offset + cursor)
            }
          }
          appendText(projection, text.slice(cursor), offset + cursor)
        }
        if (text.trim()) taskMarker = false
      }
      offset += text.length
    }
    offset += 1
  }
  return { text: projection.parts.join(''), starts: projection.starts, ends: projection.ends }
}

function previewBlocks(root, footnote) {
  const blocks = []
  const formulas = new Set()
  for (const container of root.querySelectorAll(SOURCE_ROOT)) {
    const walker = document.createTreeWalker(footnote || container, NodeFilter.SHOW_TEXT)
    let node
    while ((node = walker.nextNode())) {
      const element = node.parentElement
      if (!footnote && element.closest('.footnote')) continue
      const formula = element.closest(MATH)
      if (formula && formulas.has(formula)) continue
      if (!formula && (element.closest(SKIP) || !node.data.trim() && element.matches(SOURCE_ROOT))) continue

      const block = (formula || element).closest(BLOCK) || container
      const text = formula
        ? formula.querySelector('annotation[encoding="application/x-tex"], code')?.textContent
        : node.data
      if (!text) continue
      if (formula) formulas.add(formula)
      if (blocks.at(-1)?.block !== block) blocks.push({ block, text: '', pieces: [] })
      const group = blocks.at(-1)
      group.pieces.push({ node: formula || node, start: group.text.length, length: text.length })
      group.text += text
    }
    if (footnote) break
  }
  return blocks
}

function selectedOffsets(range, group) {
  let start
  let end
  for (const piece of group.pieces) {
    const { node, length } = piece
    if (!range.intersectsNode(node)) continue
    const from = range.startContainer === node ? range.startOffset : 0
    const to = range.endContainer === node ? range.endOffset : length
    if (from >= to) continue
    start ??= piece.start + from
    end = piece.start + to
  }
  if (start === undefined) return null
  while (start < end && /\s/.test(group.text[start])) start += 1
  while (start < end && /\s/.test(group.text[end - 1])) end -= 1
  return start < end ? { start, end } : null
}

function matchBlocks(blocks, sourceText, fromEnd = false) {
  const matches = new Map()
  let cursor = fromEnd ? sourceText.length : 0
  for (const block of fromEnd ? blocks.toReversed() : blocks) {
    const { text } = block.projection
    if (!text || (fromEnd && text.length > cursor)) continue
    const index = fromEnd ? sourceText.lastIndexOf(text, cursor - text.length) : sourceText.indexOf(text, cursor)
    if (index === -1) continue
    matches.set(block, index)
    cursor = fromEnd ? index : index + text.length
  }
  return matches
}

function uniqueIndex(haystack, needle, start, end) {
  if (!needle) return -1
  const first = haystack.indexOf(needle, start)
  if (first < 0 || first + needle.length > end) return -1
  const next = haystack.indexOf(needle, first + 1)
  return next < 0 || next + needle.length > end ? first : -1
}

const normalizeSpace = (text) => text.replace(/\s+/g, ' ').trim()

export function createPreviewLocator(source, plain) {
  let projected

  return (root, range) => {
    const selectedText = normalizeSpace(range.toString())
    if (!selectedText) return null
    const firstElement = elementOf(range.startContainer)
    const lastElement = elementOf(range.endContainer)
    const firstRoot = firstElement?.closest(SOURCE_ROOT)
    const lastRoot = lastElement?.closest(SOURCE_ROOT)
    if (!firstRoot || !lastRoot || !root.contains(firstRoot) || !root.contains(lastRoot)) return null

    if (plain) {
      const prefix = range.cloneRange()
      prefix.selectNodeContents(firstRoot)
      prefix.setEnd(range.startContainer, range.startOffset)
      const start = prefix.toString().length
      return { start, end: start + range.toString().length }
    }

    const footnote = firstElement.closest('.footnote li[id]')
    if (footnote !== lastElement.closest('.footnote li[id]')) return null
    const blocks = previewBlocks(root, footnote)
    const selected = blocks.flatMap((block) => {
      const offsets = selectedOffsets(range, block)
      return offsets ? [{ block, ...offsets }] : []
    })
    if (!selected.length) return null

    projected ??= projectMarkdown(source)
    for (const block of blocks) block.projection = projectText(block.text)
    // A repeated passage is only safe to jump to when both readings agree about its occurrence.
    const forward = matchBlocks(blocks, projected.text)
    const backward = matchBlocks(blocks, projected.text, true)
    const findBlock = (block) => (
      forward.get(block) === backward.get(block) ? forward.get(block) : undefined
    )

    function resolve(edge, isStart) {
      const { block, start, end } = edge
      const found = findBlock(block)
      if (found === undefined) return null
      const { starts } = block.projection
      if (!starts.some((offset) => offset >= start && offset < end)) return null
      if (isStart) {
        const index = starts.findIndex((offset) => offset >= start)
        return { position: projected.starts[found + index], extra: starts[index] - start }
      }
      const index = starts.findLastIndex((offset) => offset < end)
      return { position: projected.ends[found + index], extra: end - starts[index] - 1 }
    }

    const begin = resolve(selected[0], true)
    const finish = resolve(selected.at(-1), false)
    if (begin && finish) {
      const start = Math.max(0, begin.position - begin.extra)
      const end = Math.min(source.length, finish.position + finish.extra)
      if (selectedText === normalizeSpace(source.slice(start, end))) return { start, end }
    }
    // A cross-format selection can omit a delimiter. Place the caret without selecting syntax.
    if (begin) return { start: begin.position, end: begin.position }
    if (selected.length !== 1) return null

    // If part of a block was rendered differently, look for a unique match between its settled neighbours.
    const index = blocks.indexOf(selected[0].block)
    let lower = 0
    let upper = projected.text.length
    for (let i = index - 1; i >= 0; i -= 1) {
      const match = findBlock(blocks[i])
      if (match === undefined) continue
      lower = match + blocks[i].projection.text.length
      break
    }
    for (let i = index + 1; i < blocks.length; i += 1) {
      const match = findBlock(blocks[i])
      if (match === undefined) continue
      upper = match
      break
    }
    const literal = range.toString().trim()
    const exact = uniqueIndex(source, literal, lower ? projected.ends[lower - 1] : 0, projected.starts[upper] ?? source.length)
    if (exact >= 0) return { start: exact, end: exact + literal.length }
    const nearby = uniqueIndex(projected.text, projectText(selectedText).text, lower, upper)
    return nearby < 0 ? null : { start: projected.starts[nearby], end: projected.starts[nearby] }
  }
}
