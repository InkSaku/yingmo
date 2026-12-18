import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import PdfViewerDialog from './PdfViewerDialog.jsx'
import { startPdfSession } from './pdfEngine.js'

const PdfViewerContext = createContext(null)

export function usePdfViewer() {
  return useContext(PdfViewerContext)
}

export function PdfViewerProvider({ authenticated = false, children }) {
  const [active, setActive] = useState(null)
  const triggerRef = useRef(null)

  const openPdf = useCallback((file, trigger) => {
    if (!file) return
    triggerRef.current = trigger instanceof HTMLElement ? trigger : document.activeElement
    setActive({ file, session: startPdfSession(file, { authenticated }) })
  }, [authenticated])

  // 关闭、重试和离开页面时，停掉上一次的下载与 Worker
  const session = active?.session
  useEffect(() => () => { void session?.destroy() }, [session])

  const closePdf = useCallback(() => {
    setActive(null)
    const trigger = triggerRef.current
    triggerRef.current = null
    if (trigger && document.contains(trigger)) {
      requestAnimationFrame(() => trigger.focus({ preventScroll: true }))
    }
  }, [])

  const value = useMemo(() => ({ openPdf, authenticated }), [openPdf, authenticated])

  return (
    <PdfViewerContext.Provider value={value}>
      {children}
      {active && (
        // 阅读框跟着文章一起到，点下去当场打开；PDF.js 和文件仍在点开时才取（D-200）。
        <PdfViewerDialog
          key={active.file.public_id || active.file.id}
          file={active.file}
          session={active.session}
          authenticated={authenticated}
          onRetry={() => openPdf(active.file, triggerRef.current)}
          onClose={closePdf}
        />
      )}
    </PdfViewerContext.Provider>
  )
}
