import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { createRequestId } from './requestId.js'
import { uploadStudioImage } from '../api/studio.js'
import { completeUpload } from './notePhotos.js'

// 文件只在本次编辑中保留。成功一张就交给草稿，重试和取消只影响对应的文件。
export function useNoteUploads(onPhoto, paused) {
  const [queue, setQueue] = useState([])
  const [completed, setCompleted] = useState(0)
  const sequence = useRef(0)
  // 重试排在当前请求之后，不能中断正在上传的下一张。
  const active = paused ? null : queue.filter(item => !item.error).sort((a, b) => a.turn - b.turn)[0]
  const key = active?.key
  const file = active?.file
  const finish = useEffectEvent((uploadedKey, image) => {
    if (!active || active.key !== uploadedKey) return
    const task = active
    onPhoto(image, task.beforeId)
    setCompleted(count => count + 1)
    setQueue(items => completeUpload(items, task, image.id))
  })

  useEffect(() => {
    // 文件选择器交回照片时，网络错误可能早于 offline 事件。只在恢复联网时补传这一类失败。
    function reconnect() {
      setQueue(items => items.map(item => item.interrupted ? { ...item, interrupted: false, error: '' } : item))
    }
    window.addEventListener('online', reconnect)
    return () => window.removeEventListener('online', reconnect)
  }, [])

  useEffect(() => {
    if (!file || !navigator.onLine) return
    const controller = new AbortController()
    const { signal } = controller
    uploadStudioImage(file, signal).then(({ data }) => {
      if (!signal.aborted) finish(key, data)
    }).catch(error => {
      if (signal.aborted) return
      setQueue(items => items.map(item => item.key === key
        ? { ...item, interrupted: error.code === 'NETWORK_ERROR', error: error.message || '照片没有传上去。', replace: [413, 415, 422].includes(error.status) }
        : item))
    })
    return () => controller.abort()
  }, [file, key])

  function add(files) {
    if (!queue.length) setCompleted(0)
    const tasks = files.map(file => ({ key: createRequestId(), turn: sequence.current++, file, beforeId: null }))
    setQueue(items => [...items, ...tasks])
  }

  function retry(task, file = task.file) {
    const turn = sequence.current++
    setQueue(items => items.map(item => item.key === task.key ? { ...item, file, error: '', interrupted: false, replace: false, turn } : item))
  }

  function replaceAnchor(id, beforeId) {
    if (!queue.length) return
    setQueue(items => items.map(item => item.beforeId === id ? { ...item, beforeId } : item))
  }

  function cancel(task) {
    setQueue(items => items.filter(item => item !== task))
  }

  return {
    queue, active, completed, add, retry, cancel, replaceAnchor,
    clear: () => setQueue([]),
    failed: queue.filter(item => item.error).length,
  }
}
