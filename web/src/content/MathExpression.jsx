import { useEffect, useRef, useState } from 'react'
import { scrollArticleContent } from './scrollArticleContent.js'
import { createTypesetQueue } from './typesetQueue.js'

const OPTIONS = {
  output: 'htmlAndMathml',
  strict: 'ignore',
  throwOnError: true,
  trust: false,
  maxExpand: 500,
  maxSize: 10,
}

let katexReady = null

function loadKatex() {
  katexReady ??= Promise.all([import('katex'), import('katex/dist/katex.min.css')])
    .then(([{ default: katex }]) => katex)
    .catch((error) => {
      katexReady = null
      throw error
    })
  return katexReady
}

const queueFormula = createTypesetQueue({ margin: '100%', ahead: true, prepare: loadKatex })

export function MathExpression({ expression, displayMode, articleLayout, showError, deferred }) {
  const [result, setResult] = useState(null)
  const [canScroll, setCanScroll] = useState(false)
  const frame = useRef(null)
  const source = expression.trim()
  const validLength = source.length > 0 && source.length <= 5000

  useEffect(() => {
    if (!validLength) return
    let active = true
    const typeset = (katex) => {
      if (!active) return
      let html = ''
      try {
        html = katex.renderToString(source, { ...OPTIONS, displayMode })
      } catch { /* 保留 TeX 原文。 */ }
      setResult({ source, displayMode, html })
    }
    const cancel = deferred ? queueFormula(frame.current, typeset) : undefined
    if (!deferred) loadKatex().catch(() => undefined).then(typeset)
    return () => {
      active = false
      cancel?.()
    }
  }, [source, displayMode, validLength, deferred])

  const current = result?.source === source && result.displayMode === displayMode ? result : null
  const html = current?.html
  // 等公式或原文兜底确定后再测宽，跳过校样刚挂载时的临时占位。
  const trackOverflow = displayMode && articleLayout && (!validLength || Boolean(current))

  useEffect(() => {
    const block = frame.current
    if (!trackOverflow || !block || typeof ResizeObserver === 'undefined') return undefined
    const observer = new ResizeObserver(() => {
      setCanScroll(block.scrollWidth > block.clientWidth)
    })
    observer.observe(block)
    const formula = block.querySelector('.katex-html')
    if (formula) observer.observe(formula)
    return () => observer.disconnect()
  }, [html, trackOverflow])

  const Tag = displayMode ? 'div' : 'span'
  const className = displayMode ? 'content-math-block' : 'content-math-inline'
  const focusable = trackOverflow && (canScroll || typeof ResizeObserver === 'undefined')
  const region = focusable
    ? { tabIndex: 0, role: 'region', 'aria-label': '公式', onKeyDown: scrollArticleContent }
    : undefined

  // 已关闭 KaTeX 的 trust，仅挂载它生成的 HTML 与 MathML。
  const props = { ref: frame, className, ...region }
  if (html) return <Tag {...props} dangerouslySetInnerHTML={{ __html: html }} />

  // 等待 KaTeX 时也会暂显原文，只在本条确实失败后提示作者。
  const error = !validLength || current ? '这条公式无法排版' : undefined
  return (
    <Tag {...props}>
      {showError && error && <span className="content-math-error" role="status">{error}</span>}
      <code title={error}>{expression}</code>
    </Tag>
  )
}
