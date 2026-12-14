// 宋体按需子集（D-182）。
// 原先入口样式表里有一百来条思源宋体 @font-face，页面上用到某片里的一个字，浏览器就把整片（60–100 KB）拉下来。
// 现在看页面上实际出现了哪些字，按分片分组，每组只向后端要这几个字的子集（每字约 0.4 KB）。
// 子集网址只由分片和字决定，可以长期缓存；后端切不出来时，这一片改用原分片，和以前一样。
import { SERIF_ALWAYS, SERIF_FAMILY, SERIF_SLICES } from 'virtual:serif-slices'

const DESCRIPTORS = { style: 'normal', weight: '200 900', display: 'swap' }
// 版本号与后端 api/app/fonts.py 的 SUBSET_FORMAT 同步：切法一改就换，读者缓存里的旧子集不再被用到。
const SUBSET_PATH = '/api/v1/fonts/serif/v1/'
// 这些元素里的字不用宋体（代码、公式、图），或者根本不显示。
const SKIP = 'script, style, template, noscript, svg, math, pre, code, kbd, samp, .katex'
// 伪元素用 attr() 显示的属性，以及输入框的占位字。
const ATTRIBUTES = ['placeholder', 'data-tip', 'data-caption']
const MAX_FAILURES = 3

const owner = new Map()
const covered = new Set()
let slices = []
let pending = new Set()
let failures = 0

function decode(encoded) {
  const points = []
  let previous = 0
  for (const part of encoded.split(' ')) {
    const [delta, run = '0'] = part.split('-')
    const start = previous + parseInt(delta, 36)
    const end = start + parseInt(run, 36)
    for (let cp = start; cp <= end; cp += 1) points.push(cp)
    previous = end
  }
  return points
}

function prepare() {
  slices = SERIF_SLICES.map(([id, url, encoded]) => {
    const hash = url.match(/-wght-normal-([\w-]+)\.woff2$/)?.[1]
    return { url, token: hash ? `${id}.${hash}` : null, points: decode(encoded), full: false }
  })
  // 同一个码位在几片里都有时，浏览器用样式表里后声明的那片；分片按声明顺序排，后面的覆盖前面的。
  slices.forEach((slice, index) => {
    for (const cp of slice.points) owner.set(cp, index)
  })
  slices.forEach((slice, index) => {
    slice.position = new Map()
    slice.points.forEach((cp, position) => {
      if (owner.get(cp) === index) slice.position.set(cp, position)
    })
  })
}

function unicodeRange(points) {
  return points.map((cp) => 'U+' + cp.toString(16)).join(',')
}

function bitmapKey(positions, size) {
  const bytes = new Uint8Array((size + 7) >> 3)
  for (const position of positions) bytes[position >> 3] |= 1 << (position & 7)
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function addFace(url, points) {
  const face = new FontFace(SERIF_FAMILY, `url(${url}) format('woff2')`, { ...DESCRIPTORS, unicodeRange: unicodeRange(points) })
  document.fonts.add(face)
  return face
}

function fallBackToWholeSlice(slice) {
  if (slice.full) return
  slice.full = true
  const points = [...slice.position.keys()]
  for (const cp of points) covered.add(cp)
  addFace(slice.url, points)
}

function request(slice, points) {
  if (!slice.token || slice.full || failures >= MAX_FAILURES) {
    fallBackToWholeSlice(slice)
    return
  }
  const positions = points.map((cp) => slice.position.get(cp)).sort((a, b) => a - b)
  const url = `${SUBSET_PATH}${slice.token}/${bitmapKey(positions, slice.points.length)}.woff2`
  // loaded 只在浏览器真用到这张脸时才会结算，注册本身不下载。
  const face = addFace(url, points)
  face.loaded.catch(() => {
    // 失败的脸撤掉，这几个字只剩整片那一张脸可选。
    document.fonts.delete(face)
    failures += 1
    fallBackToWholeSlice(slice)
  })
}

function flush() {
  if (!pending.size) return
  const groups = new Map()
  for (const cp of pending) {
    if (covered.has(cp)) continue
    covered.add(cp)
    const index = owner.get(cp)
    if (index === undefined) continue
    if (!groups.has(index)) groups.set(index, [])
    groups.get(index).push(cp)
  }
  pending = new Set()
  for (const [index, points] of groups) request(slices[index], points)
}

function take(text) {
  if (!text) return
  for (const ch of text) {
    const cp = ch.codePointAt(0)
    if (cp > 0x1f && !covered.has(cp)) pending.add(cp)
  }
}

function takeAttributes(element) {
  for (const name of ATTRIBUTES) take(element.getAttribute(name))
  // 输入框里的字用 value 属性显示；密码不进字体网址。
  if ((element.tagName === 'INPUT' && element.type !== 'password' && element.type !== 'hidden') || element.tagName === 'TEXTAREA') {
    take(element.value)
  }
}

function acceptNode(node) {
  if (node.nodeType === Node.TEXT_NODE) return NodeFilter.FILTER_ACCEPT
  if (node.matches(SKIP)) return NodeFilter.FILTER_REJECT
  takeAttributes(node)
  return NodeFilter.FILTER_SKIP
}

function scan(node) {
  if (node.nodeType === Node.TEXT_NODE) {
    if (!node.parentElement?.closest(SKIP)) take(node.data)
    return
  }
  if (node.nodeType !== Node.ELEMENT_NODE || node.closest(SKIP)) return
  takeAttributes(node)
  const walker = document.createTreeWalker(node, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, { acceptNode })
  while (walker.nextNode()) take(walker.currentNode.data)
}

// 观察回调在改动 DOM 的那一轮任务末尾运行，早于排版，所以新字一出现就有对应的字体脸，
// 浏览器不会先去拉别的字体。
function observe(records) {
  for (const record of records) {
    if (record.type === 'childList') {
      for (const node of record.addedNodes) scan(node)
    } else if (record.type === 'characterData') {
      if (!record.target.parentElement?.closest(SKIP)) take(record.target.data)
    } else if (record.target.nodeType === Node.ELEMENT_NODE) {
      take(record.target.getAttribute(record.attributeName))
    }
  }
  flush()
}

export function startSerifFonts() {
  if (typeof FontFace === 'undefined' || !document.fonts?.add) return
  prepare()
  take(SERIF_ALWAYS)
  scan(document.body)
  flush()
  new MutationObserver(observe).observe(document.body, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: ATTRIBUTES,
  })
  document.addEventListener('input', (event) => {
    const target = event.target
    if (target instanceof HTMLElement && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
      takeAttributes(target)
      flush()
    }
  }, true)
}
