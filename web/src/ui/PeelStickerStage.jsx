import { useEffect, useRef, useState } from 'react'
import { FolioMark } from './FolioMark.jsx'
import { createPeelStickerEngine } from './peelStickerEngine.js'

const FACES = [
  { id: 'avatar', label: '头像' },
  { id: 'exlibris', label: '藏书票' },
  { id: 'plate', label: '照片' },
]

const FINISHES = [
  { id: 1, label: '素纸' },
  { id: 2, label: '网点' },
  { id: 3, label: '相纸' },
]

function detectDarkTheme() {
  const theme = document.documentElement.dataset.theme
  if (theme === 'dark') return true
  if (theme === 'light') return false
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false
}

export function PeelStickerStage({ avatarSrc, plateSrc, plateLabel, plateDate }) {
  const stageRef = useRef(null)
  const canvasRef = useRef(null)
  const underlayRef = useRef(null)
  const engineRef = useRef(null)

  const [face, setFace] = useState('avatar')
  const [finish, setFinish] = useState(1)
  const [peeled, setPeeled] = useState(false)

  useEffect(() => {
    const stage = stageRef.current
    const canvas = canvasRef.current
    if (!stage || !canvas) return undefined

    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    const engine = createPeelStickerEngine(canvas, {
      initialFace: 'avatar',
      initialMode: 1,
      initialDark: detectDarkTheme(),
      reducedMotion: reduced,
      onPeelProgress(reveal) {
        const node = underlayRef.current
        if (!node) return
        node.style.opacity = reveal.toFixed(3)
        node.style.transform = `translateY(${((1 - reveal) * 5).toFixed(1)}px)`
      },
      onPinnedChange(nextPinned) {
        setPeeled(nextPinned)
      },
    })
    engineRef.current = engine

    const syncRect = () => {
      const rect = stage.getBoundingClientRect()
      if (rect.width > 0 && rect.height > 0) {
        engine.resize(rect.width, rect.height)
      }
    }
    syncRect()

    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncRect) : null
    ro?.observe(stage)

    const io = typeof IntersectionObserver !== 'undefined'
      ? new IntersectionObserver((entries) => {
        const entry = entries[0]
        if (entry) engine.setVisible(entry.isIntersecting)
      }, { threshold: 0.05 })
      : null
    io?.observe(stage)

    const syncTheme = () => engine.setDark(detectDarkTheme())
    const mo = new MutationObserver(syncTheme)
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)')
    mq?.addEventListener?.('change', syncTheme)

    let fontsAlive = true
    document.fonts?.ready?.then(() => {
      if (fontsAlive) engine.rebuildFonts()
    })

    return () => {
      fontsAlive = false
      ro?.disconnect()
      io?.disconnect()
      mo.disconnect()
      mq?.removeEventListener?.('change', syncTheme)
      engine.destroy()
      engineRef.current = null
    }
  }, [])

  useEffect(() => {
    if (!avatarSrc) {
      engineRef.current?.setAvatarImage(null)
      return undefined
    }
    let alive = true
    const img = new Image()
    img.decoding = 'async'
    img.onload = () => {
      if (alive) engineRef.current?.setAvatarImage(img)
    }
    img.onerror = () => {
      if (alive) engineRef.current?.setAvatarImage(null)
    }
    img.src = avatarSrc
    return () => {
      alive = false
    }
  }, [avatarSrc])

  useEffect(() => {
    if (!plateSrc) {
      engineRef.current?.setPlateAsset({ img: null, label: plateLabel, dateText: plateDate })
      return undefined
    }
    let alive = true
    const img = new Image()
    img.decoding = 'async'
    img.onload = () => {
      if (alive) engineRef.current?.setPlateAsset({ img, label: plateLabel, dateText: plateDate })
    }
    img.onerror = () => {
      if (alive) engineRef.current?.setPlateAsset({ img: null, label: plateLabel, dateText: plateDate })
    }
    img.src = plateSrc
    return () => {
      alive = false
    }
  }, [plateSrc, plateLabel, plateDate])

  function handleSelectFace(next) {
    setFace(next)
    setPeeled(false)
    engineRef.current?.setFace(next)
  }

  function handleSelectFinish(next) {
    setFinish(next)
    engineRef.current?.setMode(next)
  }

  function handleTogglePeek() {
    const nextPinned = engineRef.current?.togglePinned() ?? false
    setPeeled(nextPinned)
  }

  return (
    <div className="about-print-shell">
      <div className="about-print-stage" ref={stageRef}>
        <div className="about-print-underlay" ref={underlayRef} aria-hidden={!peeled}>
          <span className="about-underlay-eyebrow" lang="en">Ex Libris · Yingmo</span>
          <p className="about-underlay-quote">
            想看就看，
            <br />
            不看也没关系。
          </p>
          <span className="about-underlay-meta">
            <span lang="en">NO. 01 · UTC+8</span>
            <FolioMark className="about-underlay-mark" />
          </span>
        </div>

        <canvas
          ref={canvasRef}
          className="about-print-canvas"
          role="img"
          aria-label="可以掀开一角的藏书票"
        />
      </div>

      <p className="about-print-hint">
        <span className="about-hint-fine">拖动边角可以掀开 · 双击固定</span>
        <span className="about-hint-coarse">轻点或横划可以掀开</span>
      </p>

      <div className="about-print-controls" role="group" aria-label="切换样式">
        <div className="about-controls-row">
          <div className="about-control-group" role="group" aria-label="选择票面">
            {FACES.map((item) => (
              <button
                key={item.id}
                type="button"
                className="about-tab-btn"
                aria-pressed={face === item.id}
                onClick={() => handleSelectFace(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>

          <span className="about-control-sep" aria-hidden="true">/</span>

          <div className="about-control-group" role="group" aria-label="选择纸面">
            {FINISHES.map((item) => (
              <button
                key={item.id}
                type="button"
                className="about-tab-btn"
                aria-pressed={finish === item.id}
                onClick={() => handleSelectFinish(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <span className="about-control-sep about-control-sep--mobile-hide" aria-hidden="true">/</span>

        <button
          type="button"
          className="about-peek-btn"
          aria-pressed={peeled}
          onClick={handleTogglePeek}
        >
          {peeled ? '合回相纸' : '掀开一角'}
        </button>
      </div>
    </div>
  )
}
