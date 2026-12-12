// WebKit 可能在整页刷新后仍复用失败的 modulepreload，不再请求该文件。
// 只标记本站加载失败的模块，读者主动重试时才用 HEAD 让浏览器重新校验。
window.addEventListener('error', ({ target }) => {
  if (target instanceof HTMLLinkElement && target.rel === 'modulepreload'
    && new URL(target.href).origin === window.location.origin) {
    target.dataset.preloadFailed = 'true'
  }
}, true)

export async function refreshFailedModules() {
  const failed = document.querySelectorAll('link[rel="modulepreload"][data-preload-failed]')
  if (!failed.length || !AbortSignal.timeout) return
  const signal = AbortSignal.timeout(1500)
  await Promise.allSettled([...failed].map(link => fetch(link.href, {
    method: 'HEAD', cache: 'reload', credentials: 'omit', signal,
  })))
}
