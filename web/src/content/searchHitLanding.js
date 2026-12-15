import { useEffect } from 'react'

// 从搜索结果点进正文：停在第一处命中，轻轻标出来（D-143）。
// 只找读者看得到的正文：跳过公式、图表、按钮、读屏隐藏的装饰和页内目录链接，与后端的命中规则一致。
const HIGHLIGHT_NAME = 'yingmo-search-hit'
const SKIPPED = 'svg, .content-math-inline, .content-math-block, .content-diagram, .content-code-toolbar, button, [aria-hidden="true"], .ps-sr-only'
const BLOCK = 'p, li, td, th, dt, dd, pre, blockquote, figcaption, h1, h2, h3, h4, h5, h6, .article-lead'
const TAKEOVER_EVENTS = ['pointerdown', 'wheel', 'keydown', 'touchstart']
const HOLD_MS = 4000
// 命中放在视口上方约三分之一处，书眉和手机底栏都挡不到。
const LANDING_RATIO = .32

function inPageLink(element) {
  const link = element.closest('a[href]')
  if (!link) return false
  try {
    const url = new URL(link.href)
    return Boolean(url.hash) && url.pathname === window.location.pathname
  } catch {
    return false
  }
}

export function findSearchHit(containers, query) {
  const needle = (query || '').replace(/\s+/g, ' ').trim().toLowerCase()
  if (!needle) return null
  let text = ''
  const positions = []
  let lastBlock = null
  let space = true

  for (const container of containers) {
    if (!container) continue
    const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        const parent = node.parentElement
        if (!parent || parent.closest(SKIPPED) || inPageLink(parent)) return NodeFilter.FILTER_REJECT
        return NodeFilter.FILTER_ACCEPT
      },
    })
    while (walker.nextNode()) {
      const node = walker.currentNode
      const block = node.parentElement.closest(BLOCK) || container
      // 换段时断开，免得一个词从上一段末尾拼到下一段开头。
      if (block !== lastBlock) {
        text += '\n'
        positions.push(null)
        lastBlock = block
        space = true
      }
      for (let offset = 0; offset < node.data.length; offset += 1) {
        const character = node.data[offset]
        if (/\s/.test(character)) {
          if (space) continue
          space = true
          text += ' '
        } else {
          space = false
          const lower = character.toLowerCase()
          text += lower.length === 1 ? lower : character
        }
        positions.push([node, offset])
      }
    }
  }

  const at = text.indexOf(needle)
  if (at < 0) return null
  const start = positions[at]
  const end = positions[at + needle.length - 1]
  if (!start || !end) return null
  const range = document.createRange()
  range.setStart(start[0], start[1])
  range.setEnd(end[0], end[1] + 1)
  return range
}

// textSelector 选出可以算作正文的容器：文章是导语与正文，随记是正文。
export function useSearchHitLanding(articleRef, query, landingKey, textSelector = '.article-lead, .markdown-content') {
  useEffect(() => {
    const article = articleRef.current
    if (!query || !article) return undefined
    const containers = () => [...article.querySelectorAll(textSelector)]
    let range = findSearchHit(containers(), query)
    if (!range) return undefined

    const highlights = typeof CSS !== 'undefined' && CSS.highlights && typeof Highlight === 'function'
      ? CSS.highlights : null
    let holding = true
    let cleared = false

    const mark = () => highlights?.set(HIGHLIGHT_NAME, new Highlight(range))
    const place = () => {
      const rect = range.getBoundingClientRect()
      if (!rect.width && !rect.height) return
      window.scrollBy({ top: rect.top - window.innerHeight * LANDING_RATIO, behavior: 'instant' })
    }
    // 代码高亮、公式和图片晚到时会换掉或推开命中处，重新找到它。
    const refind = () => {
      if (range.startContainer.isConnected && range.endContainer.isConnected && !range.collapsed) return true
      const next = findSearchHit(containers(), query)
      if (!next) return false
      range = next
      mark()
      return true
    }

    // 焦点落到命中的段落上，键盘可以从这里接着往下读。高亮已经标出位置，这一段不再画焦点框，
    // 按 Esc 撤高亮时也不会突然亮出一圈黑框；焦点离开后撤掉临时加的 tabindex。
    const target = range.startContainer.parentElement.closest(BLOCK) || range.startContainer.parentElement
    if (!target.hasAttribute('tabindex')) {
      target.setAttribute('tabindex', '-1')
      target.setAttribute('data-search-landing', '')
      target.addEventListener('blur', () => {
        target.removeAttribute('tabindex')
        target.removeAttribute('data-search-landing')
      }, { once: true })
    }
    target.focus({ preventScroll: true })
    mark()
    place()

    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => {
      if (holding && refind()) place()
    })
    resize?.observe(article)
    const mutation = new MutationObserver(() => { if (!cleared) refind() })
    mutation.observe(article, { childList: true, subtree: true, characterData: true })

    function release() {
      if (!holding) return
      holding = false
      resize?.disconnect()
      for (const event of TAKEOVER_EVENTS) window.removeEventListener(event, release, true)
    }
    for (const event of TAKEOVER_EVENTS) window.addEventListener(event, release, { capture: true, passive: true })
    const holdTimer = window.setTimeout(release, HOLD_MS)

    // 读者读走了，标记跟着撤掉；Esc 也能直接撤掉。
    const visibility = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(([entry]) => {
      if (!holding && !entry.isIntersecting) clear()
    })
    visibility?.observe(target)
    const onKeyDown = (event) => { if (event.key === 'Escape') clear() }
    window.addEventListener('keydown', onKeyDown)

    function clear() {
      if (cleared) return
      cleared = true
      release()
      window.clearTimeout(holdTimer)
      mutation.disconnect()
      visibility?.disconnect()
      window.removeEventListener('keydown', onKeyDown)
      highlights?.delete(HIGHLIGHT_NAME)
    }
    return clear
  }, [articleRef, query, landingKey, textSelector])
}
