function prefix(ownerId, postId) {
  return `yingmo:studio-draft:v1:${ownerId}:${postId ?? 'new'}:`
}

export function readOfflineDraft(ownerId, postId) {
  const start = prefix(ownerId, postId)
  let latest = null
  try {
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index)
      if (!key?.startsWith(start)) continue
      const raw = localStorage.getItem(key)
      let data
      try { data = JSON.parse(raw) } catch { continue }
      if (!data?.form || !Array.isArray(data.uploads) || typeof data.savedAt !== 'number') continue
      if (!latest || data.savedAt > latest.data.savedAt) latest = { key, raw, data }
    }
  } catch { /* The editor still works when the browser blocks storage. */ }
  return latest
}

export function writeOfflineDraft(ownerId, postId, writer, snapshot) {
  const key = prefix(ownerId, postId) + writer
  const data = { ...snapshot, savedAt: Date.now() }
  const raw = JSON.stringify(data)
  try {
    localStorage.setItem(key, raw)
    return { key, raw, data }
  } catch {
    return null
  }
}

export function removeOfflineDraft(record) {
  if (!record) return
  try {
    if (localStorage.getItem(record.key) === record.raw) localStorage.removeItem(record.key)
  } catch { /* The server save is already complete. */ }
}

export function removeDeletedDrafts(ownerId, postId) {
  const start = prefix(ownerId, postId)
  try {
    for (let index = localStorage.length - 1; index >= 0; index -= 1) {
      const key = localStorage.key(index)
      if (key?.startsWith(start)) localStorage.removeItem(key)
    }
  } catch { /* The server deletion is already complete. */ }
}
