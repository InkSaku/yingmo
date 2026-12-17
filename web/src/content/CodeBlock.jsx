import { useEffect, useState } from 'react'
import { StudioInkMark } from '../ui/StudioInkMarks.jsx'
import { copyText } from './copyText.js'

const COPY_LABEL = { copying: '复制中…', copied: '已复制', failed: '复制失败' }

export function CodeBlock({ code, language, article = false }) {
  const isOutput = language === 'output'
  const [highlighted, setHighlighted] = useState(null)
  const [feedback, setFeedback] = useState('')

  useEffect(() => {
    if (!language || isOutput || language === 'mermaid' || code.length > 50_000) return
    let active = true
    import('highlight.js/lib/common').then(({ default: hljs }) => {
      if (!active || !hljs.getLanguage(language)) return
      const html = hljs.highlight(code, { language, ignoreIllegals: true }).value
      setHighlighted({ code, language, html })
    }).catch(() => { /* 高亮不可用时，代码保持为纯文本。 */ })
    return () => { active = false }
  }, [code, isOutput, language])

  useEffect(() => {
    if (feedback !== 'copied' && feedback !== 'failed') return
    const timer = setTimeout(() => setFeedback(''), 2500)
    return () => clearTimeout(timer)
  }, [feedback])

  async function copy() {
    if (feedback === 'copying') return
    setFeedback('copying')
    try {
      await copyText(code)
      setFeedback('copied')
    } catch {
      setFeedback('failed')
    }
  }

  const html = !isOutput && highlighted?.code === code && highlighted.language === language ? highlighted.html : ''
  const label = isOutput ? (article ? '运行结果' : 'Output') : (language || 'text')
  const copyClass = article ? 'article-code-copy content-code-copy' : 'wood-mini-btn content-code-copy'
  return (
    <div className="content-code" data-output={isOutput || undefined}>
      <div className="content-code-toolbar">
        <span className="content-code-lang">{label}</span>
        <button
          type="button"
          className={copyClass}
          data-state={feedback === 'copied' ? 'ok' : feedback === 'failed' ? 'failed' : undefined}
          aria-disabled={feedback === 'copying'}
          onClick={copy}
        >
          {!article && <StudioInkMark name={feedback === 'copied' ? 'check' : 'copy'} size={16} />}
          <span>{COPY_LABEL[feedback] || '复制'}</span>
        </button>
      </div>
      <span className="ps-sr-only" role="status">{COPY_LABEL[feedback]}</span>
      <pre tabIndex={0} aria-label={isOutput ? '运行结果' : '代码'}>
        {html ? <code dangerouslySetInnerHTML={{ __html: html }} /> : <code>{code}</code>}
      </pre>
    </div>
  )
}
