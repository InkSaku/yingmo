import { useEffect, useRef, useState } from 'react'
import { uploadStudioFile, uploadStudioImage } from '../api/studio.js'

// 选用 image/* 让安卓与微信拉起系统相册而非通用文件管理器；实际可上传位图仍由 IMAGE_TYPES 与后端校验。
export const IMAGE_ACCEPT = 'image/*'
const IMAGE_TYPES = new Set([
  'image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif',
  'image/gif', 'image/bmp', 'image/tiff', 'image/avif',
])

// 照片走插图上传（会去掉拍摄地点等信息）；其余文件作为附件（D-179）。
export function isUploadableImage(file) {
  return IMAGE_TYPES.has(file.type) || /\.(?:heic|heif|tiff?|avif)$/i.test(file.name || '')
}

export function coverFileError(files) {
  if (!files.length) return '没有收到图片。请复制图片本身，或拖入图片文件。'
  if (files.length > 1) return '请一次只选一张图片作为题图。'
  const [file] = files
  // 从文件管理器拖入时，浏览器有时只提供文件名。实际格式仍由后端检查。
  if (isUploadableImage(file) || (!file.type && /\.(?:jpe?g|png|webp|gif|bmp)$/i.test(file.name))) return ''
  return '请用支持的图片格式，如 JPG、PNG 或 WebP。'
}

export function coverTransferFiles(transfer) {
  if (transfer.files?.length) return Array.from(transfer.files)
  return Array.from(transfer.items ?? [])
    .filter(item => item.kind === 'file')
    .map(item => item.getAsFile())
    .filter(Boolean)
}

// 仅在触屏上点「粘贴图片」后读取，同一张图片的多种格式只取一种。
export async function readCoverClipboard(clipboard) {
  try {
    const items = await clipboard.read()
    const images = items.filter(item => item.types.some(type => IMAGE_TYPES.has(type)))
    if (!images.length) return { error: '剪贴板中没有可用的图片。' }
    if (images.length > 1) return { error: '请一次只复制一张图片。' }
    const type = images[0].types.find(value => IMAGE_TYPES.has(value))
    const blob = await images[0].getType(type)
    return { file: new File([blob], `题图.${type.slice(6)}`, { type }) }
  } catch {
    return { error: '无法读取剪贴板，请用「上传」选择图片。' }
  }
}

// 字节发完后后端仍需压图或生成缩略图，进度留出一小段收尾空间，不提前拉满。
export function uploadVisualRatio(loadedRatio) {
  if (typeof loadedRatio !== 'number' || !Number.isFinite(loadedRatio)) return null
  const clamped = Math.min(1, Math.max(0, loadedRatio))
  return Math.round((0.04 + clamped * 0.86) * 1000) / 1000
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
        const currentIndex = wave.current.completed + 1
        setProgress({ target: task.target, current: currentIndex, total: wave.current.total, ratio: null })
        try {
          const send = task.target === 'file' ? uploadStudioFile : uploadStudioImage
          const { data } = await send(file, controller.signal, (loaded) => {
            if (controller.signal.aborted || disposed.current) return
            const nextRatio = uploadVisualRatio(loaded)
            setProgress((current) => {
              if (!current || current.target !== task.target || current.current !== currentIndex) return current
              if (current.ratio !== null && nextRatio !== null && Math.abs(current.ratio - nextRatio) < 0.015) return current
              return { ...current, ratio: nextRatio }
            })
          })
          if (!controller.signal.aborted && !disposed.current) {
            images.push(data)
            await task.onUploaded?.(data)
          }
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

  function upload(files, target, onUploaded) {
    if (target === 'cover') {
      const problem = coverFileError(files)
      if (problem) {
        setError(problem)
        return Promise.resolve([])
      }
    }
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
      queue.current.push({ files, target, onUploaded, resolve })
      void drain()
    })
  }

  return { upload, progress, error, setError, clearError: () => setError('') }
}
