import { useEffect, useState } from 'react'
import { CodeBlock } from './CodeBlock.jsx'
import { scrollArticleContent } from './scrollArticleContent.js'

export function MermaidDiagram({ source, article, controls }) {
  const [result, setResult] = useState(null)
  const [sourceOpen, setSourceOpen] = useState(false)
  const renderable = source.trim().length > 0 && source.length <= 50_000
  const pending = result?.source !== source
  const current = !pending || (controls && result?.url) ? result : null

  // Keep the last proof in place while trying another route. Release its
  // object URL only when the replacement has actually reached the DOM.
  useEffect(() => {
    const url = result?.url
    return () => { if (url) URL.revokeObjectURL(url) }
  }, [result])

  useEffect(() => {
    if (!renderable) return
    let active = true

    async function typeset() {
      try {
        const { renderMermaid } = await import('./mermaidRender.js')
        if (!active) return
        const { svg, width, height, title, description, editorial, fallback } = await renderMermaid(source)
        if (!active) return
        const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
        setResult({ source, url, width, height, title, description, editorial, fallback })
      } catch {
        if (active) setResult({ source })
      }
    }

    typeset()
    return () => { active = false }
  }, [source, renderable])

  const code = <CodeBlock code={source} language="mermaid" article={article} />
  const failed = !renderable || (current && !current.url)
  return (
    <figure className="content-diagram">
      {controls?.({ ready: !pending && Boolean(current?.url), fallback: !pending && current?.fallback })}
      {failed ? <>
        <div className="content-diagram-status" role="status">图表无法渲染，已显示 Mermaid 源码。</div>
        {code}
      </> : !current ? (
        <div className="content-diagram-status" role="status">正在渲染图表…</div>
      ) : <>
        <div className="content-diagram-view" aria-busy={pending} data-editorial={current.editorial || undefined}
          tabIndex={0} role="region" aria-label="图表"
          onKeyDown={scrollArticleContent}>
          <img src={current.url} width={current.width} height={current.height}
            alt={[current.title, current.description].filter(Boolean).join('。') || 'Mermaid 图表'}
            onError={() => setResult(value => value?.url === current.url ? { source: current.source } : value)}
            style={{ '--diagram-readable-width': `${Math.ceil(current.width * .72)}px` }} />
        </div>
        <details className="content-diagram-source" onToggle={(event) => setSourceOpen(event.currentTarget.open)}>
          <summary>{sourceOpen ? '收起源码' : '查看源码'}</summary>
          {code}
        </details>
      </>}
    </figure>
  )
}
