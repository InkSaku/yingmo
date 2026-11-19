import { useLayoutEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'

export function MailLinkRoute({ Page }) {
  const location = useLocation()
  const lastLocation = useRef(null)
  const [link, setLink] = useState(null)

  useLayoutEffect(() => {
    // Re-running the effect after a Strict Mode remount must keep the token in memory.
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
    setLink((current) => current.id === link.id ? { ...current, token: '' } : current)
  }

  return <Page key={link.id} token={link.token} discardToken={discardToken} />
}
