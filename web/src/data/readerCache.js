import { subscribeSession } from '../api/client.js'

// 读过的列表与文章在这次打开的页面里留一份：回来时先显示，再到后台取最新的。
// 只放在内存里，换账号或退出登录就清空，不留给下一个人（D-040）。
const LIMIT = 24
const entries = new Map()
let ownerId = null
let generation = 0

subscribeSession((user) => {
  const next = user?.id ?? null
  if (next === ownerId) return
  ownerId = next
  generation += 1
  entries.clear()
})

// 请求开始时记下当前一代，写回时对不上就丢掉，避免旧账号的响应落进新账号的缓存。
export function cacheGeneration() {
  return generation
}

export function peekCached(key) {
  return entries.get(key)
}

export function writeCached(key, value, since = generation) {
  if (since !== generation) return
  entries.delete(key)
  entries.set(key, value)
  while (entries.size > LIMIT) entries.delete(entries.keys().next().value)
}

export function sameContent(left, right) {
  if (left === right) return true
  try {
    return JSON.stringify(left) === JSON.stringify(right)
  } catch {
    return false
  }
}
