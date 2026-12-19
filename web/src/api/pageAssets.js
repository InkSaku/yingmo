// WebKit 可能在整页刷新后仍复用失败的 modulepreload，不再请求该文件。
// 只标记本站加载失败的模块，读者主动重试时才用 HEAD 让浏览器重新校验。
const failedEntries = new Map()

window.addEventListener('error', ({ target }) => {
  if (target instanceof HTMLLinkElement && target.rel === 'modulepreload'
    && new URL(target.href).origin === window.location.origin) {
    target.dataset.preloadFailed = 'true'
    const url = new URL(target.href)
    const asset = /^\/assets\/([A-Za-z]+Page|StudioLayout)-[\w-]+\.js$/.exec(url.pathname)
    if (asset && target.parentNode === document.head) failedEntries.set(asset[1], url.pathname)
  }
}, true)

// 只在真正进入路由、正常导入仍失败时，用新模块地址读一次同一构建的入口。
// 路径只取自上面记录的本站页面资源，不使用路由参数。加载依赖失败仍交给 PageBoundary。
export async function loadPageModule(name, load) {
  try {
    return await load()
  } catch (error) {
    const path = failedEntries.get(name)
    if (!path || navigator.onLine === false) throw error
    failedEntries.delete(name)
    const src = new URL(path, location.origin)
    src.search = '?retry=1'
    return import(/* @vite-ignore */ src.href)
  }
}

export async function refreshFailedModules() {
  const failed = document.querySelectorAll('link[rel="modulepreload"][data-preload-failed]')
  if (!failed.length || !AbortSignal.timeout) return
  const signal = AbortSignal.timeout(1500)
  await Promise.allSettled([...failed].map(link => fetch(link.href, {
    method: 'HEAD', cache: 'reload', credentials: 'omit', signal,
  })))
}
