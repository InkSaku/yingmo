import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useDraftInput } from './useDraftInput.js'
import { htmlToMarkdown } from '../content/htmlToMarkdown.js'
import { continueMarkdownBlock, markdownShortcut, measureTextareaRange, pasteIntoMarkdown } from '../content/markdownEditing.js'
import { inkLines } from '../content/markdownInk.js'
import { isNotebookFile } from '../data/notebookFile.js'
import { revealWritingCaret } from './writingCaret.js'
import { StudioEditorMark } from './StudioEditorMark.jsx'
import { StudioSelectionBubble } from './StudioSelectionBubble.jsx'

export const QUICK_INSERT_ITEMS = [
  { id: 'image', label: '插入图片', media: true },
  { id: 'file', label: '插入文件', media: true },
  { id: 'notebook', label: '导入 .ipynb', media: true },
  { id: 'heading', label: '二级标题', hint: '##' },
  { id: 'bold', label: '加粗', hint: '⌘B' },
  { id: 'italic', label: '斜体', hint: '⌘I' },
  { id: 'quote', label: '引用段落', hint: '>' },
  { id: 'inlineCode', label: '行内代码', glyph: '<>', hint: '`…`', inline: true },
  { id: 'code', label: '代码块', hint: '```' },
  { id: 'inlineMath', label: '行内公式', glyph: 'ƒ', hint: '$…$', inline: true },
  { id: 'math', label: '独立公式', hint: '$$' },
  { id: 'list', label: '无序列表', hint: '- ' },
  { id: 'ordered', label: '有序列表', hint: '1.' },
  { id: 'link', label: '插入链接' },
]

export function QuickInsertPopover({
  open, onClose, triggerRef, placement = 'gutter', busy, onAction,
  label = '插入内容或区块', items = QUICK_INSERT_ITEMS, activeId, multiline,
}) {
  const ref = useRef(null)

  useLayoutEffect(() => {
    if (!open || placement !== 'gutter') return
    const picker = ref.current
    const editor = picker.closest('.article-editor')
    const limit = editor.querySelector('.studio-dock')?.getBoundingClientRect().top ?? window.innerHeight
    const { bottom } = picker.getBoundingClientRect()
    if (bottom > limit - 8) picker.style.top = `${limit - 8 - bottom}px`
  }, [open, placement])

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
          disabled={(busy && item.media) || (multiline && item.inline)}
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

// 仍按整篇识别围栏和公式，只复用着色结果未变的行。分组不产生 DOM，光标测量仍按行号取子元素。
const INK_GROUP_SIZE = 64

function sameLine(a, b) {
  if (a === b) return true
  return a.kind === b.kind && a.block === b.block && a.edge === b.edge && a.level === b.level
    && a.parts.length === b.parts.length
    && a.parts.every((part, i) => part.kind === b.parts[i].kind && part.text === b.parts[i].text)
}

const InkGroup = memo(function InkGroup({ lines, last, mediaLabels, fileLabels }) {
  return lines.map((item, index) => (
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
          const [, type, id] = (item.kind === 'media' && /^\[\[ym-(media|file):(\d+)\]\]$/.exec(part.text)) || []
          const caption = id ? (type === 'file' ? fileLabels : mediaLabels).get(Number(id)) : undefined
          return (
            <span key={partIndex} className="ink" data-ink={part.kind} data-caption={caption}>
              {part.text}
            </span>
          )
        })
        : '\u200b'}
      {/* 文本框里行尾的换行符也占宽度；块末尾补一个，换行位置才一致 */}
      {!last || index < lines.length - 1 ? '\n' : null}
    </div>
  ))
}, (a, b) => a.last === b.last && a.mediaLabels === b.mediaLabels && a.fileLabels === b.fileLabels
  && a.lines.length === b.lines.length && a.lines.every((line, i) => sameLine(line, b.lines[i])))

// 着墨层：每个源码行一个块，块内只改颜色与底色，字位与文本框逐字对齐。
// 末尾多垫一行，和文本框自增长时留出的空行一致。
// 空行要放零宽空格撑出行高；行尾的换行符留在块里，块末尾的换行不会多出空行。
const InkLayer = memo(function InkLayer({ lines, mediaLabels, fileLabels }) {
  const groups = []
  for (let i = 0; i < lines.length; i += INK_GROUP_SIZE) {
    const end = i + INK_GROUP_SIZE
    groups.push(<InkGroup key={i} lines={lines.slice(i, end)} last={end >= lines.length}
      mediaLabels={mediaLabels} fileLabels={fileLabels} />)
  }
  return (
    <div className="canvas-body-mirror canvas-ink-layer" aria-hidden="true">
      {groups}
      <div className="ink-line">{'\u200b'}</div>
    </div>
  )
})

// 只更新行标和左侧加号两个节点的纵坐标，避免修改祖先自定义属性触发整棵着墨层子树样式重算。
function useWritingLine(input, writingFont, plain, lineMarkRef, gutterRef) {
  // 跳章、回焦和排版可能在同一帧内连续发生，统一测量最终的选区。
  const frame = useRef(0)
  const revealPending = useRef(false)
  const lastLine = useRef(null)
  const scheduleLine = useCallback((reveal = false) => {
    if (reveal) revealPending.current = true
    if (frame.current) return
    frame.current = requestAnimationFrame(() => {
      frame.current = 0
      const shouldReveal = revealPending.current
      revealPending.current = false
      const textarea = input.current
      if (!textarea) return
      const tip = textarea.selectionDirection === 'backward' ? textarea.selectionStart : textarea.selectionEnd
      const measured = measureTextareaRange(textarea, tip)
      if (!measured) return
      const center = measured.localTop + measured.height / 2
      const width = textarea.clientWidth
      const previous = lastLine.current
      const rounded = Math.round(center)
      lastLine.current = { width, tip, center, writingFont }
      const cssValue = `${rounded}px`
      lineMarkRef.current?.style.setProperty('--editor-line-center', cssValue)
      gutterRef.current?.style.setProperty('--editor-line-center', cssValue)
      if (shouldReveal) {
        revealWritingCaret(textarea, measured)
      } else if (previous?.tip === tip && (previous.width !== width || previous.writingFont !== writingFont)) {
        revealWritingCaret(textarea, measured, previous.center)
      }
    })
  }, [input, writingFont, lineMarkRef, gutterRef])

  useLayoutEffect(() => {
    const textarea = input.current
    const align = () => scheduleLine()
    let width
    const observer = new ResizeObserver(([entry]) => {
      if (entry.contentRect.width === width) return
      width = entry.contentRect.width
      align()
    })
    observer.observe(textarea)
    // 跳章、从预览定位和格式命令会在 focus 之后再 setSelectionRange。
    textarea.addEventListener('select', align)
    document.fonts.addEventListener('loadingdone', align)
    align()
    return () => {
      observer.disconnect()
      textarea.removeEventListener('select', align)
      document.fonts.removeEventListener('loadingdone', align)
      cancelAnimationFrame(frame.current)
      frame.current = 0
    }
  }, [input, plain, scheduleLine])

  return { scheduleLine }
}

const NO_FILES = []

export function StudioSource({
  form,
  edit,
  media,
  files = NO_FILES,
  inputRef,
  writingFont = 'serif',
  busy = false,
  onFormat,
  onRewrite,
  onInsertFiles,
  onImportNotebook,
  onPickImages,
  onPickAttachments,
  onPickNotebook,
  onCursorChange,
  multiline,
  onMultilineChange,
  insertOpen = false,
  onInsertOpenChange,
}) {
  const localInput = useRef(null)
  const insertTrigger = useRef(null)
  const lineMarkRef = useRef(null)
  const gutterRef = useRef(null)
  const inkCache = useRef({ normal: null })
  const input = inputRef || localInput
  const [dragging, setDragging] = useState(false)
  const plain = form.content_format === 'plain'
  const { scheduleLine } = useWritingLine(input, writingFont, plain, lineMarkRef, gutterRef)
  const bodyInput = useDraftInput(form.body, body => edit({ body }), scheduleCaret)
  const body = bodyInput.value
  const inkedLines = useMemo(() => (plain ? [] : inkLines(body, inkCache.current)), [body, plain])
  const mediaLabels = useMemo(() => new Map(media.map((item) => [Number(item.id), item.caption || item.alt_text || undefined])), [media])
  const fileLabels = useMemo(() => new Map(files.map((item) => [Number(item.id), item.filename])), [files])

  function syncCaretTop(reveal = false) {
    onCursorChange?.(input.current.selectionStart)
    scheduleLine(reveal)
  }

  function scheduleCaret() {
    syncCaretTop(true)
  }

  function runQuickAction(actionId) {
    if (actionId === 'image') onPickImages?.()
    else if (actionId === 'file') onPickAttachments?.()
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
      <label className="ps-sr-only" htmlFor="studio-source" id="studio-source-label">
        {plain ? '纯文本正文' : '正文'}
      </label>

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
        <span ref={lineMarkRef} className="editor-line-mark" aria-hidden="true" />
        {!plain && (
          <div ref={gutterRef} className="canvas-gutter-handle">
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
              multiline={multiline}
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
              {`${body || ''}\n\u200b`}
            </div>
          ) : (
            <InkLayer lines={inkedLines} mediaLabels={mediaLabels} fileLabels={fileLabels} />
          )}
          <textarea
            ref={input}
            id="studio-source"
            className="canvas-body-input"
            {...bodyInput}
            placeholder="从第一句话写起"
            spellCheck={false}
            autoCapitalize="none"
            onFocus={() => syncCaretTop()}
            onClick={() => syncCaretTop()}
            onSelect={({ currentTarget }) => {
              const { value, selectionStart, selectionEnd } = currentTarget
              const nl = selectionStart === selectionEnd ? -1 : value.indexOf('\n', selectionStart)
              onMultilineChange(nl !== -1 && nl < selectionEnd)
              scheduleLine()
            }}
            onKeyUp={(event) => {
              if (/^(Arrow(Up|Down|Left|Right)|Home|End|PageUp|PageDown)$/.test(event.key)) scheduleCaret()
            }}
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
              const pastedFiles = [...clipboard.files]
              if (pastedFiles.length) {
                event.preventDefault()
                void onInsertFiles?.(pastedFiles)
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
          <span>松开即可插入图片、文件或导入 .ipynb</span>
        </div>
      )}

      <StudioSelectionBubble
        textareaRef={input}
        disabled={plain}
        onFormat={onFormat}
      />

    </section>
  )
}
