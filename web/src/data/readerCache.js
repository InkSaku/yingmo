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

function findIn(value, match, depth) {
  if (!value || typeof value !== 'object' || depth > 4) return null
  if (Array.isArray(value)) {
    for (const item of value) {
      const hit = findIn(item, match, depth + 1)
      if (hit) return hit
    }
    return null
  }
  if (match(value)) return value
  for (const key in value) {
    const hit = findIn(value[key], match, depth + 1)
    if (hit) return hit
  }
  return null
}

// 在读过的列表里从新到旧找一条，供正文到达前先排出卷首（D-117）。
export function findCachedItem(match) {
  for (const value of [...entries.values()].reverse()) {
    const hit = findIn(value, match, 0)
    if (hit) return hit
  }
  return null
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
