import { useEffect, useRef, useState } from 'react'

// 剧场二「表面看到 / 拆开记住」交互组件：原地 X 光透视 + 滚动拆开 + 3 处结构批注
const CALLOUTS = [
  {
    id: 'paper',
    num: '01',
    label: '论文',
    tag: '01 · 论文与推导',
    title: '从原始论文与草稿出发',
    body: '把公式背后的假设、边界条件和推了一半卡住的地方记下来，不跳过任何一步「显而易见」。',
    x: '27%',
    y: '56%',
  },
  {
    id: 'network',
    num: '02',
    label: '神经网络',
    tag: '02 · 结构与连线',
    title: '看清黑盒里的每一条通路',
    body: '把多层张量、注意力权重和梯度流向画成能直观理解的结构图，搞懂它为什么在这里生效。',
    x: '68%',
    y: '28%',
  },
  {
    id: 'code',
    num: '03',
    label: '代码',
    tag: '03 · 实现与复现',
    title: '把直觉落成可运行的代码',
    body: '从纸面推导回到编辑器，拆解核心模块的每一行实现、踩过的坑和最终跑通的最小复现。',
    x: '60%',
    y: '86%',
  },
]

export function BlackboxInspector({ closedBox, openedBox }) {
  const rootRef = useRef(null)
  const [phase, setPhase] = useState('closed')
  const [activeId, setActiveId] = useState(null)
  const [hoveredId, setHoveredId] = useState(null)

  useEffect(() => {
    const el = rootRef.current
    if (!el) return undefined
    const onPhase = (event) => {
      const next = event.detail?.phase || 'closed'
      setPhase(next)
      setHoveredId(null)
      if (next === 'closed') setActiveId(null)
    }
    el.addEventListener('ps:xray-phase', onPhase)
    return () => el.removeEventListener('ps:xray-phase', onPhase)
  }, [])

  const isOpen = phase === 'open'
  const shownId = isOpen ? (hoveredId ?? activeId) : null
  const shown = CALLOUTS.find((item) => item.id === shownId) || null

  function toggleCallout(id) {
    setActiveId((prev) => (prev === id ? null : id))
  }

  return (
    <div className="ps-dual blackbox-dual" data-ps-xray="true" ref={rootRef}>
      <div className="dual-photos">
        <div
          className="blackbox-stage"
          data-ps-xray-stage
          data-xray-phase={phase}
          onClick={(e) => {
            if (isOpen && !e.target.closest('button')) setActiveId(null)
          }}
        >
          <div className="blackbox-layer blackbox-outside" data-ps-xray-outside data-illustration="true">
            <img src={closedBox} alt="合上的哑光黑盒带着两枚搭扣和一小块亮蓝铭牌" draggable="false" />
          </div>

          <div className="blackbox-layer blackbox-inside" data-ps-xray-inside data-illustration="true">
            <img src={openedBox} alt="同一个黑盒掀开盒盖、放下前板，露出立体电光蓝神经网络连线、双栏论文草稿页与缩进代码块" draggable="false" />
          </div>

          <div className="blackbox-loupe" data-ps-xray-loupe aria-hidden="true">
            <svg viewBox="0 0 200 200" fill="none" focusable="false">
              <circle cx="100" cy="100" r="97" stroke="#141414" strokeWidth="1.75" />
              <path d="M100 3V13M100 187V197M3 100H13M187 100H197" stroke="#141414" strokeWidth="1.75" strokeLinecap="round" />
              <path d="M168.6 31.4A97 97 0 0 1 197 100" stroke="#0085FC" strokeWidth="2.4" strokeLinecap="round" />
            </svg>
            <span className="blackbox-loupe-tag">X-RAY</span>
          </div>

          <div className="blackbox-pins" data-has-focus={shownId ? 'true' : 'false'}>
            {CALLOUTS.map((item) => {
              const isSelected = shownId === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  className="blackbox-pin"
                  data-callout={item.id}
                  data-active={isSelected ? 'true' : 'false'}
                  aria-pressed={activeId === item.id}
                  aria-label={`${item.num} ${item.label}：${item.title}`}
                  disabled={!isOpen}
                  style={{ left: item.x, top: item.y }}
                  onClick={() => toggleCallout(item.id)}
                  onMouseEnter={() => { if (isOpen) setHoveredId(item.id) }}
                  onMouseLeave={() => setHoveredId((prev) => (prev === item.id ? null : prev))}
                >
                  <span className="blackbox-pin-dot" aria-hidden="true" />
                  <span className="blackbox-pin-num">{item.num}</span>
                  <span className="blackbox-pin-label">{item.label}</span>
                </button>
              )
            })}
          </div>

          <span className="ps-glass-tag blackbox-tag" data-ps-dual="tag-a">01 · 外部黑盒</span>
          <span className="ps-glass-tag blackbox-tag" data-ps-dual="tag-b">02 · 内部结构</span>
        </div>
      </div>

      <div className="ps-dual-copy blackbox-copy" data-ps-dual="copy-a">
        <p className="ps-caption">别人看到的，是一段能跑的代码、一个黑盒模块和一页整理好的笔记。</p>
        <p className="blackbox-hint blackbox-hint--fine">移动光标透视黑盒 · 或继续向下拆开</p>
        <p className="blackbox-hint blackbox-hint--coarse">按住拖动透视黑盒 · 或继续向下拆开</p>
      </div>

      <div className="ps-dual-copy blackbox-copy blackbox-copy--open" data-ps-dual="copy-b">
        <div className="blackbox-readout" aria-live="polite">
          {shown ? (
            <>
              <p className="blackbox-detail-kicker">{shown.tag}</p>
              <h3 className="blackbox-detail-title">{shown.title}</h3>
              <p className="ps-caption">{shown.body}</p>
            </>
          ) : (
            <>
              <p className="blackbox-detail-kicker">02 · 内部拆解</p>
              <p className="ps-caption">自己记住的，是一层层打开黑盒、看清里面的连线和把直觉写出来的过程。</p>
            </>
          )}
        </div>
        <div className="blackbox-chips" role="group" aria-label="黑盒内部部件">
          {CALLOUTS.map((item) => (
            <button
              key={item.id}
              type="button"
              className="blackbox-chip"
              data-callout={item.id}
              data-active={shownId === item.id ? 'true' : 'false'}
              aria-pressed={activeId === item.id}
              disabled={!isOpen}
              onClick={() => toggleCallout(item.id)}
              onMouseEnter={() => { if (isOpen) setHoveredId(item.id) }}
              onMouseLeave={() => setHoveredId((prev) => (prev === item.id ? null : prev))}
            >
              <span>{item.num}</span>
              {item.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
