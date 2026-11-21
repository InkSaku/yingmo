import { useEffect, useState } from 'react'
import { getStudioImage } from '../api/studio.js'

export function useStudioImage(path) {
  const [image, setImage] = useState(null)

  useEffect(() => {
    if (!path) return
    let objectUrl
    let controller
    async function load() {
      if (objectUrl || controller) return
      const request = new AbortController()
      controller = request
      try {
        const { data } = await getStudioImage(path, request.signal)
        if (request.signal.aborted) return
        objectUrl = URL.createObjectURL(data)
        setImage({ path, url: objectUrl })
      } catch {
        if (!request.signal.aborted) setImage({ path, failed: true })
      } finally {
        controller = null
      }
    }
    void load()
    window.addEventListener('online', load)
    return () => {
      window.removeEventListener('online', load)
      controller?.abort()
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [path])

  return image?.path === path ? image : null
}
