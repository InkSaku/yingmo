import { useLayoutEffect, useRef, useState } from 'react'
import { StudioEditorMark } from './StudioEditorMark.jsx'
import { revealOutlineItem } from './useOutlineLocation.js'
import { headingAt } from '../data/writingPosition.js'

const TOP = { id: '__top__', text: '篇首', charOffset: 0 }

function chapterNumber(text, index) {
  const number = text.match(/^([0-9]+)[.、]\s+/)?.[1]
  if (text === '目录') return '·'
  return String(number ?? index + 1).padStart(2, '0')
}

export function StudioOutlineRail({ outline, cursorOffset, reading, all, onToggle, onHide, onJump, inert }) {
  const rail = useRef(null)
  const chapters = outline.filter(item => item.level === 2)
  const canCondense = chapters.length > 1 && chapters.length < outline.length
  const condensed = canCondense && !all
  const items = condensed ? chapters : outline
  const writing = headingAt(items, cursorOffset) ?? TOP
  const current = reading === null ? writing : headingAt(items, reading) ?? TOP
  const browsing = current !== writing

  useLayoutEffect(() => {
    const header = rail.current.querySelector('.rail-outline-head')
    revealOutlineItem(rail.current, header.offsetHeight)
  }, [condensed, current.id])

  return (
    <aside ref={rail} className="editor-margin-rail" aria-label="文章大纲" tabIndex={0} inert={inert}>
      <div className="rail-section">
        <div className="rail-section-head rail-outline-head">
          <span className="rail-section-title">文章大纲</span>
          {canCondense && (
            <button type="button" className="rail-mini-action" aria-pressed={all} onClick={onToggle}>
              {all ? '只看章节' : '全部'}
            </button>
          )}
          <button type="button" className="rail-mini-action" aria-label="收起页边栏" title="收起页边栏" onClick={onHide}>
            <StudioEditorMark name="rail" />
          </button>
        </div>
        <ul className="rail-outline-list">
          {[TOP, ...items].map((item, idx) => (
            <li key={item.id}>
              <button
                type="button"
                className={`rail-outline-btn${current === item ? ' is-active' : ''}`}
                data-level={item.level}
                data-writing={writing === item || undefined}
                data-reading={(browsing && current === item) || undefined}
                title={item.text}
                aria-current={current === item ? 'location' : undefined}
                onClick={() => onJump(item)}
              >
                <span className="rail-tick" aria-hidden="true">
                  {item === TOP ? '—' : condensed ? chapterNumber(item.text, idx - 1) : `H${item.level}`}
                </span>
                <span>{condensed ? item.text.replace(/^[0-9]+[.、]\s+/, '') : item.text}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </aside>
  )
}

// H2 是章。章前的标题、独立的一级标题与没有父章的小节都保留原有顺序。
export function StudioDrawerOutline({ outline, offset, onJump }) {
  const current = headingAt(outline, offset) ?? TOP
  const groups = []
  for (const item of [TOP, ...outline]) {
    const parent = groups.at(-1)
    if (item.level > 2 && parent?.heading.level === 2) parent.children.push(item)
    else groups.push({ heading: item, children: [] })
  }
  const [expanded, setExpanded] = useState(() => new Set(groups
    .filter(group => group.heading === current || group.children.includes(current))
    .map(group => group.heading.id)))

  function toggle(id) {
    const next = new Set(expanded)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    setExpanded(next)
  }

  function jump(item) {
    return (
      <button type="button" className="studio-outline-item" data-level={item.level}
        aria-current={current === item ? 'location' : undefined} onClick={() => onJump(item)}>
        <span className="studio-outline-dot" aria-hidden="true" />
        <span className="studio-outline-text">{item.text}</span>
      </button>
    )
  }

  return (
    <ul className="studio-outline-list">
      {groups.map(({ heading, children }) => (
        <li key={heading.id}>
          <div className="editor-chapter">
            {jump(heading)}
            {children.length > 0 && (
              <button type="button" className="editor-chapter-toggle" aria-expanded={expanded.has(heading.id)}
                aria-label={`${expanded.has(heading.id) ? '收起' : '展开'}「${heading.text}」的小节`}
                onClick={() => toggle(heading.id)}>
                <StudioEditorMark name="chevron" />
              </button>
            )}
          </div>
          {children.length > 0 && expanded.has(heading.id) && (
            <ul className="editor-subsections">
              {children.map(item => <li key={item.id}>{jump(item)}</li>)}
            </ul>
          )}
        </li>
      ))}
    </ul>
  )
}
