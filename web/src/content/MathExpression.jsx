import { useEffect, useRef, useState } from 'react'
import { scrollArticleContent } from './scrollArticleContent.js'

const OPTIONS = {
  output: 'htmlAndMathml',
  strict: 'ignore',
  throwOnError: true,
  trust: false,
  maxExpand: 500,
  maxSize: 10,
}

export function MathExpression({ expression, displayMode, articleLayout }) {
  const [result, setResult] = useState(null)
  const [canScroll, setCanScroll] = useState(false)
  const frame = useRef(null)
  const source = expression.trim()
  const validLength = source.length > 0 && source.length <= 5000

  useEffect(() => {
    if (!validLength) return
    let active = true
    async function typeset() {
      let html = ''
      try {
        const [{ default: katex }] = await Promise.all([
          import('katex'),
          import('katex/dist/katex.min.css'),
        ])
        if (active) html = katex.renderToString(source, { ...OPTIONS, displayMode })
      } catch { /* 保留 TeX 原文。 */ }
      if (active) setResult({ source, displayMode, html })
    }
    typeset()
    return () => { active = false }
  }, [source, displayMode, validLength])

  const current = result?.source === source && result.displayMode === displayMode ? result : null
  const html = current?.html
  const trackOverflow = displayMode && articleLayout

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
  return html
    ? <Tag ref={trackOverflow ? frame : undefined} className={className} {...region} dangerouslySetInnerHTML={{ __html: html }} />
    : <Tag ref={trackOverflow ? frame : undefined} className={className} {...region}><code title={!validLength || current ? '这条公式无法排版' : undefined}>{expression}</code></Tag>
}
