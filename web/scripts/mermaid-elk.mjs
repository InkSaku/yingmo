import { build } from 'esbuild'
import { fileURLToPath } from 'node:url'

// A sandbox without allow-same-origin cannot import the site's ES modules.
// Serve the layout and its lazy dependencies as one local classic script.
export function mermaidElk() {
  const id = 'virtual:mermaid-elk-url'
  const path = '/assets/mermaid/elk.js'
  let script
  function bundle() {
    return script ??= build({
      stdin: {
        contents: "import layouts from '@mermaid-js/layout-elk'; window.mermaid.registerLayoutLoaders([{...layouts[0], name: 'yingmo-elk'}])",
        resolveDir: fileURLToPath(new URL('../', import.meta.url)),
      },
      alias: { 'elkjs/lib/elk.bundled.js': fileURLToPath(new URL('./mermaid-elk-spacing.mjs', import.meta.url)) },
      bundle: true, minify: true, format: 'iife', write: false,
    }).then(result => result.outputFiles[0].contents)
  }
  return {
    name: 'mermaid-elk',
    resolveId(source) { if (source === id) return '\0' + id },
    async load(source) {
      if (source !== '\0' + id) return
      if (this.environment.mode === 'dev') return `export default ${JSON.stringify(path)}`
      const ref = this.emitFile({ type: 'asset', name: 'mermaid-elk.js', source: await bundle() })
      return `export default import.meta.ROLLUP_FILE_URL_${ref}`
    },
    configureServer(server) {
      server.middlewares.use(path, async (_req, res, next) => {
        try {
          res.setHeader('Content-Type', 'text/javascript')
          res.end(await bundle())
        } catch (error) { next(error) }
      })
    },
  }
}
