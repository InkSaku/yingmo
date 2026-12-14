// 宋体按需子集（D-182）。
// 原先入口样式表里有一百来条思源宋体 @font-face，页面上用到某片里的一个字，浏览器就把整片（60–100 KB）拉下来。
// 现在看页面上实际出现了哪些字，按分片分组，每组只向后端要这几个字的子集（每字约 0.4 KB）。
// 子集网址只由分片和字决定，可以长期缓存；后端切不出来时，这一片改用原分片，和以前一样。
import { SERIF_ALWAYS, SERIF_FAMILY, SERIF_SLICES } from 'virtual:serif-slices'

const DESCRIPTORS = { style: 'normal', weight: '200 900', display: 'swap' }
// 版本号与后端 api/app/fonts.py 的 SUBSET_FORMAT 同步：切法一改就换，读者缓存里的旧子集不再被用到。
const SUBSET_PATH = '/api/v1/fonts/serif/v1/'
// 这些元素里的字不用宋体（代码、公式、图、显式排除的隐私回显），或者根本不显示。
const SKIP = 'script, style, template, noscript, svg, math, pre, code, kbd, samp, .katex, [data-serif-skip]'
// 伪元素用 attr() 显示的属性，以及输入框的占位字。
const ATTRIBUTES = ['placeholder', 'data-tip', 'data-caption']
// 认证表单及敏感字段绝不采集输入值，避免密码、账号或邮箱字符进入字体网址。
const SENSITIVE_CONTAINER = '[data-serif-no-value], [data-serif-skip], .auth-form, .auth-shell'
const SENSITIVE_AUTOCOMPLETE = /\b(?:current-password|new-password|one-time-code|username|email)\b/i
// 写作后台与续火花工作台包含私有稿件和好友信息，直接用静态整片字体，不向后端发用字位图。
const WHOLE_SLICE_PATH = /^\/(?:studio(?:\/|$)|tools\/spark\/?$)/
const MAX_FAILURES = 3

const owner = new Map()
const covered = new Set()
const subsetFaces = new Set()
let slices = []
let pending = new Set()
let failures = 0
let wholeMode = false
let allWholeRegistered = false
let observer = null
let listeningInput = false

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
  const sorted = [...points].sort((a, b) => a - b)
  const ranges = []
  for (let i = 0; i < sorted.length;) {
    let j = i
    while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j += 1
    const start = sorted[i].toString(16)
    ranges.push(j === i ? `U+${start}` : `U+${start}-${sorted[j].toString(16)}`)
    i = j + 1
  }
  return ranges.join(',')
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
  if (!points.length) return
  for (const cp of points) covered.add(cp)
  addFace(slice.url, points)
}

function isWholeSlicePath() {
  return typeof window !== 'undefined' && WHOLE_SLICE_PATH.test(window.location.pathname)
}

function stopCollecting() {
  observer?.disconnect()
  observer = null
  if (listeningInput) {
    document.removeEventListener('input', handleInput, true)
    listeningInput = false
  }
  pending.clear()
}

export function syncSerifFontsForPath(pathname) {
  if (typeof pathname === 'string' && WHOLE_SLICE_PATH.test(pathname)) {
    enableWholeSerifSlices()
  }
}

export function enableWholeSerifSlices() {
  wholeMode = true
  stopCollecting()
  for (const face of subsetFaces) {
    if (face.status !== 'loaded') document.fonts.delete(face)
  }
  subsetFaces.clear()
  if (allWholeRegistered || !slices.length) return
  allWholeRegistered = true
  for (const slice of slices) fallBackToWholeSlice(slice)
}

function request(slice, points) {
  if (wholeMode || !slice.token || slice.full || failures >= MAX_FAILURES) {
    fallBackToWholeSlice(slice)
    return
  }
  const positions = points.map((cp) => slice.position.get(cp)).sort((a, b) => a - b)
  const url = `${SUBSET_PATH}${slice.token}/${bitmapKey(positions, slice.points.length)}.woff2`
  // loaded 只在浏览器真用到这张脸时才会结算，注册本身不下载。
  const face = addFace(url, points)
  subsetFaces.add(face)
  face.loaded.then(() => {
    subsetFaces.delete(face)
  }, () => {
    // 失败的脸撤掉，这几个字只剩整片那一张脸可选。
    subsetFaces.delete(face)
    document.fonts.delete(face)
    failures += 1
    fallBackToWholeSlice(slice)
  })
}

function flush() {
  if (wholeMode || !pending.size) return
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

function isSensitiveInput(element) {
  if (element.type === 'password' || element.type === 'hidden') return true
  if (element.hasAttribute('data-serif-no-value')) return true
  if (element.closest(SENSITIVE_CONTAINER)) return true
  const autoComplete = element.getAttribute('autocomplete')
  return Boolean(autoComplete && SENSITIVE_AUTOCOMPLETE.test(autoComplete))
}

function takeAttributes(element) {
  if (element.closest(SKIP)) return
  const isField = element.tagName === 'INPUT' || element.tagName === 'TEXTAREA'
  if (isField && isSensitiveInput(element)) return
  for (const name of ATTRIBUTES) take(element.getAttribute(name))
  // 非敏感输入框里的字用 value 属性显示；认证表单、密码框和显式排除字段已在上面跳过。
  if (isField) take(element.value)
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
  if (wholeMode) return
  if (isWholeSlicePath()) {
    enableWholeSerifSlices()
    return
  }
  for (const record of records) {
    if (record.type === 'childList') {
      for (const node of record.addedNodes) scan(node)
    } else if (record.type === 'characterData') {
      if (!record.target.parentElement?.closest(SKIP)) take(record.target.data)
    } else if (record.target.nodeType === Node.ELEMENT_NODE && !record.target.closest(SKIP)) {
      const target = record.target
      const isField = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA'
      if (!(isField && isSensitiveInput(target))) take(target.getAttribute(record.attributeName))
    }
  }
  flush()
}

function handleInput(event) {
  if (wholeMode) return
  if (isWholeSlicePath()) {
    enableWholeSerifSlices()
    return
  }
  const target = event.target
  if (target instanceof HTMLElement && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
    takeAttributes(target)
    flush()
  }
}

export function startSerifFonts() {
  if (typeof FontFace === 'undefined' || !document.fonts?.add) return
  prepare()
  if (wholeMode || isWholeSlicePath()) {
    enableWholeSerifSlices()
    return
  }
  take(SERIF_ALWAYS)
  scan(document.body)
  flush()
  observer = new MutationObserver(observe)
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: ATTRIBUTES,
  })
  document.addEventListener('input', handleInput, true)
  listeningInput = true
}
