import { cacheGeneration, peekCached } from './readerCache.js'

// 读者把指针停在文章或随记链接上、用键盘聚焦或手指按下时，先把那一篇取进读者缓存（D-114）。
// 点进去时：刚取回的直接排出来，还在路上的就等它，不再另发一次请求。
const FRESH_MS = 60_000
const inflight = new Map()
const primed = new Map()

// load 收到一个中止信号。返回的函数能撤回这次预取（比如手指按下后其实是在滑动列表）。
export function prefetchInto(key, load) {
  if (navigator.connection?.saveData) return null
  if (peekCached(key) !== undefined || inflight.has(key)) return null
  const generation = cacheGeneration()
  const controller = new AbortController()
  const promise = load(controller.signal).then((data) => {
    if (generation === cacheGeneration()) primed.set(key, Date.now())
    return data
  })
  inflight.set(key, { promise, generation })
  promise.catch(() => {}).finally(() => {
    if (inflight.get(key)?.promise === promise) inflight.delete(key)
  })
  return () => controller.abort()
}

// 页面打开时调用一次：fresh 表示缓存里那份是刚预取回来的；pending 是同一账号下还没回来的预取。
export function claimPrefetch(key) {
  const at = primed.get(key)
  primed.delete(key)
  if (at !== undefined && Date.now() - at < FRESH_MS && peekCached(key) !== undefined) return { fresh: true }
  const entry = inflight.get(key)
  return entry && entry.generation === cacheGeneration() ? { pending: entry.promise } : null
}
