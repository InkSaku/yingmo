import { useRef, useState } from 'react'
import { MermaidDiagram } from '../content/MermaidDiagram.jsx'
import { flowchartLayout, setLayout } from '../content/mermaidLayout.js'

const MODES = { smart: '智能排线', basis: '平滑曲线', step: '直角折线', linear: '直线' }
const DIRECTIONS = { TD: '从上到下', LR: '从左到右', BT: '从下到上', RL: '从右到左' }
const DENSITIES = { compact: '紧凑', normal: '标准', loose: '宽松' }

function Options({ label, value, choices, onChange, disabled }) {
  return <label>{label}
    <select disabled={disabled} value={value} onChange={event => onChange(event.target.value)}>
      {Object.entries(choices).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
    </select>
  </label>
}

export function StudioDiagram({ source, onApply }) {
  const info = flowchartLayout(source)
  const [draft, setDraft] = useState(undefined)
  const [compare, setCompare] = useState(false)
  const trigger = useRef(null)
  if (!info || !onApply) return <MermaidDiagram source={source} article />
  const open = draft !== undefined
  const smart = { mode: 'smart', direction: info.direction, density: 'normal' }
  const selected = draft || smart
  const candidate = open ? setLayout(source, draft) : source
  const changed = candidate !== source
  function change(patch) {
    setCompare(false)
    setDraft({ ...selected, ...patch })
  }
  function close() {
    setCompare(false)
    setDraft(undefined)
    trigger.current?.focus({ preventScroll: true })
  }

  return <MermaidDiagram source={compare ? source : candidate} article
    controls={({ ready, fallback }) => (
      <div className="studio-diagram-tools" onKeyDown={event => {
        if (open && event.key === 'Escape') {
          event.stopPropagation()
          close()
        }
      }}>
        <button ref={trigger} type="button" aria-expanded={open} className="studio-diagram-trigger"
          onClick={() => open ? close() : setDraft(info.saved || smart)}>
          {info.saved ? '调整排线' : '智能排线'} <span aria-hidden="true">{open ? '−' : '＋'}</span>
        </button>
        {open && <>
          <div className="studio-diagram-options">
            <Options label="连线" value={draft?.mode || ''} choices={draft ? MODES : { '': '原图', ...MODES }}
              onChange={mode => change({ mode })} />
            <Options disabled={!draft} label="方向" value={selected.direction === 'TB' ? 'TD' : selected.direction} choices={DIRECTIONS}
              onChange={direction => change({ direction })} />
            <Options disabled={!draft} label="间距" value={selected.density} choices={DENSITIES}
              onChange={density => change({ density })} />
          </div>
          <div className="studio-diagram-actions">
            <button type="button" onClick={() => { setCompare(false); setDraft(null) }}>恢复默认</button>
            {changed && <button type="button" aria-pressed={compare} onClick={() => setCompare(!compare)}>
              {compare ? '看新图' : '看原图'}
            </button>}
            <button type="button" onClick={close}>取消</button>
            <button type="button" className="lp-btn is-sm" disabled={!changed || compare || !ready || fallback}
              onClick={() => { onApply(draft); close() }}>应用</button>
          </div>
        </>}
        {fallback && <span role="status">本次排线失败，已显示默认布局。</span>}
      </div>
    )} />
}
