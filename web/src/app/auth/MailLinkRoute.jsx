import { useLayoutEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'

export function MailLinkRoute({ Page, ...props }) {
  const location = useLocation()
  const lastLocation = useRef(null)
  const [link, setLink] = useState(null)

  useLayoutEffect(() => {
    // React StrictMode 会二次执行 layout effect，同一 location 只提取一次，避免清除 hash 后丢失内存里的令牌。
    if (location === lastLocation.current) return
    lastLocation.current = location

    const url = new URL(window.location.href)
    const token = new URLSearchParams(url.hash.slice(1)).get('token')?.trim() || ''
    if (url.hash || url.searchParams.has('token')) {
      url.hash = ''
      if (url.searchParams.has('token')) url.searchParams.delete('token')
      window.history.replaceState(window.history.state, '', url.href)
    }
    setLink((previous) => ({ token, id: (previous?.id ?? 0) + 1 }))
  }, [location])

  if (!link) return null

  function discardToken() {
    setLink((current) => current?.id === link.id ? { ...current, token: '' } : current)
  }

  return <Page key={link.id} token={link.token} discardToken={discardToken} {...props} />
}
