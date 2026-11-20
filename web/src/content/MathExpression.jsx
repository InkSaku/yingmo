import { useEffect, useState } from 'react'

const OPTIONS = {
  output: 'htmlAndMathml',
  strict: 'ignore',
  throwOnError: true,
  trust: false,
  maxExpand: 500,
  maxSize: 10,
}

export function MathExpression({ expression, displayMode }) {
  const [result, setResult] = useState(null)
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
  const Tag = displayMode ? 'div' : 'span'
  const className = displayMode ? 'content-math-block' : 'content-math-inline'

  // 已关闭 KaTeX 的 trust，仅挂载它生成的 HTML 与 MathML。
  return current?.html
    ? <Tag className={className} dangerouslySetInnerHTML={{ __html: current.html }} />
    : <Tag className={className}><code title={!validLength || current ? '这条公式无法排版' : undefined}>{expression}</code></Tag>
}
