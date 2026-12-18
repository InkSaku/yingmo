import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { CodeBlock } from './CodeBlock.jsx'
import { scrollArticleContent } from './scrollArticleContent.js'
import { createTypesetQueue } from './typesetQueue.js'

// 图表引擎压缩后还有一两兆，读者快滑到第一张图时才取；取到后把其余的图接着排完，免得之后再推动正文。
const queueDiagram = createTypesetQueue({ margin: '200%' })

// 排图时先露出这一张图的原稿。只取开头几行，长图不把正文推远。
function DiagramProof({ source, deferred }) {
  const lines = source.trim().split(/\r?\n/, 6)
  return (
    <div className="content-diagram-status diagram-proof" role="status" data-source={deferred ? source : undefined}>
      <div className="wait-skel">
        <div aria-hidden="true" className="diagram-proof-lines">
          {lines.map((line, index) => <span key={index} style={{ '--turn': index }}>{line}</span>)}
        </div>
        正在排图…
      </div>
    </div>
  )
}

export function MermaidDiagram({ source, article, controls, deferred }) {
  const figure = useRef(null)
  const waitingHeight = useRef(0)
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

  // 上沿已经滑出屏幕、下半截还露着的图，画好后向上撑开，屏幕里正在读的内容不动。
  // 整张都在屏幕上方时，浏览器自己会稳住阅读位置。
  useLayoutEffect(() => {
    const before = waitingHeight.current
    waitingHeight.current = 0
    if (!before) return
    const { top, height } = figure.current.getBoundingClientRect()
    if (top < 0 && top + before > 0) window.scrollBy({ top: height - before, behavior: 'instant' })
  }, [result])

  useEffect(() => {
    if (!renderable) return
    let active = true

    function show(next) {
      if (deferred) waitingHeight.current = figure.current.getBoundingClientRect().height
      setResult(next)
    }

    async function typeset() {
      try {
        const { renderMermaid } = await import('./mermaidRender.js')
        if (!active) return
        const { svg, width, height, title, description, editorial, fallback } = await renderMermaid(source)
        if (!active) return
        const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
        show({ source, url, width, height, title, description, editorial, fallback })
      } catch {
        if (active) show({ source })
      }
    }

    const cancel = deferred ? queueDiagram(figure.current, typeset) : undefined
    if (!deferred) typeset()
    return () => {
      active = false
      cancel?.()
    }
  }, [source, renderable, deferred])

  const code = <CodeBlock code={source} language="mermaid" article={article} />
  const failed = !renderable || (current && !current.url)
  return (
    <figure className="content-diagram" ref={figure}>
      {controls?.({ ready: !pending && Boolean(current?.url), fallback: !pending && current?.fallback })}
      {failed ? <>
        <div className="content-diagram-status" role="status">图表无法渲染，已显示 Mermaid 源码。</div>
        {code}
      </> : !current ? (
        <DiagramProof source={source} deferred={deferred} />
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
