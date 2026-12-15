import assets from 'virtual:pdfjs-assets'
import { getAttachmentBlob } from '../api/files.js'

let libraryPromise = null

async function loadPdfLibrary() {
  if (!libraryPromise) {
    libraryPromise = import(/* @vite-ignore */ assets.libUrl)
      .then((lib) => {
        if (lib.GlobalWorkerOptions) {
          lib.GlobalWorkerOptions.workerSrc = assets.workerUrl
        }
        return lib
      })
      .catch((error) => {
        libraryPromise = null
        throw error
      })
  }
  return libraryPromise
}

// 一点开就同时下载文件和启动解析用的 Worker，两边都好了就打开（D-187）。用完要 destroy。
export function startPdfSession(file, { authenticated }) {
  const controller = new AbortController()
  const engine = loadPdfLibrary().then((lib) => ({ lib, worker: new lib.PDFWorker() }))
  let task = null

  async function open() {
    const { data } = await getAttachmentBlob(file.path, { authenticated, signal: controller.signal })
    const bytes = new Uint8Array(await data.arrayBuffer())
    const { lib, worker } = await engine
    if (controller.signal.aborted) return null
    // 全程走本地自托管资产，关闭 eval 与 Wasm，兼容严格 script-src 'self' CSP 且完整支持中文字体。
    task = lib.getDocument({
      data: bytes,
      worker,
      cMapUrl: assets.cMapUrl,
      cMapPacked: true,
      standardFontDataUrl: assets.standardFontDataUrl,
      wasmUrl: assets.wasmUrl,
      isEvalSupported: false,
      useWasm: false,
      useSystemFonts: false,
    })
    return task.promise
  }

  const pdf = open()
  // 阅读框还没接手，或者已经关掉时出的错，不在控制台另报。
  pdf.catch(() => {})
  engine.catch(() => {})
  return {
    pdf,
    async destroy() {
      controller.abort()
      try { await task?.destroy() } catch { /* 读到一半关闭时不必再报错。 */ }
      engine.then(({ worker }) => {
        worker.promise.catch(() => {})
        worker.destroy()
      }, () => {})
    },
  }
}
