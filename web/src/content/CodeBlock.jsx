import { useEffect, useState } from 'react'

const COPY_LABEL = { copying: '复制中…', copied: '已复制 ✓', failed: '复制失败' }

async function copyText(text) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text)
      return
    } catch { /* 某些浏览器只允许选中后复制。 */ }
  }

  const activeElement = document.activeElement
  const selection = window.getSelection()
  const ranges = Array.from({ length: selection?.rangeCount ?? 0 }, (_, index) => selection.getRangeAt(index).cloneRange())
  const textarea = document.createElement('textarea')
  textarea.value = text
  textarea.readOnly = true
  textarea.tabIndex = -1
  textarea.className = 'ps-sr-only'
  document.body.append(textarea)
  try {
    textarea.focus({ preventScroll: true })
    textarea.select()
    if (!document.execCommand('copy')) throw new Error('无法复制')
  } finally {
    textarea.remove()
    if (activeElement?.isConnected) activeElement.focus({ preventScroll: true })
    if (ranges.length) {
      selection.removeAllRanges()
      ranges.forEach((range) => selection.addRange(range))
    }
  }
}

export function CodeBlock({ code, language }) {
  const isOutput = language === 'output'
  const [highlighted, setHighlighted] = useState(null)
  const [feedback, setFeedback] = useState('')

  useEffect(() => {
    if (!language || isOutput || code.length > 50_000) return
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
  const label = isOutput ? '运行结果' : (language || '纯文本')
  return (
    <div className="content-code" data-output={isOutput || undefined}>
      <div className="content-code-toolbar">
        <span>{label}</span>
        <button
          type="button"
          className="wood-mini-btn content-code-copy"
          data-state={feedback === 'copied' ? 'ok' : undefined}
          aria-disabled={feedback === 'copying'}
          onClick={copy}
        >
          {COPY_LABEL[feedback] || '复制'}
        </button>
      </div>
      <span className="ps-sr-only" role="status">{COPY_LABEL[feedback]}</span>
      <pre tabIndex={0} aria-label={isOutput ? '运行结果' : '代码'}>
        {html ? <code dangerouslySetInnerHTML={{ __html: html }} /> : <code>{code}</code>}
      </pre>
    </div>
  )
}
