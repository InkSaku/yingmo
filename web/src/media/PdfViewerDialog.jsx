import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { cycleDialogFocus } from '../app/dialogFocus.js'
import { fileSizeLabel } from '../content/ContentFile.jsx'
import { useImage } from '../data/useImage.js'
import { useStudioFiles } from '../data/useStudioFiles.js'
import '../styles/pdf-viewer.css'

function pad2(number) {
  return String(number).padStart(2, '0')
}

// 纸面排多宽。第一页还没画出来时先按它把纸摆好，画好了原地换上。
function sheetWidth(stageWidth, landscape, zoomed) {
  return Math.max(240, Math.min(stageWidth, zoomed ? 1160 : landscape ? 940 : 680))
}

function PageThumb({ doc, pageNumber, ratio, active, stripRef, onSelect }) {
  const buttonRef = useRef(null)
  const canvasRef = useRef(null)
  const [visible, setVisible] = useState(false)
  const [rendered, setRendered] = useState(false)

  useEffect(() => {
    const node = buttonRef.current
    if (!node || visible) return
    if (typeof IntersectionObserver === 'undefined') {
      const frame = requestAnimationFrame(() => setVisible(true))
      return () => cancelAnimationFrame(frame)
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true)
          observer.disconnect()
        }
      },
      { root: stripRef.current, rootMargin: '160px' },
    )
    observer.observe(node)
    return () => observer.disconnect()
  }, [stripRef, visible])

  useEffect(() => {
    if (!visible || !doc || rendered) return
    let activeTask = null
    let cancelled = false

    async function draw() {
      try {
        const page = await doc.getPage(pageNumber)
        if (cancelled) return
        const base = page.getViewport({ scale: 1 })
        const targetHeight = 52
        const dpr = Math.min(window.devicePixelRatio || 1, 2)
        const scale = (targetHeight / base.height) * dpr
        const viewport = page.getViewport({ scale })
        const canvas = canvasRef.current
        if (!canvas || cancelled) return
        canvas.width = Math.max(1, Math.round(viewport.width))
        canvas.height = Math.max(1, Math.round(viewport.height))
        canvas.style.width = `${Math.round(viewport.width / dpr)}px`
        canvas.style.height = `${Math.round(viewport.height / dpr)}px`
        const context = canvas.getContext('2d', { alpha: false })
        context.fillStyle = '#FFFFFF'
        context.fillRect(0, 0, canvas.width, canvas.height)
        activeTask = page.render({ canvasContext: context, viewport })
        await activeTask.promise
        if (!cancelled) setRendered(true)
      } catch {
        // 缩略图渲染被取消或失败时安静保留空白纸样占位。
      }
    }

    draw()
    return () => {
      cancelled = true
      try { activeTask?.cancel() } catch { /* ignore */ }
    }
  }, [doc, pageNumber, visible, rendered])

  useEffect(() => {
    if (!active || !buttonRef.current) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    buttonRef.current.scrollIntoView({ inline: 'center', block: 'nearest', behavior: reduced ? 'instant' : 'smooth' })
  }, [active])

  return (
    <button
      ref={buttonRef}
      type="button"
      className="pdf-viewer-thumb"
      aria-current={active ? 'page' : undefined}
      aria-label={`第 ${pageNumber} 页`}
      disabled={!doc}
      onClick={() => onSelect(pageNumber)}
    >
      <span className="pdf-viewer-thumb-sheet latent latent--page" data-ready={rendered || undefined} style={rendered ? undefined : { aspectRatio: ratio }}>
        <canvas ref={canvasRef} hidden={!rendered} data-fresh={rendered ? '' : undefined} />
      </span>
      <span>{pad2(pageNumber)}</span>
    </button>
  )
}

export default function PdfViewerDialog({ file, session, authenticated, onRetry, onClose }) {
  const closeRef = useRef(null)
  const canvasRef = useRef(null)
  const stageRef = useRef(null)
  const stripRef = useRef(null)
  const swipeStart = useRef(null)

  const [docState, setDocState] = useState({ status: 'loading', doc: null, numPages: file.page_count || 0, error: '' })
  const [pageNumber, setPageNumber] = useState(1)
  const [zoomed, setZoomed] = useState(false)
  const [rendering, setRendering] = useState(false)
  const [drawn, setDrawn] = useState(false)
  const [pageError, setPageError] = useState('')
  const { notice, openFile, dismiss } = useStudioFiles()
  const [stageWidth, setStageWidth] = useState(() => (typeof window === 'undefined' ? 800 : window.innerWidth))

  const title = file.preview_title || file.filename
  const size = fileSizeLabel(file.byte_size)
  const totalPages = docState.numPages || file.page_count || 0
  const ready = docState.status === 'ready'

  // 卡片上那张首页缩略图已经在手边，先印在纸上等正页。
  const cover = file.thumbnail
  const coverImage = useImage((authenticated && file.manage_thumbnail_path) || cover?.path || null)
  const coverRatio = cover?.width && cover?.height ? cover.width / cover.height : 1 / Math.SQRT2

  // 锁定背景滚动并聚焦关闭入口
  useEffect(() => {
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    closeRef.current?.focus({ preventScroll: true })
    return () => {
      document.body.style.overflow = previousOverflow
    }
  }, [])

  // 监听主画布宽度变化以便响应式重绘
  useLayoutEffect(() => {
    const stage = stageRef.current
    if (!stage) return
    const measure = () => {
      const padding = window.innerWidth <= 520 ? 28 : 64
      setStageWidth(Math.max(260, stage.clientWidth - padding))
    }
    measure()
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure)
      return () => window.removeEventListener('resize', measure)
    }
    let timer = null
    const observer = new ResizeObserver(() => {
      window.clearTimeout(timer)
      timer = window.setTimeout(measure, 110)
    })
    observer.observe(stage)
    return () => {
      window.clearTimeout(timer)
      observer.disconnect()
    }
  }, [])

  // 下载与启动阅读器从点开那一刻就开始了，这里只等结果
  useEffect(() => {
    let current = true
    session.pdf.then((pdf) => {
      if (current && pdf) setDocState({ status: 'ready', doc: pdf, numPages: pdf.numPages, error: '' })
    }, (error) => {
      if (!current || error?.code === 'REQUEST_ABORTED') return
      const message = error?.status === 404
        ? '这份文件当前无法读取，可能已被撤回或移除。'
        : (error?.name === 'ApiError' ? error.message : 'PDF 暂时无法在页内渲染，可以直接新标签打开或下载。')
      setDocState({ status: 'error', doc: null, numPages: 0, error: message })
    })
    return () => { current = false }
  }, [session])

  // 渲染当前页到高清 Canvas，快速切页时立即取消前一次未完成绘制
  useEffect(() => {
    const doc = docState.doc
    if (!doc || !canvasRef.current) return
    let cancelled = false
    let renderTask = null

    async function drawPage() {
      setRendering(true)
      setPageError('')
      try {
        const page = await doc.getPage(pageNumber)
        if (cancelled) return
        const base = page.getViewport({ scale: 1 })
        const cssWidth = sheetWidth(stageWidth, base.width > base.height * 1.05, zoomed)
        const dpr = Math.min(window.devicePixelRatio || 1, 2)
        const scale = (cssWidth / base.width) * dpr
        const viewport = page.getViewport({ scale })
        const canvas = canvasRef.current
        if (!canvas || cancelled) return

        // 先画到离屏缓冲，就绪后再一次性换到屏幕，翻页零白闪。
        const offscreen = document.createElement('canvas')
        offscreen.width = Math.max(1, Math.round(viewport.width))
        offscreen.height = Math.max(1, Math.round(viewport.height))
        const offCtx = offscreen.getContext('2d', { alpha: false })
        offCtx.fillStyle = '#FFFFFF'
        offCtx.fillRect(0, 0, offscreen.width, offscreen.height)

        renderTask = page.render({ canvasContext: offCtx, viewport })
        await renderTask.promise
        if (cancelled) return

        canvas.width = offscreen.width
        canvas.height = offscreen.height
        canvas.style.width = `${Math.round(offscreen.width / dpr)}px`
        canvas.style.height = `${Math.round(offscreen.height / dpr)}px`
        const context = canvas.getContext('2d', { alpha: false })
        context.drawImage(offscreen, 0, 0)
        setDrawn(true)
        setRendering(false)
      } catch (error) {
        if (cancelled || error?.name === 'RenderingCancelledException') return
        setDrawn(true)
        setRendering(false)
        setPageError('这一页暂时渲染不出来，可切页或新标签打开查看。')
      }
    }

    drawPage()
    return () => {
      cancelled = true
      try { renderTask?.cancel() } catch { /* ignore */ }
    }
  }, [docState.doc, pageNumber, zoomed, stageWidth])

  // 键盘导航与 Esc 关闭
  useEffect(() => {
    function onKeyDown(event) {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
      } else if (!ready) {
        return
      } else if (event.key === 'ArrowLeft' || event.key === 'PageUp') {
        event.preventDefault()
        setPageNumber((current) => Math.max(1, current - 1))
      } else if (event.key === 'ArrowRight' || event.key === 'PageDown') {
        event.preventDefault()
        setPageNumber((current) => (totalPages ? Math.min(totalPages, current + 1) : current))
      } else if (event.key === 'Home') {
        event.preventDefault()
        setPageNumber(1)
      } else if (event.key === 'End' && totalPages) {
        event.preventDefault()
        setPageNumber(totalPages)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose, ready, totalPages])

  function handleDialogKeyDown(event) {
    if (event.key === 'Tab') cycleDialogFocus(event)
  }

  function handleTouchStart(event) {
    if (!ready || zoomed || event.touches.length !== 1) {
      swipeStart.current = null
      return
    }
    swipeStart.current = { x: event.touches[0].clientX, y: event.touches[0].clientY }
  }

  function handleTouchEnd(event) {
    if (!swipeStart.current || zoomed || event.changedTouches.length !== 1) return
    const dx = event.changedTouches[0].clientX - swipeStart.current.x
    const dy = event.changedTouches[0].clientY - swipeStart.current.y
    swipeStart.current = null
    if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.4) return
    if (dx < 0 && totalPages) setPageNumber((current) => Math.min(totalPages, current + 1))
    else if (dx > 0) setPageNumber((current) => Math.max(1, current - 1))
  }

  function retryLoad() {
    setDocState({ status: 'loading', doc: null, numPages: file.page_count || 0, error: '' })
    setDrawn(false)
    onRetry()
  }

  // 页数早就知道，缩略条一开始就排好位置，正页到了纸面不跳。
  const pageNumbers = Array.from({ length: docState.status === 'error' ? 0 : totalPages }, (_, index) => index + 1)

  return createPortal(
    <div
      className="pdf-viewer"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pdf-viewer-title"
      onKeyDown={handleDialogKeyDown}
    >
      <header className="pdf-viewer-bar">
        <div className="pdf-viewer-title" id="pdf-viewer-title">
          <span>{title}</span>
          <small>{file.filename} · {size}</small>
        </div>

        <div className="pdf-viewer-nav">
          <button
            type="button"
            className="pdf-viewer-btn"
            disabled={!ready || pageNumber <= 1}
            onClick={() => setPageNumber((current) => Math.max(1, current - 1))}
            aria-label="上一页"
          >
            ← 上一页
          </button>
          <span className="pdf-viewer-count" aria-live="polite">
            {totalPages > 0 ? (
              <>{pad2(pageNumber)}<span className="pdf-viewer-slash">/</span>{pad2(totalPages)}</>
            ) : '…'}
          </span>
          <button
            type="button"
            className="pdf-viewer-btn"
            disabled={!ready || pageNumber >= totalPages}
            onClick={() => setPageNumber((current) => Math.min(totalPages, current + 1))}
            aria-label="下一页"
          >
            下一页 →
          </button>
        </div>

        <div className="pdf-viewer-actions">
          <button
            type="button"
            className="pdf-viewer-btn"
            disabled={!ready}
            aria-pressed={zoomed}
            onClick={() => setZoomed((current) => !current)}
          >
            {zoomed ? '适宽' : '放大'}
          </button>
          {authenticated ? (
            <>
              <button
                type="button"
                className="pdf-viewer-btn"
                onClick={() => void openFile(file, { newTab: true })}
              >
                <span>新标签</span><span aria-hidden="true">↗</span>
              </button>
              <button
                type="button"
                className="pdf-viewer-btn"
                onClick={() => void openFile(file)}
              >
                <span>下载</span><span aria-hidden="true">↓</span>
              </button>
            </>
          ) : (
            <>
              <a className="pdf-viewer-btn" href={file.path} target="_blank" rel="noopener">
                <span>新标签</span><span aria-hidden="true">↗</span>
              </a>
              <a className="pdf-viewer-btn" href={file.path} download={file.filename}>
                <span>下载</span><span aria-hidden="true">↓</span>
              </a>
            </>
          )}
          <button
            ref={closeRef}
            type="button"
            className="pdf-viewer-btn pdf-viewer-close"
            onClick={onClose}
            aria-label="关闭预览"
          >
            关闭
          </button>
        </div>
        {docState.status !== 'error' && !drawn && <span className="nav-ink" aria-hidden="true" />}
      </header>

      <div
        ref={stageRef}
        className="pdf-viewer-stage"
        onClick={(event) => { if (event.target === event.currentTarget) onClose() }}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        {docState.status === 'loading' && (
          <p className="ps-sr-only" role="status">正在打开 PDF…</p>
        )}
        {docState.status === 'error' && (
          <div className="pdf-viewer-error" role="alert">
            <p>{docState.error}</p>
            <div className="pdf-viewer-error-actions">
              <button type="button" className="pdf-viewer-btn" onClick={retryLoad}>重试</button>
              {authenticated ? (
                <button type="button" className="pdf-viewer-btn" onClick={() => void openFile(file, { newTab: true })}>
                  新标签打开 ↗
                </button>
              ) : (
                <a className="pdf-viewer-btn" href={file.path} target="_blank" rel="noopener">新标签打开 ↗</a>
              )}
            </div>
          </div>
        )}
        {docState.status !== 'error' && (
          <div
            className="pdf-viewer-sheet"
            data-rendering={(drawn && rendering) || undefined}
            style={drawn ? undefined : { inlineSize: sheetWidth(stageWidth, coverRatio > 1.05), aspectRatio: coverRatio }}
          >
            <canvas ref={canvasRef} hidden={!drawn} aria-label={`${title} 第 ${pageNumber} 页`} />
            <span className="pdf-viewer-first latent latent--page" data-done={drawn || undefined} data-ready={coverImage?.url ? '' : undefined}
              aria-hidden="true">
              {coverImage?.url && <img src={coverImage.url} alt="" data-fresh={coverImage.cached ? undefined : ''} />}
            </span>
            {pageError && <p className="pdf-viewer-page-error" role="alert">{pageError}</p>}
          </div>
        )}
      </div>

      {notice && (
        <div className="pdf-viewer-notice" data-tone={notice.tone} role={notice.tone === 'error' ? 'alert' : 'status'}>
          <span>{notice.message}</span>
          {notice.tone === 'error' && <button type="button" onClick={dismiss}>关闭</button>}
        </div>
      )}

      {pageNumbers.length > 1 && (
        <nav ref={stripRef} className="pdf-viewer-strip" aria-label="页面缩略目录">
          {pageNumbers.map((number) => (
            <PageThumb
              key={number}
              doc={docState.doc}
              pageNumber={number}
              ratio={coverRatio}
              active={number === pageNumber}
              stripRef={stripRef}
              onSelect={setPageNumber}
            />
          ))}
        </nav>
      )}
    </div>,
    document.body,
  )
}
