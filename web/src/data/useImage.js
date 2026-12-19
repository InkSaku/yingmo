import { useEffect, useState } from 'react'
import { acquireImageUrl, onImageRecovery, peekImageUrl, releaseImageUrl } from '../media/imageCache.js'

export function useImage(path, { urgent = false } = {}) {
  const [loaded, setLoaded] = useState(null)
  const [retryTick, setRetryTick] = useState(0)

  useEffect(() => {
    if (!path) return
    let active = true
    let currentUrl = null
    let stopListening
    const wasCached = Boolean(peekImageUrl(path))
    const controller = new AbortController()

    acquireImageUrl(path, { signal: controller.signal, urgent })
      .then((url) => {
        if (!active) {
          if (url) releaseImageUrl(url)
          return
        }
        currentUrl = url
        setLoaded({ path, url, cached: wasCached })
      })
      .catch((error) => {
        if (active && error?.code !== 'REQUEST_ABORTED') {
          setLoaded({ path, failed: true, cached: false })
          stopListening = onImageRecovery(path, () => setRetryTick(tick => tick + 1))
        }
      })

    const retry = () => {
      if (!currentUrl && !peekImageUrl(path)) setRetryTick((tick) => tick + 1)
    }
    window.addEventListener('online', retry)
    return () => {
      active = false
      window.removeEventListener('online', retry)
      stopListening?.()
      controller.abort()
      if (currentUrl) releaseImageUrl(currentUrl)
    }
  }, [path, retryTick, urgent])

  if (!path) return null
  const cachedUrl = peekImageUrl(path)
  if (cachedUrl) {
    if (loaded?.path === path && loaded.url === cachedUrl) return loaded
    return { path, url: cachedUrl, cached: true }
  }
  return loaded?.path === path ? loaded : null
}
