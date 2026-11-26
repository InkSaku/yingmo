import { useEffect, useRef, useState } from 'react'
import { createPeelStickerEngine } from './peelStickerEngine.js'

const STICKERS = [
  { id: 'avatar', label: '头像' },
  { id: 'ink', label: '墨滴' },
  { id: 'nib', label: '笔尖' },
  { id: 'camera', label: '相机' },
]

const FINISHES = [
  { id: 1, label: '素纸' },
  { id: 5, label: '版画网点' },
  { id: 3, label: '棱镜镭射' },
  { id: 4, label: '液态水波' },
  { id: 2, label: '细闪' },
]

function detectDarkTheme() {
  const theme = document.documentElement.dataset.theme
  if (theme === 'dark') return true
  if (theme === 'light') return false
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false
}

export function PeelStickerStage({ avatarSrc }) {
  const stageRef = useRef(null)
  const canvasRef = useRef(null)
  const underlayRef = useRef(null)
  const engineRef = useRef(null)

  const [sticker, setSticker] = useState('avatar')
  const [finish, setFinish] = useState(5)
  const [peeled, setPeeled] = useState(false)

  // 初始化 WebGL 2 引擎、ResizeObserver、离屏暂停与主题同步
  useEffect(() => {
    const stage = stageRef.current
    const canvas = canvasRef.current
    if (!stage || !canvas) return undefined

    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    const engine = createPeelStickerEngine(canvas, {
      initialSticker: 'avatar',
      initialMode: 5,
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

    return () => {
      ro?.disconnect()
      io?.disconnect()
      mo.disconnect()
      mq?.removeEventListener?.('change', syncTheme)
      engine.destroy()
      engineRef.current = null
    }
  }, [])

  // 加载专属头像位图喂给贴纸引擎（同时支持本地打包资产与后端认证 Blob URL）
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

  function handleSelectSticker(next) {
    setSticker(next)
    setPeeled(false)
    engineRef.current?.setSticker(next)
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
    <div className="about-sticker-stage-wrap">
      <div className="about-sticker-stage" ref={stageRef}>
        <div className="about-sticker-underlay" ref={underlayRef} aria-hidden={!peeled}>
          <span className="about-underlay-eyebrow" lang="en">Ex Libris · Yingmo</span>
          <p className="about-underlay-quote">
            拍下来，拆开看，
            <br />
            再老老实实写清楚。
          </p>
          <span className="about-underlay-meta" lang="en">NO. 01 · HANGZHOU · UTC+8</span>
        </div>

        <canvas
          ref={canvasRef}
          className="about-peel-canvas"
          role="img"
          aria-label="可拖拽掀角的映墨模切藏书票贴纸"
        />
      </div>

      <div className="about-sticker-hint-row">
        <p className="about-sticker-hint">拖住边缘掀开看看纸底彩蛋 · 双击定格</p>
        <button
          type="button"
          className="about-peek-btn"
          aria-pressed={peeled}
          onClick={handleTogglePeek}
        >
          {peeled ? '合回贴纸' : '掀开一角'}
        </button>
      </div>

      <div className="about-sticker-controls">
        <div className="wood-seg about-sticker-seg" role="group" aria-label="选择映墨贴纸">
          {STICKERS.map((item) => (
            <button
              key={item.id}
              type="button"
              className="wood-seg-btn"
              aria-pressed={sticker === item.id}
              onClick={() => handleSelectSticker(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="about-finish-strip" role="group" aria-label="选择贴纸表面质感">
          {FINISHES.map((item) => (
            <button
              key={item.id}
              type="button"
              className="about-finish-btn"
              aria-pressed={finish === item.id}
              onClick={() => handleSelectFinish(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
