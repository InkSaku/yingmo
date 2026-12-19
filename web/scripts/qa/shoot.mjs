#!/usr/bin/env node
// Adapted from Paper Story's scripts/shoot.mjs (headless Chrome + DevTools, Node 22+).
//
// node scripts/qa/shoot.mjs                  Capture the home and studio matrix.
// node scripts/qa/shoot.mjs path/to/plan.json  Capture custom views or filmstrips.
//
// YINGMO_QA_URL selects the server. Set YINGMO_QA_IDENTIFIER and
// YINGMO_QA_PASSWORD to include the signed-in studio on a loopback server.
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const outputDir = fileURLToPath(new URL('../../../qa-output/b0-web/', import.meta.url))
const studioPath = '/studio'
const identifierInput = 'input[name="identifier"]'
const passwordInput = 'input[name="password"]'
const studioTitle = '.studio-page h1'

function matrixPlan() {
  const viewports = [{ w: 1440, h: 900 }, { w: 390, h: 844, mobile: true }]
  const pages = [
    { name: 'welcome', path: '/', ready: '.home-page main h1' },
    { name: 'studio-login', path: studioPath, ready: identifierInput },
  ]
  if (process.env.YINGMO_QA_IDENTIFIER || process.env.YINGMO_QA_PASSWORD) {
    pages.push({ name: 'studio', path: studioPath, ready: studioTitle, signedIn: true })
  }
  const shots = []
  for (const viewport of viewports) {
    for (const colorScheme of ['light', 'dark']) {
      for (const page of pages) {
        shots.push({
          ...page,
          ...viewport,
          name: [page.name, viewport.w + 'x' + viewport.h, colorScheme].join('-'),
          colorScheme,
          reducedMotion: 'reduce',
        })
      }
    }
  }
  return { url: process.env.YINGMO_QA_URL || 'http://127.0.0.1:5173', outDir: outputDir, checkLayout: true, shots }
}

async function waitFor(check, message, timeout = 10000) {
  const deadline = Date.now() + timeout
  do {
    const result = await check()
    if (result) return result
    await sleep(70)
  } while (Date.now() < deadline)
  throw new Error(message)
}

function connect(ws, errors) {
  let id = 0
  const pending = new Map()
  ws.addEventListener('message', (event) => {
    const { id: responseId, method, params, result, error } = JSON.parse(event.data)
    if (responseId) {
      const request = pending.get(responseId)
      if (!request) return
      pending.delete(responseId)
      if (error) request.reject(new Error(error.message))
      else request.resolve(result)
    }
    if (method === 'Runtime.exceptionThrown') {
      const detail = params.exceptionDetails
      errors.add(detail.exception?.description || detail.text)
    }
    if (method === 'Runtime.consoleAPICalled' && params.type === 'error') {
      errors.add('console.error: ' + params.args.map((arg) => arg.value ?? arg.description).join(' '))
    }
    if (method === 'Log.entryAdded' && params.entry.level === 'error') {
      const entry = params.entry
      errors.add(entry.text + (entry.url ? ' @ ' + entry.url : ''))
    }
  })
  ws.addEventListener('close', () => {
    for (const { reject } of pending.values()) reject(new Error('连接 Chrome 失败'))
    pending.clear()
  })
  return async (method, params = {}) => {
    const requestId = ++id
    let timeout
    try {
      return await new Promise((resolve, reject) => {
        pending.set(requestId, { resolve, reject })
        timeout = setTimeout(() => reject(new Error(method + ' 超时')), 15000)
        ws.send(JSON.stringify({ id: requestId, method, params }))
      })
    } finally {
      clearTimeout(timeout)
      pending.delete(requestId)
    }
  }
}

function evaluateWith(send) {
  return async (expression) => {
    const response = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    if (response.exceptionDetails) {
      throw new Error(response.exceptionDetails.exception?.description || response.exceptionDetails.text)
    }
    return response.result?.value
  }
}

async function navigate(url, send, evaluate) {
  const previous = await evaluate('performance.timeOrigin')
  const navigation = await send('Page.navigate', { url })
  if (navigation.errorText) throw new Error('无法打开 ' + url + '（' + navigation.errorText + '）')
  await waitFor(async () => {
    try {
      const info = await evaluate('({ origin: performance.timeOrigin, ready: document.readyState })')
      return info?.ready === 'complete' && (!navigation.loaderId || info.origin !== previous)
    } catch (error) {
      if (!/context|navigat/i.test(error.message)) throw error
      return false
    }
  }, url + ' 页面加载超时')
  await evaluate('document.documentElement.style.scrollBehavior = "auto"')
}

async function settle(evaluate) {
  await evaluate('document.fonts.ready.then(() => true)')
  await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))')
}

async function waitForView(url, selector, evaluate) {
  await waitFor(() => evaluate(
    'location.origin === ' + JSON.stringify(url.origin)
      + ' && location.pathname === ' + JSON.stringify(url.pathname)
      + ' && Boolean(document.querySelector(' + JSON.stringify(selector) + '))',
  ), url.pathname + ' 页面未就绪，请检查路由与登录状态')
}

async function signIn(url, send, evaluate) {
  const localHost = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
  if (!localHost || !['http:', 'https:'].includes(url.protocol)) {
    throw new Error('作者账号质检仅支持本机 HTTP 地址')
  }
  const { YINGMO_QA_IDENTIFIER: identifier, YINGMO_QA_PASSWORD: password } = process.env
  if (!identifier || !password) throw new Error('请同时提供 YINGMO_QA_IDENTIFIER 和 YINGMO_QA_PASSWORD')
  const studio = new URL(studioPath, url)
  await navigate(studio.href, send, evaluate)
  await waitForView(studio, identifierInput, evaluate)
  for (const [selector, value] of [[identifierInput, identifier], [passwordInput, password]]) {
    await evaluate('document.querySelector(' + JSON.stringify(selector) + ').focus()')
    await send('Input.insertText', { text: value })
  }
  await evaluate('document.querySelector(' + JSON.stringify(passwordInput) + ').form.requestSubmit()')
  await waitForView(studio, studioTitle, evaluate)
}

async function emulate(shot, send) {
  await send('Emulation.setDeviceMetricsOverride', {
    width: shot.w, height: shot.h, deviceScaleFactor: shot.dpr || 1, mobile: Boolean(shot.mobile),
  })
  await send('Emulation.setTouchEmulationEnabled', { enabled: Boolean(shot.mobile) })
  await send('Emulation.setEmulatedMedia', {
    features: [
      { name: 'prefers-color-scheme', value: shot.colorScheme || 'light' },
      { name: 'prefers-reduced-motion', value: shot.reducedMotion || 'no-preference' },
    ],
  })
}

function escapeHtml(input) {
  return String(input).replaceAll('&', '&amp;').replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;').replaceAll('"', '&quot;')
}

async function checkLayout(shot, evaluate, errors) {
  const sizes = await evaluate('({ viewport: innerWidth, doc: document.documentElement.scrollWidth, body: document.body.scrollWidth })')
  if (sizes.viewport !== shot.w || Math.max(sizes.doc, sizes.body) > shot.w) {
    errors.add(shot.name + ' 横向溢出 ' + JSON.stringify(sizes))
  }
  const scheme = await evaluate('getComputedStyle(document.documentElement).colorScheme')
  if (scheme !== shot.colorScheme) errors.add(shot.name + ' 显示主题为 ' + scheme)
}

// 胶片生成后浏览器显示的是本地拼图，尺寸和主题要在拍每一帧原页面时检查。
async function filmstrip(shot, outDir, send, evaluate, layoutErrors) {
  const frameCount = shot.frames ?? 11
  const dir = join(outDir, shot.name + '-frames')
  const selector = JSON.stringify(shot.filmstrip)
  if (!(await evaluate('Boolean(document.querySelector(' + selector + '))'))) {
    throw new Error('找不到剧场 ' + shot.filmstrip)
  }
  mkdirSync(dir, { recursive: true })
  const cells = []
  for (let index = 0; index < frameCount; index += 1) {
    const progress = frameCount === 1 ? 0 : index / (frameCount - 1)
    await evaluate('(() => { const el = document.querySelector(' + selector + '); '
      + 'scrollTo(0, el.getBoundingClientRect().top + scrollY + Math.max(0, el.offsetHeight - innerHeight) * '
      + progress + '); })()')
    await sleep(shot.wait ?? 1100)
    if (layoutErrors) await checkLayout(shot, evaluate, layoutErrors)
    const info = await evaluate('(() => { const el = document.querySelector(' + selector + '); const stage = '
      + 'window.PaperStory?.stages?.().find(item => item.el === el); return stage && { p: stage.p, beat: stage.beat }; })()')
    const { data } = await send('Page.captureScreenshot', { format: 'jpeg', quality: 82 })
    const file = join(dir, String(index).padStart(2, '0') + '.jpg')
    writeFileSync(file, Buffer.from(data, 'base64'))
    const percent = Math.round(progress * 100)
    const live = info ? Math.round(info.p * 100) : percent
    const label = percent + '%' + (info?.beat ? ' · ' + info.beat : '')
      + (Math.abs(live - percent) > 1 ? ' (live ' + live + '%)' : '')
    cells.push('<figure><img src="' + escapeHtml(pathToFileURL(file).href) + '"><figcaption>'
      + escapeHtml(label) + '</figcaption></figure>')
  }
  const cols = shot.cols || (shot.mobile ? 6 : 4)
  const width = shot.cellW || (shot.mobile ? 200 : 420)
  const height = Math.round(width * shot.h / shot.w)
  const rows = Math.ceil(frameCount / cols)
  const sheet = join(outDir, shot.name + '.html')
  writeFileSync(sheet, '<!doctype html><meta charset="utf-8"><style>body{margin:0;padding:16px;background:#1b1b1a;color:#f5f3eb;'
    + 'font:500 13px/1.4 ui-monospace,monospace}h1{font-size:14px;margin:0 0 12px}main{display:grid;grid-template-columns:repeat('
    + cols + ',' + width + 'px);gap:12px}figure{margin:0}img{display:block;width:' + width + 'px;height:' + height + 'px;'
    + 'border-radius:6px}figcaption{margin-top:4px;color:#eab916}</style><h1>' + escapeHtml(shot.name) + '</h1><main>'
    + cells.join('') + '</main>')
  await emulate({ w: 32 + cols * width + (cols - 1) * 12, h: 60 + rows * (height + 26) + (rows - 1) * 12 }, send)
  await navigate(pathToFileURL(sheet).href, send, evaluate)
}

async function takeShots(plan, send, evaluate, errors) {
  let viewKey
  let currentUrl
  for (const shot of plan.shots) {
    const url = new URL(shot.path || shot.url || plan.url, plan.url)
    await emulate(shot, send)
    const nextView = JSON.stringify([shot.w, shot.h, shot.mobile, shot.colorScheme, shot.reducedMotion, shot.dpr])
    if (plan.checkLayout || shot.signedIn) {
      await send('Network.clearBrowserCookies')
    }
    if (shot.signedIn) {
      await signIn(url, send, evaluate)
      // A hard reload exercises real cookie-based session renewal.
      await navigate(url.href, send, evaluate)
    } else if (plan.checkLayout || currentUrl !== url.href || nextView !== viewKey || shot.reload) {
      await navigate(url.href, send, evaluate)
    }
    if (shot.ready) await waitForView(url, shot.ready, evaluate)
    if (shot.filmstrip) {
      await filmstrip(shot, plan.outDir, send, evaluate, plan.checkLayout ? errors : null)
    } else {
      if (shot.sel) {
        await evaluate('(() => { const el = document.querySelector(' + JSON.stringify(shot.sel)
          + '); scrollTo(0, el.getBoundingClientRect().top + scrollY + ' + Number(shot.off ?? 0) + '); })()')
      } else if (shot.y !== undefined) {
        await evaluate('scrollTo(0, ' + Number(shot.y) + ')')
      }
      await sleep(shot.wait ?? (plan.checkLayout ? 0 : 1400))
      if (shot.click) {
        await evaluate('document.querySelector(' + JSON.stringify(shot.click) + ').click()')
        await sleep(shot.clickWait ?? 1200)
      }
    }
    await settle(evaluate)
    if (plan.checkLayout && !shot.filmstrip) await checkLayout(shot, evaluate, errors)
    if (shot.js) console.log(shot.name, await evaluate(shot.js))
    const { data } = await send('Page.captureScreenshot', { format: 'png' })
    const file = join(plan.outDir, shot.name + '.png')
    writeFileSync(file, Buffer.from(data, 'base64'))
    console.log(file)
    viewKey = nextView
    currentUrl = shot.filmstrip ? undefined : url.href
  }
}

async function run() {
  const plan = process.argv[2] ? JSON.parse(readFileSync(process.argv[2], 'utf8')) : matrixPlan()
  const chromePath = [
    process.env.CHROME,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  ].find((candidate) => candidate && existsSync(candidate))
  if (!chromePath) throw new Error('找不到 Chrome，请通过 CHROME 指定浏览器路径')
  mkdirSync(plan.outDir, { recursive: true })
  const profile = mkdtempSync(join(tmpdir(), 'yingmo-qa-'))
  const browser = spawn(chromePath, [
    '--headless=new', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
    '--disable-background-networking', '--disable-component-update',
    '--allow-file-access-from-files', '--user-data-dir=' + profile, '--remote-debugging-port=0', 'about:blank',
  ], { stdio: 'ignore' })
  const closed = new Promise((resolve) => browser.once('close', resolve))
  let launchError
  browser.once('error', (error) => { launchError = error })
  let ws
  try {
    const portFile = join(profile, 'DevToolsActivePort')
    const port = await waitFor(() => {
      if (launchError) throw launchError
      if (browser.exitCode !== null) throw new Error('Chrome 提前退出')
      return existsSync(portFile) && readFileSync(portFile, 'utf8').split('\n')[0]
    }, 'Chrome 未开启调试端口')
    const targets = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json()
    ws = new WebSocket(targets.find((target) => target.type === 'page').webSocketDebuggerUrl)
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve, { once: true })
      ws.addEventListener('error', () => reject(new Error('Chrome 调试连接失败')), { once: true })
    })
    const errors = new Set()
    const send = connect(ws, errors)
    const evaluate = evaluateWith(send)
    for (const domain of ['Page', 'Runtime', 'Log', 'Network']) await send(domain + '.enable')
    await takeShots(plan, send, evaluate, errors)
    if (errors.size) throw new Error([...errors].join('\n'))
    console.log('页面控制台与布局检查通过')
  } finally {
    ws?.close()
    browser.kill()
    await closed
    rmSync(profile, { recursive: true, force: true, maxRetries: 3 })
  }
}

run().catch((error) => {
  console.error(error.message)
  process.exitCode = 1
})
