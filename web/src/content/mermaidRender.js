import elkAsset from 'virtual:mermaid-elk-url'
import { layoutRequest } from './mermaidLayout.js'
import libraryAsset from 'mermaid/dist/mermaid.tiny.js?url&no-inline'
import paperStyles from '../styles/mermaid.css?inline'

const RENDER_TIMEOUT = 15_000
const PAPER_TOKENS = ['--mono-paper', '--mono-elevated', '--mono-ink', '--mono-body', '--mono-muted']
let frameReady

function loadFrame() {
  return new Promise((resolve, reject) => {
    const frame = document.createElement('iframe')
    const url = new URL('/assets/mermaid/renderer.html', location.origin)
    url.searchParams.set('library', libraryAsset)
    url.searchParams.set('elk', elkAsset)
    frame.className = 'content-diagram-renderer'
    frame.setAttribute('sandbox', 'allow-scripts')
    frame.setAttribute('aria-hidden', 'true')
    frame.tabIndex = -1
    frame.src = url.href
    const timer = setTimeout(() => {
      frame.remove()
      reject(new Error('Mermaid renderer did not load'))
    }, RENDER_TIMEOUT)
    frame.addEventListener('load', () => {
      clearTimeout(timer)
      resolve(frame)
    }, { once: true })
    document.body.append(frame)
  }).catch(error => {
    frameReady = undefined
    throw error
  })
}

export async function renderMermaid(source) {
  const frame = await (frameReady ??= loadFrame())
  const tokens = getComputedStyle(document.documentElement)
  const palette = PAPER_TOKENS.map(name => `${name}: ${tokens.getPropertyValue(name)};`).join(' ')
  const styles = `:root { ${palette} }\n${paperStyles}`
  return new Promise((resolve, reject) => {
    const { port1, port2 } = new MessageChannel()
    const timer = setTimeout(() => {
      port1.close()
      reject(new Error('Mermaid render timed out'))
    }, RENDER_TIMEOUT)
    port1.onmessage = ({ data }) => {
      clearTimeout(timer)
      port1.close()
      if (data) resolve(data)
      else reject(new Error('Mermaid render failed'))
    }
    // a sandbox without allow-same-origin has an opaque origin
    frame.contentWindow.postMessage({ ...layoutRequest(source), styles }, '*', [port2])
  })
}
