import { readdir, readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import path from 'node:path'

const require = createRequire(import.meta.url)

function mimeFor(filePath) {
  if (filePath.endsWith('.js') || filePath.endsWith('.mjs')) return 'text/javascript; charset=utf-8'
  if (filePath.endsWith('.wasm')) return 'application/wasm'
  return 'application/octet-stream'
}

async function listFiles(dir, predicate = () => true) {
  const entries = await readdir(dir, { withFileTypes: true })
  return entries
    .filter((entry) => entry.isFile() && predicate(entry.name))
    .map((entry) => entry.name)
    .sort()
}

// 把 pdfjs-dist 的主模块、Worker、CJK CMap、标准字体与无 Wasm 回退脚本按版本号作为静态资源提供，
// 既不计入 Vite 首屏/页面 JS 包体预算，也完全自托管、无外站 CDN 依赖、满足严格 CSP。
export function pdfViewerAssets() {
  const virtualId = 'virtual:pdfjs-assets'
  const pkgPath = require.resolve('pdfjs-dist/package.json')
  const pkgDir = path.dirname(pkgPath)
  const { version } = require(pkgPath)
  const basePath = `assets/pdfjs-${version}`

  const assets = {
    libUrl: `/${basePath}/pdf.js`,
    workerUrl: `/${basePath}/pdf.worker.js`,
    cMapUrl: `/${basePath}/cmaps/`,
    standardFontDataUrl: `/${basePath}/standard_fonts/`,
    wasmUrl: `/${basePath}/wasm/`,
  }

  function resolveSourceFile(relPath) {
    const clean = relPath.replace(/^\/+/, '')
    if (!clean || clean.includes('..') || clean.includes('\\')) return null
    if (clean === 'pdf.js') return path.join(pkgDir, 'build', 'pdf.min.mjs')
    if (clean === 'pdf.worker.js') return path.join(pkgDir, 'build', 'pdf.worker.min.mjs')
    if (clean.startsWith('cmaps/') && clean.endsWith('.bcmap')) {
      return path.join(pkgDir, clean)
    }
    if (clean.startsWith('standard_fonts/') && !clean.includes('LICENSE')) {
      return path.join(pkgDir, clean)
    }
    if (clean.startsWith('wasm/') && clean.endsWith('.js')) {
      return path.join(pkgDir, clean)
    }
    return null
  }

  return {
    name: 'pdf-viewer-assets',
    resolveId(source) {
      if (source === virtualId) return `\0${virtualId}`
    },
    load(source) {
      if (source === `\0${virtualId}`) {
        return `export default ${JSON.stringify(assets)};`
      }
    },
    configureServer(server) {
      const prefix = `/${basePath}/`
      server.middlewares.use(async (req, res, next) => {
        const urlPath = (req.url || '').split('?')[0]
        if (!urlPath.startsWith(prefix)) return next()
        const rel = urlPath.slice(prefix.length)
        const filePath = resolveSourceFile(rel)
        if (!filePath) return next()
        try {
          const data = await readFile(filePath)
          res.setHeader('Content-Type', mimeFor(rel))
          res.end(data)
        } catch {
          next()
        }
      })
    },
    async generateBundle() {
      const staticPairs = [
        [`${basePath}/pdf.js`, path.join(pkgDir, 'build', 'pdf.min.mjs')],
        [`${basePath}/pdf.worker.js`, path.join(pkgDir, 'build', 'pdf.worker.min.mjs')],
      ]
      const cmapFiles = await listFiles(path.join(pkgDir, 'cmaps'), (name) => name.endsWith('.bcmap'))
      const fontFiles = await listFiles(
        path.join(pkgDir, 'standard_fonts'),
        (name) => !name.startsWith('LICENSE') && !name.endsWith('.txt'),
      )
      const wasmFallbacks = await listFiles(
        path.join(pkgDir, 'wasm'),
        (name) => name.endsWith('_nowasm_fallback.js'),
      )

      const allPairs = [
        ...staticPairs,
        ...cmapFiles.map((name) => [`${basePath}/cmaps/${name}`, path.join(pkgDir, 'cmaps', name)]),
        ...fontFiles.map((name) => [`${basePath}/standard_fonts/${name}`, path.join(pkgDir, 'standard_fonts', name)]),
        ...wasmFallbacks.map((name) => [`${basePath}/wasm/${name}`, path.join(pkgDir, 'wasm', name)]),
      ]

      await Promise.all(allPairs.map(async ([fileName, sourcePath]) => {
        this.emitFile({
          type: 'asset',
          fileName,
          source: await readFile(sourcePath),
        })
      }))
    },
  }
}
