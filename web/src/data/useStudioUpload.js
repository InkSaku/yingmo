import { useEffect, useRef, useState } from 'react'
import { uploadStudioImage } from '../api/studio.js'

export const IMAGE_ACCEPT = 'image/jpeg,image/png,image/webp,image/heic,image/heif,image/gif,image/bmp,image/tiff,image/avif,.heic,.heif,.tif,.tiff'

export function useStudioUpload() {
  const active = useRef(null)
  const [progress, setProgress] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => () => active.current?.abort(), [])

  async function upload(files, target) {
    if (!files.length || active.current) return []
    const controller = new AbortController()
    active.current = controller
    const images = []
    const failures = []
    setError('')
    try {
      for (const [index, file] of files.entries()) {
        if (controller.signal.aborted) return []
        setProgress({ target, current: index + 1, total: files.length })
        try {
          const { data } = await uploadStudioImage(file, controller.signal)
          images.push(data)
        } catch (failure) {
          failures.push(`${file.name || '图片'} · ${failure.message}`)
        }
      }
      if (controller.signal.aborted) return []
      if (failures.length) setError(failures.join('\n'))
      return images
    } finally {
      active.current = null
      if (!controller.signal.aborted) setProgress(null)
    }
  }

  return { upload, progress, error, clearError: () => setError('') }
}
