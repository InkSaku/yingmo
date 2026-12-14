import { useEffect, useRef, useState } from 'react'
import { uploadStudioFile, uploadStudioImage } from '../api/studio.js'

export const IMAGE_ACCEPT = 'image/jpeg,image/png,image/webp,image/heic,image/heif,image/gif,image/bmp,image/tiff,image/avif,.heic,.heif,.tif,.tiff'
const IMAGE_TYPES = new Set(IMAGE_ACCEPT.split(',').filter((item) => item.startsWith('image/')))

// 照片走插图上传（会去掉拍摄地点等信息）；其余文件作为附件（D-179）。
export function isUploadableImage(file) {
  return IMAGE_TYPES.has(file.type) || /\.(?:heic|heif|tiff?|avif)$/i.test(file.name || '')
}

export function useStudioUpload() {
  const queue = useRef([])
  const active = useRef(null)
  const disposed = useRef(false)
  const wave = useRef({ target: null, completed: 0, total: 0, failures: [] })
  const [progress, setProgress] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    disposed.current = false
    return () => {
      disposed.current = true
      active.current?.abort()
      for (const task of queue.current) task.resolve([])
      queue.current = []
    }
  }, [])

  async function drain() {
    if (active.current) return
    while (queue.current.length && !disposed.current) {
      const task = queue.current.shift()
      const controller = new AbortController()
      active.current = controller
      const images = []
      if (wave.current.target !== task.target) {
        const queuedSameTarget = queue.current
          .filter((item) => item.target === task.target)
          .reduce((sum, item) => sum + item.files.length, 0)
        wave.current = {
          target: task.target,
          completed: 0,
          total: task.files.length + queuedSameTarget,
          failures: wave.current.failures,
        }
      }
      for (const file of task.files) {
        if (controller.signal.aborted || disposed.current) break
        setProgress({ target: task.target, current: wave.current.completed + 1, total: wave.current.total })
        try {
          const send = task.target === 'file' ? uploadStudioFile : uploadStudioImage
          const { data } = await send(file, controller.signal)
          images.push(data)
        } catch (failure) {
          if (!controller.signal.aborted && !disposed.current) {
            wave.current.failures.push(`${file.name || (task.target === 'file' ? '文件' : '图片')} · ${failure.message}`)
          }
        }
        wave.current.completed += 1
      }
      active.current = null
      if (disposed.current || controller.signal.aborted) {
        task.resolve([])
        return
      }
      if (wave.current.failures.length) setError(wave.current.failures.join('\n'))
      task.resolve(images)
    }
    wave.current = { target: null, completed: 0, total: 0, failures: [] }
    if (!disposed.current) setProgress(null)
  }

  function upload(files, target) {
    if (!files.length || disposed.current) return Promise.resolve([])
    const idle = !active.current && !queue.current.length
    if (idle) {
      setError('')
      wave.current = { target, completed: 0, total: files.length, failures: [] }
    } else if (wave.current.target === target) {
      wave.current.total += files.length
      setProgress((current) => current && current.target === target
        ? { ...current, total: wave.current.total }
        : current)
    }
    return new Promise((resolve) => {
      queue.current.push({ files, target, resolve })
      void drain()
    })
  }

  return { upload, progress, error, clearError: () => setError('') }
}
