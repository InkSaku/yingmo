// 宋体按需子集（D-182、D-189）。
// 原先入口样式表里有一百来条思源宋体 @font-face，页面上用到某片里的一个字，浏览器就把整片（60–100 KB）拉下来。
// 现在看页面上实际出现了哪些字，按分片分组，每组只向后端要这几个字的子集（每字约 0.4 KB）。
// 子集网址只由分片和字决定，可以长期缓存；后端切不出来时，这一片改用原分片，和以前一样。
import { SERIF_ALWAYS, SERIF_FAMILY, SERIF_SLICES } from 'virtual:serif-slices'

const DESCRIPTORS = { style: 'normal', weight: '200 900', display: 'swap' }
// 版本号与后端 api/app/fonts.py 的 SUBSET_FORMAT 同步：切法一改就换，读者缓存里的旧子集不再被用到。
const SUBSET_PATH = '/api/v1/fonts/serif/v1/'
// 这些元素里的字不用宋体（代码、公式、图、显式排除的隐私回显），或者根本不显示。
const SKIP = 'script, style, template, noscript, svg, math, pre, code, kbd, samp, .katex, [data-serif-skip], #boot .boot-note, #boot-recovery[hidden]'
// 伪元素用 attr() 显示的属性，以及输入框的占位字。
const ATTRIBUTES = ['placeholder', 'data-tip', 'data-caption']
// 认证表单及敏感字段绝不采集输入值，避免密码、账号或邮箱字符进入字体网址。
const SENSITIVE_CONTAINER = '[data-serif-no-value], [data-serif-skip], .auth-form, .auth-shell'
const SENSITIVE_AUTOCOMPLETE = /\b(?:current-password|new-password|one-time-code|username|email)\b/i
// 写作后台与续火花工作台包含私有稿件和好友信息，直接用静态整片字体，不向后端发用字位图。
const WHOLE_SLICE_PATH = /^\/(?:studio(?:\/|$)|tools\/spark\/?$)/
const MAX_FAILURES = 3
const SKELETON_WAIT_MS = 250
// 弱网手机直达长文，下载与挂载正文实测约 570 ms。已有卷首预览时仍按普通页面处理。
const ARTICLE_WAIT_MS = 650
// 阅读页的返回链接随来路改变。把所有来源名称算在同一组里，直达与站内跳转共用缓存。
const RETURN_LABELS = '返回首页文章随记相册归档搜索分类标签'

const owner = new Map()
const covered = new Set()
const subsetFaces = new Map()
const pending = new Set()
let slices = []
let root
let waitingForPage = true
let skeletonTimer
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
  clearTimeout(skeletonTimer)
  observer?.disconnect()
  observer = null
  if (listeningInput) {
    document.removeEventListener('input', handleInput, true)
    listeningInput = false
  }
  pending.clear()
}

export function syncSerifFontsForPath(pathname) {
  if (WHOLE_SLICE_PATH.test(pathname)) {
    enableWholeSerifSlices()
    return
  }
  if (wholeMode || !observer) return
  clearTimeout(skeletonTimer)
  skeletonTimer = undefined
  waitingForPage = true
  // 上一页只注册、从没下载的字不能算作命中，也不能让新页面首次绘制时去拉旧网址。
  for (const [face, points] of subsetFaces) {
    if (face.status !== 'unloaded') continue
    document.fonts.delete(face)
    subsetFaces.delete(face)
    for (const cp of points) covered.delete(cp)
  }
}

export function enableWholeSerifSlices() {
  wholeMode = true
  stopCollecting()
  for (const face of subsetFaces.keys()) {
    if (face.status !== 'loaded') document.fonts.delete(face)
  }
  subsetFaces.clear()
  if (allWholeRegistered || !slices.length) return
  allWholeRegistered = true
  for (const slice of slices) fallBackToWholeSlice(slice)
}

function request(slice, points) {
  // 只让新字匹配这张脸，但网址使用整组码位。已覆盖的片连注册也省掉。
  const missing = points.filter((cp) => !covered.has(cp))
  if (!missing.length) return
  if (wholeMode || !slice.token || slice.full || failures >= MAX_FAILURES) {
    fallBackToWholeSlice(slice)
    return
  }
  const positions = points.map((cp) => slice.position.get(cp))
  const url = `${SUBSET_PATH}${slice.token}/${bitmapKey(positions, slice.points.length)}.woff2`
  if (slice.token.startsWith('latin.')) {
    // 原来书眉和正文在两张脸里。把西文合成一张会启用跨组字偶距，改变篇名宽度和正文换行。
    // 保留两个不相交的 unicode-range，共用同一个网址，浏览器只传一次字体。
    const ui = SERIF_ALWAYS + Array.from(root.querySelectorAll('.site-brand-en, .site-sheet-path'), (el) => el.textContent).join('')
    const header = []
    const content = []
    for (const cp of missing) {
      if (ui.includes(String.fromCodePoint(cp))) header.push(cp)
      else content.push(cp)
    }
    if (header.length) registerSubset(slice, url, header)
    if (content.length) registerSubset(slice, url, content)
  } else {
    registerSubset(slice, url, missing)
  }
}

function registerSubset(slice, url, missing) {
  // loaded 只在浏览器真用到这张脸时才会结算，注册本身不下载。
  const face = addFace(url, missing)
  for (const cp of missing) covered.add(cp)
  subsetFaces.set(face, missing)
  face.loaded.then(() => {
    subsetFaces.delete(face)
  }, () => {
    // 失败的脸撤掉，这几个字只剩整片那一张脸可选。
    subsetFaces.delete(face)
    document.fonts.delete(face)
    if (!slice.full) {
      failures += 1
      fallBackToWholeSlice(slice)
    }
  })
}

function flush() {
  if (wholeMode || !pending.size) return
  const groups = new Map()
  for (const cp of pending) {
    const index = owner.get(cp)
    if (index === undefined) continue
    if (!groups.has(index)) groups.set(index, [])
    groups.get(index).push(cp)
  }
  pending.clear()
  for (const [index, points] of groups) request(slices[index], points)
}

function take(text) {
  if (!text) return
  for (const ch of text) {
    const cp = ch.codePointAt(0)
    if (cp > 0x1f) pending.add(cp)
  }
}

function isSensitiveInput(element) {
  if (element.type === 'password' || element.type === 'hidden' || element.type === 'email') return true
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
  // textarea 只读通过上面隐私检查的 value，不再走它的默认文本子节点。
  return node.tagName === 'TEXTAREA' ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP
}

function scan(node) {
  if (node.nodeType === Node.TEXT_NODE) {
    if (!node.parentElement?.closest(SKIP) && node.parentElement?.tagName !== 'TEXTAREA') take(node.data)
    return
  }
  if (node.nodeType !== Node.ELEMENT_NODE || node.closest(SKIP)) return
  takeAttributes(node)
  if (node.tagName === 'TEXTAREA') return
  const walker = document.createTreeWalker(node, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, { acceptNode })
  while (walker.nextNode()) take(walker.currentNode.data)
}

// 挂载前只装观察器。骨架期间不积攒临时文案，正文到齐后只读一次当前 DOM。
// 慢接口先给书眉用字，等骨架退出仍用完整页面重新分组，避免超时改变正文网址。
function collectPage() {
  if (wholeMode) return
  if (isWholeSlicePath()) {
    enableWholeSerifSlices()
    return
  }
  take(SERIF_ALWAYS)
  if (/^\/(?:posts|notes)\/[^/]+\/?$/.test(window.location.pathname)) take(RETURN_LABELS)
  if (root.querySelector('.auth-pw-toggle')) take('显示隐藏')
  scan(document.body)
  flush()
}

function observe(records) {
  if (wholeMode) return
  if (isWholeSlicePath()) {
    enableWholeSerifSlices()
    return
  }
  if (waitingForPage) {
    const main = root.querySelector('main')
    if (!main) return
    if (main.matches('[aria-busy="true"], .status-loading-main') || main.querySelector('[aria-busy="true"]')) {
      const timeout = main.matches('.article-shell[data-waiting="skeleton"]') ? ARTICLE_WAIT_MS : SKELETON_WAIT_MS
      skeletonTimer ??= setTimeout(collectPage, timeout)
      return
    }
    clearTimeout(skeletonTimer)
    waitingForPage = false
    collectPage()
    return
  }
  // 交互和延迟排版只扫描变动的节点，不反复遍历整篇长文。
  for (const record of records) {
    if (!record.target.isConnected) continue
    if (record.type === 'childList') {
      for (const node of record.addedNodes) if (node.isConnected) scan(node)
    } else if (record.type === 'characterData' || record.attributeName === 'hidden') {
      scan(record.target)
    } else if (record.attributeName !== 'aria-busy') {
      takeAttributes(record.target)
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

export function startSerifFonts(container) {
  if (typeof FontFace === 'undefined' || !document.fonts?.add) return
  prepare()
  if (wholeMode || isWholeSlicePath()) {
    enableWholeSerifSlices()
    return
  }
  root = container
  observer = new MutationObserver(observe)
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    characterData: true,
    attributes: true,
    attributeFilter: [...ATTRIBUTES, 'aria-busy', 'hidden'],
  })
  document.addEventListener('input', handleInput, true)
  listeningInput = true
}
