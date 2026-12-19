import { createContext, startTransition, useContext, useLayoutEffect, useRef, useState } from 'react'
import { Router, UNSAFE_createBrowserHistory as createBrowserHistory } from 'react-router-dom'

// 这么久还没换上新页面，才算要等；已经取好的页面点下去直接换，不闪提示。
const NOTICE_MS = 100

const Destination = createContext(null)

/** 点了链接、新页面的代码还在路上时，是要去的地址；平时是 null（D-200）。 */
export function useDestination() {
  return useContext(Destination)
}

// 与 BrowserRouter 同样的做法：旧页留到新页面能排出来再换。多记一笔正要去哪，书眉才能立刻有动静。
export function AppRouter({ children }) {
  const [browserHistory] = useState(() => createBrowserHistory({ v5Compat: true }))
  const [shown, setShown] = useState(() => ({ action: browserHistory.action, location: browserHistory.location }))
  const [destination, setDestination] = useState(null)
  const notice = useRef(0)
  const pending = useRef(null)
  // 异步切页期间旧链接还能点。只合并尚未落定的同址 push，后退、替换与不同锚点照常处理。
  const [navigator] = useState(() => ({
    createHref: browserHistory.createHref,
    encodeLocation: browserHistory.encodeLocation,
    go: browserHistory.go,
    replace: browserHistory.replace,
    push(to, state) {
      if (pending.current && browserHistory.createURL(to).href === pending.current) return
      browserHistory.push(to, state)
    },
  }))
  const seen = useRef(new Set())

  useLayoutEffect(() => {
    let later = 0
    const stop = browserHistory.listen((next) => {
      pending.current = next.action === 'PUSH' ? window.location.href : null
      const show = () => startTransition(() => setShown(next))
      window.clearTimeout(later)
      window.clearTimeout(notice.current)
      notice.current = window.setTimeout(() => setDestination(next.location), NOTICE_MS)
      // 浏览器后退时 React 会当场换页，不等代码。刷新过再后退，那一页的代码可能还没到，当场换就是整屏空白；
      // 这次打开后没排出来过的页晚一拍再换，旧页就能留到它到。
      if (next.action === 'POP' && !seen.current.has(next.location.pathname)) later = window.setTimeout(show)
      else show()
    })
    return () => {
      window.clearTimeout(later)
      window.clearTimeout(notice.current)
      stop()
    }
  }, [browserHistory])

  useLayoutEffect(() => {
    if (shown.location.key === browserHistory.location.key) pending.current = null
    seen.current.add(shown.location.pathname)
    window.clearTimeout(notice.current)
    setDestination(null)
  }, [shown, browserHistory])

  return (
    <Destination.Provider value={destination}>
      <Router location={shown.location} navigationType={shown.action} navigator={navigator}>
        {children}
      </Router>
    </Destination.Provider>
  )
}
