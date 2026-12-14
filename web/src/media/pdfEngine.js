import assets from 'virtual:pdfjs-assets'

let libraryPromise = null

export async function loadPdfLibrary() {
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

export async function openPdfDocument(bytes) {
  const lib = await loadPdfLibrary()
  // 全程走本地自托管资产，关闭 eval 与 Wasm，兼容严格 script-src 'self' CSP 且完整支持中文字体。
  const task = lib.getDocument({
    data: bytes,
    cMapUrl: assets.cMapUrl,
    cMapPacked: true,
    standardFontDataUrl: assets.standardFontDataUrl,
    wasmUrl: assets.wasmUrl,
    isEvalSupported: false,
    useWasm: false,
    useSystemFonts: false,
  })
  return { task, promise: task.promise }
}
