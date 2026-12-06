import { useCallback, useEffect, useRef, useState } from 'react'
import { EditorialFilm } from './EditorialFilm.jsx'

// 炭黑夜章（D-049 交互，D-069 版式）：一拍一事。
// 先是标题与一句话，再是一整块暖纸大图：原地 X 光透视黑盒（闭合态光标/触控圆形镜片透视，
// 点击或切标签径向展开，3 枚坐标针联动），首屏的短片钮会把这块原地换成 15.5s 4 幕检片台（EditorialFilm）；
// 最后是读 / 算 / 写三块无框暖纸版画。

const CALLOUTS = [
  {
    id: 'paper',
    num: '01',
    label: '论文草稿',
    tag: '01 · 论文与推导',
    title: '从原始论文与草稿出发',
    body: '把公式背后的假设、边界条件和推了一半卡住的地方记下来，不跳过任何一步「显而易见」。',
    x: '24%',
    y: '34%',
  },
  {
    id: 'network',
    num: '02',
    label: '神经网络通路',
    tag: '02 · 结构与连线',
    title: '看清黑盒里的每一条通路',
    body: '把多层张量、注意力权重和梯度流向画成直观结构图，搞懂它为什么在这里生效。',
    x: '73%',
    y: '28%',
  },
  {
    id: 'code',
    num: '03',
    label: '缩进代码',
    tag: '03 · 实现与复现',
    title: '把直觉落成可运行的代码',
    body: '从纸面推导回到编辑器，拆解核心模块的每一行实现、踩过的坑和最终跑通的最小复现。',
    x: '31%',
    y: '80%',
  },
]

const METHODS = [
  {
    name: '读',
    desc: '论文、源码与老教材，搭梯子一层层往里翻。',
    alt: '木梯搭进翻开的厚书，书页沿着书脊向上叠成阶梯',
  },
  {
    name: '算',
    desc: '把绕在一起的线头理顺成墨轨，写通再重跑。',
    alt: '缠在一起的墨线穿过木梳，从另一侧理成四道平行线',
  },
  {
    name: '写',
    desc: '从一滴墨开始，把直觉与踩过的坑落在纸上。',
    alt: '钢笔垂下的一滴墨连进书脊，铺开成亮蓝的印字书页',
  },
]

const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
const reducedMotion = () =>
  typeof window !== 'undefined' && (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false)

export function HomeDarkroomStage({
  closedBox,
  openedBox,
  filmCover,
  filmVideo,
  trioImages,
  readingLink,
  signedIn,
  filmOpen,
  onCloseFilm,
}) {
  const [phase, setPhase] = useState('closed') // 'closed' | 'open'
  const [activeId, setActiveId] = useState(null)
  const [hoveredId, setHoveredId] = useState(null)

  const stageRef = useRef(null)
  const insideRef = useRef(null)
  const loupeRef = useRef(null)
  const closedTabRef = useRef(null)
  const openTabRef = useRef(null)
  const animRef = useRef({
    phase: 'closed',
    tx: 220,
    ty: 150,
    tr: 0,
    lx: 220,
    ly: 150,
    lr: 0,
    openR: 0,
    targetOpenR: 0,
    raf: 0,
    downX: 0,
    downY: 0,
    dragged: false,
  })

  const isOpen = phase === 'open'
  const shownId = isOpen ? (hoveredId ?? activeId) : null
  const shown = CALLOUTS.find((item) => item.id === shownId) || null

  const applyClipInstant = useCallback((open) => {
    const inside = insideRef.current
    const loupe = loupeRef.current
    if (!inside) return
    inside.style.clipPath = open ? 'none' : 'circle(0px at 50% 54%)'
    inside.style.opacity = open ? '1' : '0'
    if (loupe) loupe.style.opacity = '0'
  }, [])

  const runLoop = useCallback(() => {
    const st = animRef.current
    st.raf = 0
    const stage = stageRef.current
    const inside = insideRef.current
    const loupe = loupeRef.current
    if (!stage || !inside) return

    const rect = stage.getBoundingClientRect()
    const cx = rect.width * 0.5
    const cy = rect.height * 0.54

    st.lx += (st.tx - st.lx) * 0.24
    st.ly += (st.ty - st.ly) * 0.24
    st.lr += (st.tr - st.lr) * 0.22
    st.openR += (st.targetOpenR - st.openR) * 0.16

    const maxR = Math.hypot(rect.width, rect.height) * 0.72
    const opening = st.openR > 1.5
    const settledOpen = st.phase === 'open' && Math.abs(st.targetOpenR - st.openR) < 1.2 && st.openR >= maxR * 0.92

    if (settledOpen) {
      inside.style.opacity = '1'
      inside.style.clipPath = 'none'
      if (loupe) loupe.style.opacity = '0'
      return
    }

    const r = opening ? Math.max(st.openR, st.lr) : st.lr
    const rx = opening ? cx : st.lx
    const ry = opening ? cy : st.ly

    if (r > 0.5) {
      inside.style.opacity = '1'
      inside.style.clipPath = `circle(${r.toFixed(1)}px at ${rx.toFixed(1)}px ${ry.toFixed(1)}px)`
    } else {
      inside.style.opacity = '0'
      inside.style.clipPath = 'circle(0px at 50% 54%)'
    }

    if (loupe) {
      const showLoupe = !opening && st.lr > 2
      loupe.style.opacity = showLoupe ? clamp(st.lr / 34, 0, 1).toFixed(2) : '0'
      if (showLoupe) {
        loupe.style.width = `${(st.lr * 2).toFixed(1)}px`
        loupe.style.height = `${(st.lr * 2).toFixed(1)}px`
        loupe.style.transform = `translate3d(${(st.lx - st.lr).toFixed(1)}px,${(st.ly - st.lr).toFixed(1)}px,0)`
      }
    }

    const moving = Math.abs(st.tr - st.lr) > 0.3
      || Math.abs(st.targetOpenR - st.openR) > 0.6
      || (st.lr > 1 && (Math.abs(st.tx - st.lx) > 0.3 || Math.abs(st.ty - st.ly) > 0.3))
    if (moving) st.raf = requestAnimationFrame(runLoop)
  }, [])

  const kick = useCallback(() => {
    const st = animRef.current
    if (!st.raf) st.raf = requestAnimationFrame(runLoop)
  }, [runLoop])

  const switchPhase = useCallback((next) => {
    const st = animRef.current
    st.phase = next
    setPhase(next)
    setHoveredId(null)
    if (next === 'closed') setActiveId(null)
    if (filmOpen && onCloseFilm) onCloseFilm(false)

    if (reducedMotion()) {
      cancelAnimationFrame(st.raf)
      st.raf = 0
      st.tr = 0
      st.lr = 0
      st.openR = next === 'open' ? 999 : 0
      st.targetOpenR = st.openR
      applyClipInstant(next === 'open')
      return
    }

    const rect = stageRef.current?.getBoundingClientRect()
    const maxR = rect ? Math.hypot(rect.width, rect.height) * 0.72 : 520
    st.targetOpenR = next === 'open' ? maxR : 0
    if (next === 'open') st.tr = 0
    kick()
  }, [applyClipInstant, filmOpen, kick, onCloseFilm])

  useEffect(() => {
    const st = animRef.current
    if (!filmOpen) {
      applyClipInstant(st.phase === 'open')
    }
    return () => {
      cancelAnimationFrame(st.raf)
      st.raf = 0
    }
  }, [applyClipInstant, filmOpen])

  function handlePointerMove(e) {
    const st = animRef.current
    if (e.buttons > 0 || e.pointerType === 'touch') {
      if (Math.hypot(e.clientX - st.downX, e.clientY - st.downY) > 10) st.dragged = true
    }
    if (st.phase === 'open' || reducedMotion()) return
    if (e.pointerType === 'touch' && e.buttons === 0) return
    const rect = stageRef.current?.getBoundingClientRect()
    if (!rect || !rect.width || !rect.height) return
    const x = clamp(e.clientX - rect.left, 0, rect.width)
    const y = clamp(e.clientY - rect.top - (e.pointerType === 'touch' ? 32 : 0), 0, rect.height)
    st.tx = x
    st.ty = y
    st.tr = clamp(rect.width * 0.16, 66, 94)
    if (st.lr < 1) {
      st.lx = x
      st.ly = y
    }
    kick()
  }

  function handlePointerDown(e) {
    const st = animRef.current
    st.downX = e.clientX
    st.downY = e.clientY
    st.dragged = false
    if (e.pointerType === 'touch' && st.phase === 'closed' && !reducedMotion()) {
      handlePointerMove(e)
    }
  }

  function handlePointerClear() {
    const st = animRef.current
    if (st.tr === 0) return
    st.tr = 0
    kick()
  }

  function handleStageToggle() {
    if (animRef.current.dragged) {
      animRef.current.dragged = false
      return
    }
    switchPhase(isOpen ? 'closed' : 'open')
  }

  function handleTabKeyDown(e) {
    let next = null
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      next = isOpen ? 'closed' : 'open'
    } else if (e.key === 'Home') {
      next = 'closed'
    } else if (e.key === 'End') {
      next = 'open'
    }
    if (!next) return
    e.preventDefault()
    switchPhase(next)
    ;(next === 'open' ? openTabRef : closedTabRef).current?.focus()
  }

  return (
    <section className="home-night ps-night home-reveal" id="why" data-home-ink="true" aria-labelledby="home-method-heading">
      <div className="home-wrap">
        <div className="home-night-top">
          <div>
            <h2 id="home-method-heading" className="home-night-heading">
              打开黑盒{'\u2002'}留住过程
            </h2>
            <p className="home-night-sub">同一个问题，两种样子。</p>
          </div>

          <div className="wood-seg home-night-seg" role="tablist" aria-label="黑盒对照视角">
            <button
              ref={closedTabRef}
              id="home-xray-tab-closed"
              type="button"
              role="tab"
              className="wood-seg-btn"
              aria-selected={!filmOpen && !isOpen}
              aria-controls="home-xray-panel"
              tabIndex={!filmOpen && isOpen ? -1 : 0}
              onClick={() => switchPhase('closed')}
              onKeyDown={handleTabKeyDown}
            >
              表面看到
            </button>
            <button
              ref={openTabRef}
              id="home-xray-tab-open"
              type="button"
              role="tab"
              className="wood-seg-btn"
              aria-selected={!filmOpen && isOpen}
              aria-controls="home-xray-panel"
              tabIndex={!filmOpen && isOpen ? 0 : -1}
              onClick={() => switchPhase('open')}
              onKeyDown={handleTabKeyDown}
            >
              拆开记住
            </button>
          </div>
        </div>

        <div className="home-night-grid">
          {/* 左侧：黑盒 X 光透视台 ↔ 15.5s 四幕品牌短片检片台 */}
          <div
            id="home-xray-panel"
            className="home-xray-card"
            role={filmOpen ? undefined : 'tabpanel'}
            aria-labelledby={filmOpen ? undefined : (isOpen ? 'home-xray-tab-open' : 'home-xray-tab-closed')}
          >
            {filmOpen ? (
              <EditorialFilm
                videoSrc={filmVideo}
                spyglassImg={filmCover}
                readingLink={readingLink}
                signedIn={signedIn}
                embedded
                scrollOnOpen
                onCloseFilm={onCloseFilm}
              />
            ) : (
              <>
                <div
                  ref={stageRef}
                  className="home-xray-stage"
                  data-phase={phase}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerLeave={handlePointerClear}
                  onPointerCancel={handlePointerClear}
                  onPointerUp={(e) => { if (e.pointerType !== 'mouse') handlePointerClear() }}
                >
                  <div className="home-xray-layer home-xray-outside">
                    <img
                      src={closedBox}
                      alt="合上的哑光黑盒带着两枚搭扣和一小块亮蓝铭牌"
                      draggable="false"
                    />
                  </div>

                  <div ref={insideRef} className="home-xray-layer home-xray-inside">
                    <img
                      src={openedBox}
                      alt="同一个黑盒掀开盒盖、放下前板，露出立体电光蓝神经网络连线、双栏论文草稿页与缩进代码块"
                      draggable="false"
                    />
                  </div>

                  <button
                    type="button"
                    className="home-xray-stage-toggle"
                    aria-expanded={isOpen}
                    aria-label={isOpen ? '合上黑盒，回到表面看到视角' : '拆开黑盒，查看内部结构与三个拆解点'}
                    onClick={handleStageToggle}
                  />

                  <div ref={loupeRef} className="home-xray-loupe" aria-hidden="true">
                    <svg viewBox="0 0 200 200" fill="none" focusable="false">
                      <circle cx="100" cy="100" r="97" stroke="#141414" strokeWidth="1.9" />
                      <path d="M100 3V14M100 186V197M3 100H14M186 100H197" stroke="#141414" strokeWidth="1.9" strokeLinecap="round" />
                      <path d="M168.6 31.4A97 97 0 0 1 197 100" stroke="#0085FC" strokeWidth="2.8" strokeLinecap="round" />
                    </svg>
                    <span className="home-xray-loupe-tag">透视 · 点击拆开</span>
                  </div>

                  <div className="home-xray-pins">
                    {CALLOUTS.map((item) => {
                      const active = shownId === item.id
                      return (
                        <button
                          key={item.id}
                          type="button"
                          className="home-xray-pin"
                          data-active={active ? 'true' : 'false'}
                          aria-pressed={activeId === item.id}
                          aria-label={`${item.num} ${item.label}：${item.title}`}
                          disabled={!isOpen}
                          tabIndex={isOpen ? 0 : -1}
                          style={{ left: item.x, top: item.y }}
                          onClick={(e) => {
                            e.stopPropagation()
                            setActiveId((prev) => (prev === item.id ? null : item.id))
                          }}
                          onMouseEnter={() => { if (isOpen) setHoveredId(item.id) }}
                          onMouseLeave={() => setHoveredId((prev) => (prev === item.id ? null : prev))}
                          onFocus={() => { if (isOpen) setHoveredId(item.id) }}
                          onBlur={() => setHoveredId((prev) => (prev === item.id ? null : prev))}
                        >
                          <b>{item.num}</b>
                          <span>{item.label}</span>
                        </button>
                      )
                    })}
                  </div>
                </div>

                <div className="home-xray-foot">
                  <div className="home-xray-readout" aria-live="polite">
                    {shown ? (
                      <>
                        <h4>{shown.tag} · {shown.title}</h4>
                        <p>{shown.body}</p>
                      </>
                    ) : isOpen ? (
                      <>
                        <h4>内部结构</h4>
                        <p>自己记住的，是一层层打开黑盒、看清里面的连线，和把直觉写出来的过程。</p>
                      </>
                    ) : (
                      <>
                        <h4>外部黑盒</h4>
                        <p>别人看到的，是一段能跑的代码、一个黑盒模块和一页整理好的笔记。</p>
                      </>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>

          {/* 读 / 算 / 写：三块无框暖纸版画 */}
          <div className="home-triptych">
            {METHODS.map((item, idx) => (
              <article key={item.name} className="home-print-card">
                <div className="home-print-mat">
                  <img src={trioImages[idx]} alt={item.alt} loading="lazy" draggable="false" />
                </div>
                <div className="home-print-body">
                  <h3>{item.name}</h3>
                  <p>{item.desc}</p>
                </div>
              </article>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}
