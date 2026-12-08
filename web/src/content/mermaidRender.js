import elkAsset from 'virtual:mermaid-elk-url'
import { layoutRequest } from './mermaidLayout.js'
import libraryAsset from 'mermaid/dist/mermaid.tiny.js?url&no-inline'
import paperStyles from '../styles/mermaid.css?inline'

const FRAME_TIMEOUT = 15_000
const RENDER_TIMEOUT = 30_000
const SMART_RENDER_TIMEOUT = 60_000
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
    }, FRAME_TIMEOUT)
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

function renderInFrame(frame, request, timeout) {
  return new Promise(resolve => {
    const { port1, port2 } = new MessageChannel()
    const timer = setTimeout(() => {
      port1.close()
      resolve(undefined)
    }, timeout)
    port1.onmessage = ({ data }) => {
      clearTimeout(timer)
      port1.close()
      resolve(data)
    }
    // a sandbox without allow-same-origin has an opaque origin
    frame.contentWindow.postMessage(request, '*', [port2])
  })
}

export async function renderMermaid(source) {
  const frame = await (frameReady ??= loadFrame())
  const tokens = getComputedStyle(document.documentElement)
  const palette = PAPER_TOKENS.map(name => `${name}: ${tokens.getPropertyValue(name)};`).join(' ')
  const styles = `:root { ${palette} }\n${paperStyles}`
  const request = layoutRequest(source)
  // Smart layouts download ELK after Mermaid on a fresh reading page.
  const result = await renderInFrame(frame, { ...request, styles }, request.smart ? SMART_RENDER_TIMEOUT : RENDER_TIMEOUT)
  if (result) return result

  // The frame already tries the original layout when it reports an error. A
  // timeout can leave ELK pending, so ask for the original without waiting for it.
  if (result === undefined && request.smart) {
    const fallback = await renderInFrame(frame, { source: request.original, styles }, RENDER_TIMEOUT)
    if (fallback) return { ...fallback, fallback: true }
  }
  throw new Error('Mermaid render failed')
}
