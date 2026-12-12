import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { KeyCombo } from './Primitives.jsx'
import { StudioEditorMark } from './StudioEditorMark.jsx'

function groupCommands(items) {
  const groups = []
  const byName = new Map()
  for (const item of items) {
    let list = byName.get(item.group)
    if (!list) {
      list = []
      byName.set(item.group, list)
      groups.push({ name: item.group, items: list })
    }
    list.push(item)
  }
  return groups
}

function PaletteInner({ commands, outline, onJumpHeading, onClose }) {
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const inputRef = useRef(null)
  const itemRefs = useRef(new Map())
  const listboxId = useId()

  useEffect(() => {
    inputRef.current?.focus({ preventScroll: true })
  }, [])

  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase()
    if (!normalized) return commands
    const matches = commands.filter((item) => {
      const haystack = `${item.label} ${item.group} ${item.keywords || ''}`.toLowerCase()
      return haystack.includes(normalized)
    })
    const headings = outline.filter(item => item.text.toLowerCase().includes(normalized))
    return [...matches, ...headings.map(item => ({
      id: item.id,
      group: '跳到文章标题',
      glyph: `H${item.level}`,
      label: item.text,
      note: `第 ${item.lineIndex + 1} 行`,
      run: () => onJumpHeading(item),
    }))]
  }, [commands, query, outline, onJumpHeading])

  const safeIndex = Math.min(activeIndex, Math.max(0, filtered.length - 1))
  const grouped = useMemo(() => groupCommands(filtered), [filtered])
  const indexById = useMemo(() => new Map(filtered.map((item, idx) => [item.id, idx])), [filtered])

  useEffect(() => {
    const activeItem = filtered[safeIndex]
    if (!activeItem) return
    itemRefs.current.get(activeItem.id)?.scrollIntoView({ block: 'nearest' })
  }, [filtered, safeIndex])

  function runItem(item) {
    if (!item || item.disabled) return
    onClose()
    item.run()
  }

  function moveIndex(delta) {
    if (!filtered.length) return
    setActiveIndex((prev) => {
      const current = Math.min(prev, filtered.length - 1)
      return (current + delta + filtered.length) % filtered.length
    })
  }

  function handleKeyDown(event) {
    if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      moveIndex(1)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      moveIndex(-1)
    } else if (event.key === 'Home') {
      event.preventDefault()
      setActiveIndex(0)
    } else if (event.key === 'End') {
      event.preventDefault()
      setActiveIndex(Math.max(0, filtered.length - 1))
    } else if (event.key === 'Enter') {
      const selected = filtered[safeIndex]
      if (!selected) return
      event.preventDefault()
      runItem(selected)
    }
  }

  const activeItem = filtered[safeIndex]

  return (
    <div className="studio-palette-shell">
      <div className="studio-palette-head">
        <span className="studio-palette-mark" aria-hidden="true">⌘K</span>
        <input
          ref={inputRef}
          type="search"
          className="studio-palette-search"
          value={query}
          placeholder="搜索指令或文章内的标题…"
          aria-label="搜索指令或文章内的标题"
          aria-controls={listboxId}
          aria-activedescendant={activeItem ? `${listboxId}-${activeItem.id}` : undefined}
          onChange={(event) => {
            setQuery(event.target.value)
            setActiveIndex(0)
          }}
          onKeyDown={handleKeyDown}
        />
        {query && (
          <button
            type="button"
            className="studio-palette-clear"
            aria-label="清空搜索"
            onClick={() => {
              setQuery('')
              setActiveIndex(0)
              inputRef.current?.focus({ preventScroll: true })
            }}
          >
            <StudioEditorMark name="close" />
          </button>
        )}
        <button type="button" className="studio-palette-esc" onClick={onClose} aria-label="关闭指令面板">
          Esc
        </button>
      </div>

      <div className="studio-palette-list" id={listboxId} role="listbox" aria-label="指令与标题">
        {grouped.length === 0 ? (
          <p className="studio-palette-empty ps-muted">没有匹配的指令或标题。</p>
        ) : (
          grouped.map((group) => (
            <div key={group.name} className="studio-palette-group">
              <div className="studio-palette-group-label">{group.name}</div>
              {group.items.map((item) => {
                const idx = indexById.get(item.id)
                const isSelected = idx === safeIndex
                return (
                  <button
                    key={item.id}
                    ref={(el) => {
                      if (el) itemRefs.current.set(item.id, el)
                      else itemRefs.current.delete(item.id)
                    }}
                    id={`${listboxId}-${item.id}`}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    disabled={item.disabled}
                    className="studio-palette-item"
                    data-active={item.active || undefined}
                    onMouseEnter={() => { if (idx !== undefined) setActiveIndex(idx) }}
                    onClick={() => runItem(item)}
                  >
                    <span className="studio-palette-item-main">
                      {item.mark ? (
                        <span className="studio-palette-plate" aria-hidden="true">
                          <StudioEditorMark name={item.mark} />
                        </span>
                      ) : item.glyph ? (
                        <span
                          className="studio-palette-stamp"
                          data-variant={item.glyphVariant || 'sans'}
                          aria-hidden="true"
                        >
                          {item.glyph}
                        </span>
                      ) : null}
                      <span className="studio-palette-item-label">{item.label}</span>
                      {item.note && <span className="studio-palette-item-note">{item.note}</span>}
                    </span>
                    <KeyCombo keys={item.keys} className="studio-palette-keys" />
                  </button>
                )
              })}
            </div>
          ))
        )}
      </div>

      <div className="studio-palette-foot">
        <span className="studio-palette-foot-hint"><KeyCombo keys={['↑', '↓']} /><span>选择</span></span>
        <span className="studio-palette-foot-hint"><KeyCombo keys={['↵']} /><span>执行</span></span>
        <span className="studio-palette-foot-hint"><KeyCombo keys={['Esc']} /><span>关闭</span></span>
      </div>
    </div>
  )
}

export function StudioCommandPalette({ open, onClose, commands, outline, onJumpHeading }) {
  const dialogRef = useRef(null)

  useLayoutEffect(() => {
    const element = dialogRef.current
    if (!element || !open) return
    const previous = document.activeElement
    if (!element.open) element.showModal()
    return () => {
      if (!element.open) return
      // Chrome 关闭模态框时有时把正文光标重置到篇首。只保护自动回焦的文本框，
      // 格式命令和跳章仍可在下一帧主动选择新位置。
      const range = previous instanceof HTMLTextAreaElement
        ? [previous.selectionStart, previous.selectionEnd, previous.selectionDirection] : null
      element.close()
      if (range && document.activeElement === previous) previous.setSelectionRange(...range)
    }
  }, [open])

  return (
    <dialog
      ref={dialogRef}
      className="studio-palette"
      aria-label="指令面板"
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onClose={(event) => {
        if (open && !event.currentTarget.open) onClose()
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      {open && <PaletteInner commands={commands} outline={outline} onJumpHeading={onJumpHeading} onClose={onClose} />}
    </dialog>
  )
}
