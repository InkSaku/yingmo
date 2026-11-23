// 受保护媒体缓存池：带认证头取图、限制并发数、跨组件共享 Blob URL，退出登录或换人时立即释放。
import { getImage } from '../api/images.js'
import { subscribeSession } from '../api/client.js'

const MAX_CONCURRENT_REQUESTS = 4
const RETAIN_MS = 10 * 60_000
const RETAIN_MAX_BYTES = 64 * 1024 * 1024

const entriesByPath = new Map()
const pathsByUrl = new Map()
const pendingEntries = []
const retainedEntries = new Set()
let retainedBytes = 0
let activeRequests = 0
let cacheGeneration = 0

function abortedError() {
  const error = new Error('Protected image request was aborted.')
  error.code = 'REQUEST_ABORTED'
  return error
}

function startEntry(entry) {
  const generation = cacheGeneration
  activeRequests += 1
  getImage(entry.path, entry.controller.signal)
    .then(({ data }) => {
      if (entry.controller.signal.aborted || generation !== cacheGeneration) throw abortedError()
      entry.size = data.size
      entry.url = URL.createObjectURL(data)
      pathsByUrl.set(entry.url, entry.path)
      entry.resolve(entry.url)
    })
    .catch((error) => {
      if (entriesByPath.get(entry.path) === entry) entriesByPath.delete(entry.path)
      entry.reject(error)
    })
    .finally(() => {
      activeRequests -= 1
      startPendingEntries()
    })
}

function startPendingEntries() {
  while (activeRequests < MAX_CONCURRENT_REQUESTS && pendingEntries.length) {
    startEntry(pendingEntries.shift())
  }
}

function reclaimEntry(entry) {
  if (!retainedEntries.delete(entry)) return
  retainedBytes -= entry.size
  window.clearTimeout(entry.releaseTimer)
  entry.releaseTimer = null
}

function evictEntry(entry) {
  reclaimEntry(entry)
  if (entry.url) {
    URL.revokeObjectURL(entry.url)
    pathsByUrl.delete(entry.url)
  }
  if (entriesByPath.get(entry.path) === entry) entriesByPath.delete(entry.path)
}

function retainEntry(entry) {
  retainedEntries.add(entry)
  retainedBytes += entry.size
  entry.releaseTimer = window.setTimeout(() => evictEntry(entry), RETAIN_MS)
  while (retainedBytes > RETAIN_MAX_BYTES && retainedEntries.size) {
    evictEntry(retainedEntries.values().next().value)
  }
}

function releaseEntry(entry) {
  if (entriesByPath.get(entry.path) !== entry) return
  entry.references = Math.max(0, entry.references - 1)
  if (entry.references) return
  if (entry.url) {
    if (!retainedEntries.has(entry)) retainEntry(entry)
    return
  }
  const index = pendingEntries.indexOf(entry)
  if (index !== -1) pendingEntries.splice(index, 1)
  if (entriesByPath.get(entry.path) === entry) entriesByPath.delete(entry.path)
  entry.controller.abort()
  entry.reject(abortedError())
}

function waitForEntry(entry, signal) {
  if (!signal) return entry.promise
  return new Promise((resolve, reject) => {
    let waiting = true
    const abort = () => {
      if (!waiting) return
      waiting = false
      signal.removeEventListener('abort', abort)
      releaseEntry(entry)
      reject(abortedError())
    }
    signal.addEventListener('abort', abort, { once: true })
    const settle = (complete, result) => {
      if (!waiting) return
      waiting = false
      signal.removeEventListener('abort', abort)
      complete(result)
    }
    entry.promise.then((url) => settle(resolve, url), (error) => settle(reject, error))
  })
}

export function peekImageUrl(path) {
  return path ? entriesByPath.get(path)?.url ?? null : null
}

export function acquireImageUrl(path, { signal } = {}) {
  if (!path) return Promise.resolve(null)
  if (signal?.aborted) return Promise.reject(abortedError())

  let entry = entriesByPath.get(path)
  if (entry) {
    entry.references += 1
    reclaimEntry(entry)
  } else {
    entry = {
      path,
      references: 1,
      releaseTimer: null,
      url: null,
      size: 0,
      controller: new AbortController(),
      promise: null,
    }
    entry.promise = new Promise((resolve, reject) => {
      entry.resolve = resolve
      entry.reject = reject
    })
    entriesByPath.set(path, entry)
    pendingEntries.push(entry)
  }

  const result = waitForEntry(entry, signal)
  startPendingEntries()
  return result
}

export function releaseImageUrl(url) {
  if (!url) return
  const path = pathsByUrl.get(url)
  const entry = path ? entriesByPath.get(path) : null
  if (!entry || entry.url !== url) return
  releaseEntry(entry)
}

export function preloadImage(path) {
  if (!path || entriesByPath.has(path)) return
  void acquireImageUrl(path).then((url) => {
    if (url) releaseImageUrl(url)
  }).catch(() => {})
}

export function revokeAllImages() {
  cacheGeneration += 1
  pendingEntries.length = 0
  entriesByPath.forEach((entry) => {
    window.clearTimeout(entry.releaseTimer)
    entry.controller.abort()
    entry.reject(abortedError())
    if (entry.url) URL.revokeObjectURL(entry.url)
  })
  entriesByPath.clear()
  pathsByUrl.clear()
  retainedEntries.clear()
  retainedBytes = 0
}

let sessionUserId = null
subscribeSession((user) => {
  const nextId = user?.id ?? null
  if (nextId === null || (sessionUserId !== null && nextId !== sessionUserId)) revokeAllImages()
  sessionUserId = nextId
})
