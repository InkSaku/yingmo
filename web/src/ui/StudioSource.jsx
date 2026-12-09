import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { htmlToMarkdown } from '../content/htmlToMarkdown.js'
import { continueMarkdownBlock, markdownShortcut, measureTextareaRange, pasteIntoMarkdown } from '../content/markdownEditing.js'
import { inkLines } from '../content/markdownInk.js'
import { isNotebookFile } from '../data/notebookFile.js'
import { StudioEditorMark } from './StudioEditorMark.jsx'
import { StudioSelectionBubble } from './StudioSelectionBubble.jsx'

export const QUICK_INSERT_ITEMS = [
  { id: 'image', label: '插入图片', media: true },
  { id: 'notebook', label: '导入 .ipynb', media: true },
  { id: 'heading', label: '二级标题', hint: '##' },
  { id: 'bold', label: '加粗', hint: '⌘B' },
  { id: 'italic', label: '斜体', hint: '⌘I' },
  { id: 'quote', label: '引用段落', hint: '>' },
  { id: 'code', label: '代码块', hint: '```' },
  { id: 'math', label: '数学公式', hint: '$$' },
  { id: 'list', label: '无序列表', hint: '- ' },
  { id: 'ordered', label: '有序列表', hint: '1.' },
  { id: 'link', label: '插入链接' },
]

export function QuickInsertPopover({
  open, onClose, triggerRef, placement = 'gutter', busy, onAction,
  label = '插入内容或区块', items = QUICK_INSERT_ITEMS, activeId,
}) {
  const ref = useRef(null)

  useEffect(() => {
    if (!open) return undefined
    function handlePointerDown(event) {
      if (!ref.current?.contains(event.target) && !triggerRef.current?.contains(event.target)) onClose()
    }
    function handleKeyDown(event) {
      if (event.key === 'Escape' && !event.isComposing && event.keyCode !== 229) {
        event.preventDefault()
        if (ref.current?.contains(document.activeElement)) triggerRef.current?.focus({ preventScroll: true })
        onClose()
      }
    }
    document.addEventListener('pointerdown', handlePointerDown)
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [open, onClose, triggerRef])

  if (!open) return null

  return (
    <div
      ref={ref}
      className="editor-picker"
      data-placement={placement}
      role="group"
      aria-label={label}
    >
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          className="editor-picker-item"
          aria-pressed={activeId ? activeId === item.id : undefined}
          disabled={busy && item.media}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => {
            if (ref.current?.contains(document.activeElement)) triggerRef.current?.focus({ preventScroll: true })
            onClose()
            onAction(item.id)
          }}
        >
          {item.glyph
            ? <span className="editor-mark" aria-hidden="true">{item.glyph}</span>
            : <StudioEditorMark name={item.id} />}
          <span>{item.label}</span>
          {item.hint && <kbd>{item.hint}</kbd>}
        </button>
      ))}
    </div>
  )
}

// 着墨层：每个源码行一个块，块内只改颜色与底色，字位与文本框逐字对齐。
// 末尾多垫一行，和文本框自增长时留出的空行一致。
// 空行要放零宽空格撑出行高；行尾的换行符留在块里，块末尾的换行不会多出空行。
const InkLayer = memo(function InkLayer({ lines, mediaLabels }) {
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
            ? item.parts.map((part, partIndex) => {
              if (!part.kind) return part.text
              const id = item.kind === 'media' && /^\[\[ym-media:(\d+)\]\]$/.exec(part.text)?.[1]
              return (
                <span key={partIndex} className="ink" data-ink={part.kind} data-caption={id ? mediaLabels.get(Number(id)) : undefined}>
                  {part.text}
                </span>
              )
            })
            : '\u200b'}
          {/* 文本框里行尾的换行符也占宽度；块末尾补一个，换行位置才一致 */}
          {index < lines.length - 1 ? '\n' : null}
        </div>
      ))}
      <div className="ink-line">{'\u200b'}</div>
    </div>
  )
})

export function StudioSource({
  form,
  edit,
  media,
  inputRef,
  writingFont = 'serif',
  busy = false,
  onFormat,
  onRewrite,
  onInsertFiles,
  onImportNotebook,
  onPickImages,
  onPickNotebook,
  onOpenOutline,
  onCursorChange,
  insertOpen = false,
  onInsertOpenChange,
}) {
  const localInput = useRef(null)
  const insertTrigger = useRef(null)
  const input = inputRef || localInput
  const [dragging, setDragging] = useState(false)
  const [caretTop, setCaretTop] = useState(-6)
  const plain = form.content_format === 'plain'
  const inkedLines = useMemo(() => (plain ? [] : inkLines(form.body)), [form.body, plain])
  const mediaLabels = useMemo(() => new Map(media.map((item) => [Number(item.id), item.caption || item.alt_text || undefined])), [media])

  function syncCaretTop() {
    const textarea = input.current
    if (!textarea) return
    const pos = textarea.selectionStart ?? 0
    onCursorChange?.(pos)
    const measured = measureTextareaRange(textarea, pos)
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
    setDragging(false)
  }

  function drop(event) {
    if (!event.dataTransfer?.files?.length) return
    event.preventDefault()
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
      <div className="editor-source-head">
        <label htmlFor="studio-source" id="studio-source-label">
          {plain ? '纯文本正文' : '正文'}
        </label>
        <button type="button" className="editor-text-btn" onClick={onOpenOutline}>
          大纲 <StudioEditorMark name="upRight" />
        </button>
      </div>

      {plain && (
        <div className="canvas-plain-bar">
          <span className="ps-muted">当前为旧版纯文本格式</span>
          <button
            type="button"
            className="editor-text-btn"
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
              ref={insertTrigger}
              type="button"
              className="editor-icon-btn editor-gutter-trigger"
              data-qa="quick-insert"
              aria-label="在当前行插入内容或区块"
              aria-expanded={insertOpen}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => {
                syncCaretTop()
                onInsertOpenChange?.(!insertOpen)
              }}
            >
              <StudioEditorMark name="plus" />
            </button>
            <QuickInsertPopover
              open={insertOpen}
              onClose={() => onInsertOpenChange?.(false)}
              triggerRef={insertTrigger}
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
            <InkLayer lines={inkedLines} mediaLabels={mediaLabels} />
          )}
          <textarea
            ref={input}
            id="studio-source"
            className="canvas-body-input"
            value={form.body}
            placeholder="从第一句话写起"
            spellCheck={false}
            autoCapitalize="none"
            onFocus={syncCaretTop}
            onClick={syncCaretTop}
            onChange={(event) => {
              edit({ body: event.target.value })
              requestAnimationFrame(syncCaretTop)
            }}
            onKeyUp={syncCaretTop}
            onKeyDown={(event) => {
              if (plain) return
              const native = event.nativeEvent
              if (event.key === 'Enter') {
                // 输入法选词时的回车不算换行。
                if (native.isComposing || native.keyCode === 229 || event.shiftKey || event.altKey || event.metaKey || event.ctrlKey) return
                if (onRewrite?.(continueMarkdownBlock)) event.preventDefault()
                return
              }
              const action = markdownShortcut(native)
              if (!action) return
              event.preventDefault()
              onFormat?.(action)
            }}
            onPaste={(event) => {
              if (plain) return
              const clipboard = event.clipboardData
              const images = [...clipboard.files].filter((file) => file.type.startsWith('image/'))
              if (images.length) {
                event.preventDefault()
                void onInsertFiles?.(images)
                return
              }
              const pasted = { text: clipboard.getData('text/plain'), html: clipboard.getData('text/html') }
              const rewritten = onRewrite?.((value, start, end) => pasteIntoMarkdown(value, start, end, pasted, htmlToMarkdown))
              if (rewritten) event.preventDefault()
            }}
          />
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

    </section>
  )
}
