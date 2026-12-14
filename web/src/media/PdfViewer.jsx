import { createContext, lazy, Suspense, useCallback, useContext, useMemo, useRef, useState } from 'react'

const PdfViewerDialog = lazy(() => import('./PdfViewerDialog.jsx'))
const PdfViewerContext = createContext(null)

export function usePdfViewer() {
  return useContext(PdfViewerContext)
}

export function PdfViewerProvider({ authenticated = false, children }) {
  const [activeFile, setActiveFile] = useState(null)
  const triggerRef = useRef(null)

  const openPdf = useCallback((file, trigger) => {
    if (!file) return
    triggerRef.current = trigger instanceof HTMLElement ? trigger : document.activeElement
    setActiveFile(file)
  }, [])

  const closePdf = useCallback(() => {
    setActiveFile(null)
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
      {activeFile && (
        <Suspense fallback={null}>
          <PdfViewerDialog
            key={activeFile.public_id || activeFile.id}
            file={activeFile}
            authenticated={authenticated}
            onClose={closePdf}
          />
        </Suspense>
      )}
    </PdfViewerContext.Provider>
  )
}
