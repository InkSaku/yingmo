import { useEffect, useState } from 'react'

// 后台有还没存下的内容时，离开前先问一句。
// 路由（AppRouter）在 window 上处理同页后退。先于它注册，避免页面在询问前就被卸载。
let pending = null

export function guardHistory(event) {
  if (!pending) return
  const delta = pending.index - event.state?.idx
  if (!delta) return
  const message = pending.readMessage()
  if (!message || window.confirm(message)) return
  event.stopImmediatePropagation()
  window.history.go(delta)
}

export function warnBeforeLeaving(message) {
  const readMessage = typeof message === 'function' ? message : () => message
  pending = { index: window.history.state?.idx, readMessage }
  const warn = event => {
    if (readMessage()) event.preventDefault()
  }
  window.addEventListener('beforeunload', warn)
  return () => {
    pending = null
    window.removeEventListener('beforeunload', warn)
  }
}

// 换页的链接散在书眉、菜单和正文里，在捕获阶段一起拦下。返回想去的地址，由页面自己弹窗问（D-195）。
export function useLeaveGuard(active, message) {
  const [destination, setDestination] = useState(null)

  useEffect(() => {
    if (!active) return undefined
    const release = warnBeforeLeaving(message)
    const intercept = event => {
      if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
      const link = event.target.closest?.('a[href]')
      const { origin, pathname } = window.location
      if (!link || (link.target && link.target !== '_self') || link.origin !== origin || link.pathname === pathname) return
      event.preventDefault()
      event.stopPropagation()
      setDestination(link.pathname + link.search + link.hash)
    }
    document.addEventListener('click', intercept, true)
    return () => {
      release()
      document.removeEventListener('click', intercept, true)
      setDestination(null)
    }
  }, [active, message])

  return [destination, () => setDestination(null)]
}
