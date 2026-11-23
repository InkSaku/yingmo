#!/usr/bin/env node
// Capture the brand film frame by frame from headless Chrome, then encode.
//
// node scripts/film/render.mjs --frames 0:930:30     preview PNGs (start:end:step) into qa-output/brand-film/preview
// node scripts/film/render.mjs --times 0.4,1.2        preview single moments
// node scripts/film/render.mjs --all                  every frame into qa-output/brand-film/frames, plus cues.json
//
// Run prep.py first. Encoding and sound are done by encode.sh.
import { spawn } from 'node:child_process'
import { createReadStream, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { extname, join, normalize, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(fileURLToPath(new URL('../../../', import.meta.url)))
const OUT = join(ROOT, 'qa-output/brand-film')
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const args = process.argv.slice(2)
const opt = (name) => {
  const i = args.indexOf(name)
  return i >= 0 ? args[i + 1] : undefined
}

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.json': 'application/json' }
function serve() {
  const server = createServer((req, res) => {
    const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname))
    const file = join(ROOT, path)
    if (!file.startsWith(ROOT) || !existsSync(file) || statSync(file).isDirectory()) {
      res.writeHead(404)
      res.end()
      return
    }
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] || 'application/octet-stream' })
    createReadStream(file).pipe(res)
  })
  return new Promise((r) => server.listen(0, '127.0.0.1', () => r(server)))
}

async function waitFor(check, message, timeout = 20000) {
  const end = Date.now() + timeout
  while (Date.now() < end) {
    const v = await check()
    if (v) return v
    await sleep(100)
  }
  throw new Error(message)
}

function connect(ws, errors) {
  let id = 0
  const pending = new Map()
  ws.addEventListener('message', (event) => {
    const msg = JSON.parse(event.data)
    if (msg.id && pending.has(msg.id)) {
      const p = pending.get(msg.id)
      pending.delete(msg.id)
      if (msg.error) p.reject(new Error(msg.error.message))
      else p.resolve(msg.result)
    }
    if (msg.method === 'Runtime.exceptionThrown') errors.push(msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text)
    if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') errors.push(msg.params.args.map((a) => a.value ?? a.description).join(' '))
  })
  return (method, params = {}) =>
    new Promise((resolveP, reject) => {
      const rid = ++id
      pending.set(rid, { resolve: resolveP, reject })
      ws.send(JSON.stringify({ id: rid, method, params }))
    })
}

async function main() {
  const server = await serve()
  const port = server.address().port
  const chrome = [process.env.CHROME, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium']
    .find((c) => c && existsSync(c))
  if (!chrome) throw new Error('Chrome not found; set CHROME')
  const profile = mkdtempSync(join(tmpdir(), 'yingmo-film-'))
  const browser = spawn(chrome, ['--headless=new', '--no-first-run', '--no-default-browser-check', '--hide-scrollbars',
    '--disable-background-networking', '--disable-renderer-backgrounding', '--user-data-dir=' + profile, '--remote-debugging-port=0', 'about:blank'], { stdio: 'ignore' })
  const errors = []
  let ws
  try {
    const portFile = join(profile, 'DevToolsActivePort')
    const dport = await waitFor(() => existsSync(portFile) && readFileSync(portFile, 'utf8').split('\n')[0], 'Chrome did not open a debugging port')
    const targets = await (await fetch('http://127.0.0.1:' + dport + '/json/list')).json()
    ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl)
    await new Promise((r, j) => { ws.addEventListener('open', r, { once: true }); ws.addEventListener('error', j, { once: true }) })
    const send = connect(ws, errors)
    const evaluate = async (expression) => {
      const res = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
      if (res.exceptionDetails) throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text)
      return res.result?.value
    }
    await send('Runtime.enable')
    await send('Page.enable')
    await send('Page.navigate', { url: `http://127.0.0.1:${port}/web/scripts/film/film.html` })
    await waitFor(async () => {
      if (errors.length) throw new Error(errors.join('\n'))
      try { return await evaluate('!!(window.film && window.film.ready)') } catch { return false }
    }, 'film did not boot', 60000)
    const info = await evaluate('({ frames: window.film.FRAMES, fps: window.film.FPS, cues: window.film.CUES })')

    let frames = []
    let dir = join(OUT, 'preview')
    if (args.includes('--all')) {
      frames = Array.from({ length: info.frames }, (_, i) => i)
      dir = join(OUT, 'frames')
      writeFileSync(join(OUT, 'cues.json'), JSON.stringify({ fps: info.fps, frames: info.frames, cues: info.cues }))
    } else if (opt('--times')) {
      frames = opt('--times').split(',').map((s) => Math.round(Number(s) * info.fps))
    } else {
      const [a, b, c] = (opt('--frames') || '0:' + info.frames + ':30').split(':').map(Number)
      for (let i = a; i < b; i += c || 1) frames.push(i)
    }
    if (opt('--out')) dir = resolve(opt('--out'))
    mkdirSync(dir, { recursive: true })
    const started = Date.now()
    for (const [n, i] of frames.entries()) {
      const url = await evaluate(`window.film.frame(${i})`)
      writeFileSync(join(dir, String(i).padStart(4, '0') + '.png'), Buffer.from(url.slice(url.indexOf(',') + 1), 'base64'))
      if (errors.length) throw new Error(errors.join('\n'))
      if (n % 30 === 29) process.stdout.write(`  ${n + 1}/${frames.length} frames, ${((Date.now() - started) / (n + 1)).toFixed(0)} ms/frame\n`)
    }
    console.log(`wrote ${frames.length} frames to ${dir}`)
  } finally {
    ws?.close()
    browser.kill()
    server.close()
    await sleep(200)
    rmSync(profile, { recursive: true, force: true, maxRetries: 3 })
  }
}

main().catch((e) => {
  console.error(e.message)
  process.exitCode = 1
})
