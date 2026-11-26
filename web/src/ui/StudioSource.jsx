import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { markdownShortcut, measureTextareaRange } from '../content/markdownEditing.js'
import { inkLines } from '../content/markdownInk.js'
import { isNotebookFile } from '../data/notebookFile.js'
import { NibSticker } from './Primitives.jsx'
import { StudioInkCaret } from './StudioInkCaret.jsx'
import { StudioInkMark } from './StudioInkMarks.jsx'
import { StudioSelectionBubble } from './StudioSelectionBubble.jsx'

export const QUICK_INSERT_ITEMS = [
  { id: 'image', label: '插入图片', hint: '粘贴 / 选图', featured: true, media: true },
  { id: 'notebook', label: '导入 .ipynb', hint: 'Notebook', featured: true, media: true },
  { id: 'heading', label: '二级标题', hint: '##' },
  { id: 'quote', label: '引用段落', hint: '>' },
  { id: 'code', label: '代码块', hint: '```' },
  { id: 'math', label: '数学公式', hint: '$$' },
  { id: 'list', label: '无序列表', hint: '- ' },
  { id: 'ordered', label: '有序列表', hint: '1.' },
]

export function QuickInsertPopover({ open, onClose, placement = 'gutter', busy, onAction }) {
  const ref = useRef(null)

  useEffect(() => {
    if (!open) return undefined
    function handlePointerDown(event) {
      if (!ref.current?.contains(event.target)) onClose()
    }
    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
      }
    }
    document.addEventListener('pointerdown', handlePointerDown)
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [open, onClose])

  if (!open) return null

  return (
    <div
      ref={ref}
      className="letterpress-popover"
      data-placement={placement}
      role="menu"
      aria-label="插入内容或区块"
    >
      <div className="lp-head">
        <span>插入区块</span>
        <span>粗墨木刻 · Esc 关闭</span>
      </div>
      <div className="lp-grid">
        {QUICK_INSERT_ITEMS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="menuitem"
            className={item.featured ? 'lp-tile lp-tile--featured' : 'lp-tile'}
            disabled={busy && item.media}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              onClose()
              onAction(item.id)
            }}
          >
            <span className="lp-stamp lp-stamp--ink" aria-hidden="true">
              <StudioInkMark name={item.id} size={26} />
            </span>
            <span className="lp-meta">
              <strong>{item.label}</strong>
              <span>{item.hint}</span>
            </span>
          </button>
        ))}
      </div>
    </div>
  )
}

// 着墨层：每个源码行一个块，块内只改颜色与底色，字位与文本框逐字对齐。
// 末尾多垫一行，和文本框自增长时留出的空行一致。
// 空行要放零宽空格撑出行高；行尾的换行符留在块里，块末尾的换行不会多出空行。
const InkLayer = memo(function InkLayer({ lines }) {
  return (
    <div className="canvas-body-mirror canvas-ink-layer" aria-hidden="true">
      {lines.map((item, index) => (
        <div
          key={index}
          className="ink-line"
          data-kind={item.kind}
          data-block={item.block}
          data-edge={item.edge}
          data-level={item.level}
        >
          {item.parts.length
            ? item.parts.map((part, partIndex) => (
              part.kind
                ? <span key={partIndex} className="ink" data-ink={part.kind}>{part.text}</span>
                : part.text
            ))
            : '\u200b'}
          {/* 文本框里行尾的换行符也占宽度；块末尾补一个，换行位置才一致 */}
          {index < lines.length - 1 ? '\n' : null}
        </div>
      ))}
      <div className="ink-line">{'\u200b'}</div>
    </div>
  )
})

const MOBILE_BAR_ITEMS = [
  { action: 'heading', label: '二级标题' },
  { action: 'bold', label: '加粗' },
  { action: 'italic', label: '斜体' },
  { action: 'quote', label: '引用' },
  { action: 'link', label: '链接' },
  { action: 'list', label: '无序列表' },
  { action: 'ordered', label: '有序列表' },
  { action: 'code', label: '代码块' },
  { action: 'math', label: '数学公式' },
]

export function StudioSource({
  form,
  edit,
  inputRef,
  writingFont = 'serif',
  busy = false,
  placeholderHint = 'gutter',
  onFormat,
  onInsertFiles,
  onImportNotebook,
  onPickImages,
  onPickNotebook,
  onTypingActivity,
  onFocusChange,
  insertOpen = false,
  onInsertOpenChange,
}) {
  const localInput = useRef(null)
  const input = inputRef || localInput
  const dragDepth = useRef(0)
  const typingPulseRef = useRef(0)
  const [dragging, setDragging] = useState(false)
  const [writing, setWriting] = useState(false)
  const [caretTop, setCaretTop] = useState(-6)
  const plain = form.content_format === 'plain'
  const inkedLines = useMemo(() => (plain ? [] : inkLines(form.body)), [form.body, plain])

  useEffect(() => () => window.clearTimeout(typingPulseRef.current), [])

  function bumpWriting() {
    setWriting(true)
    window.clearTimeout(typingPulseRef.current)
    typingPulseRef.current = window.setTimeout(() => setWriting(false), 420)
  }

  function syncCaretTop() {
    const textarea = input.current
    if (!textarea) return
    const measured = measureTextareaRange(textarea, textarea.selectionStart ?? 0)
    if (!measured) return
    const maxTop = Math.max(-4, textarea.offsetHeight - 40)
    const centered = measured.localTop + (measured.height - 44) / 2
    const nextTop = Math.max(-6, Math.min(maxTop, Math.round(centered)))
    setCaretTop(nextTop)
  }

  function runQuickAction(actionId) {
    if (actionId === 'image') onPickImages?.()
    else if (actionId === 'notebook') onPickNotebook?.()
    else onFormat?.(actionId)
  }

  function dragEnter(event) {
    if (plain || !event.dataTransfer?.types?.includes('Files')) return
    event.preventDefault()
    dragDepth.current += 1
    setDragging(true)
  }

  function dragOver(event) {
    if (plain || !event.dataTransfer?.types?.includes('Files')) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
    setDragging(true)
  }

  function dragLeave(event) {
    if (plain) return
    if (event.currentTarget.contains(event.relatedTarget)) return
    dragDepth.current = 0
    setDragging(false)
  }

  function drop(event) {
    if (!event.dataTransfer?.files?.length) return
    event.preventDefault()
    dragDepth.current = 0
    setDragging(false)
    if (plain) return
    const dropped = Array.from(event.dataTransfer.files)
    const notebookFile = dropped.find(isNotebookFile)
    if (notebookFile) {
      if (!busy) void onImportNotebook?.(notebookFile)
      return
    }
    void onInsertFiles?.(dropped)
  }

  return (
    <section
      className="canvas-source"
      data-dragging={dragging || undefined}
      aria-labelledby="studio-source-label"
      onDragEnter={dragEnter}
      onDragOver={dragOver}
      onDragLeave={dragLeave}
      onDrop={drop}
    >
      <label htmlFor="studio-source" id="studio-source-label" className="ps-sr-only">
        {plain ? '纯文本正文' : 'Markdown 正文'}
      </label>

      {plain && (
        <div className="canvas-plain-bar">
          <span className="ps-muted">当前为旧版纯文本格式</span>
          <button
            type="button"
            className="wood-mini-btn"
            onClick={() => edit({ content_format: 'markdown' })}
          >
            转为 Markdown
          </button>
        </div>
      )}

      <div className="canvas-body-stage">
        {!plain && (
          <div className="canvas-gutter-handle" style={{ top: `${caretTop}px` }}>
            <button
              type="button"
              className="canvas-nib-trigger"
              data-qa="quick-insert"
              data-writing={writing || undefined}
              aria-label="在当前行插入内容或区块"
              aria-expanded={insertOpen}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                syncCaretTop()
                onInsertOpenChange?.(!insertOpen)
              }}
            >
              <NibSticker className="canvas-nib-sticker" tilt="-7deg" dotRadius={4.2} />
            </button>
            <QuickInsertPopover
              open={insertOpen}
              onClose={() => onInsertOpenChange?.(false)}
              placement="gutter"
              busy={busy}
              onAction={runQuickAction}
            />
          </div>
        )}

        <div
          className="canvas-body-grid"
          data-font={writingFont}
          data-inked={plain ? undefined : 'true'}
        >
          {plain ? (
            <div className="canvas-body-mirror" aria-hidden="true">
              {`${form.body || ''}\n\u200b`}
            </div>
          ) : (
            <InkLayer lines={inkedLines} />
          )}
          <textarea
            ref={input}
            id="studio-source"
            className="canvas-body-input"
            value={form.body}
            placeholder={
              plain
                ? '从这里开始写。'
                : placeholderHint === 'mobile'
                  ? '从这里开始写。用底部快捷栏插入图片或排版…'
                  : placeholderHint === 'split'
                    ? '从这里开始写。用下方工具坞排版，或按 ⌘K 唤起指令…'
                    : '从这里开始写。点击左侧版画笔尖，或直接按 ⌘K 唤起指令…'
            }
            spellCheck={false}
            autoCapitalize="none"
            onFocus={() => {
              onFocusChange?.(true)
              syncCaretTop()
            }}
            onBlur={() => {
              onFocusChange?.(false)
            }}
            onClick={syncCaretTop}
            onChange={(event) => {
              onTypingActivity?.()
              bumpWriting()
              edit({ body: event.target.value })
              requestAnimationFrame(syncCaretTop)
            }}
            onKeyUp={syncCaretTop}
            onKeyDown={(event) => {
              const action = !plain && markdownShortcut(event.nativeEvent)
              if (!action) return
              event.preventDefault()
              onFormat?.(action)
            }}
            onPaste={(event) => {
              const images = [...event.clipboardData.files].filter((file) => file.type.startsWith('image/'))
              if (plain || !images.length) return
              event.preventDefault()
              void onInsertFiles?.(images)
            }}
          />
          <StudioInkCaret textareaRef={input} value={form.body} />
        </div>
      </div>

      {dragging && (
        <div className="canvas-drop-veil" aria-hidden="true">
          <span>松开即可插入图片或导入 .ipynb</span>
        </div>
      )}

      <StudioSelectionBubble
        textareaRef={input}
        disabled={plain}
        value={form.body}
        onFormat={onFormat}
      />

      {!plain && (
        <div className="canvas-mobile-bar" role="toolbar" aria-label="快捷排版">
          <div className="canvas-mobile-bar-scroll">
            <button
              type="button"
              className="canvas-mobile-btn canvas-mobile-mark-btn"
              aria-label="插入图片"
              disabled={busy}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => onPickImages?.()}
            >
              <StudioInkMark name="image" size={25} />
            </button>
            <button
              type="button"
              className="canvas-mobile-btn canvas-mobile-mark-btn"
              aria-label="导入 .ipynb"
              disabled={busy}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => onPickNotebook?.()}
            >
              <StudioInkMark name="notebook" size={25} />
            </button>
            <span className="canvas-mobile-sep" aria-hidden="true" />
            {MOBILE_BAR_ITEMS.map(({ action, label }) => (
              <button
                key={action}
                type="button"
                className="canvas-mobile-btn canvas-mobile-mark-btn"
                aria-label={label}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => onFormat?.(action)}
              >
                <StudioInkMark name={action} size={25} />
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  )
}
