// 同一个标签页里的本机草稿有变动时发出，稿件列表据此更新「未保存」记号。
export const OFFLINE_DRAFTS_CHANGED = 'yingmo:studio-drafts-changed'

function prefix(ownerId, postId) {
  return `yingmo:studio-draft:v1:${ownerId}:${postId ?? 'new'}:`
}

function announce() {
  window.dispatchEvent(new Event(OFFLINE_DRAFTS_CHANGED))
}

function validDraft(raw) {
  let data
  try { data = JSON.parse(raw) } catch { return null }
  return data?.form && Array.isArray(data.uploads) && typeof data.savedAt === 'number' ? data : null
}

export function readOfflineDraft(ownerId, postId) {
  const start = prefix(ownerId, postId)
  let latest = null
  try {
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index)
      if (!key?.startsWith(start)) continue
      const raw = localStorage.getItem(key)
      const data = validDraft(raw)
      if (!data) continue
      if (!latest || data.savedAt > latest.data.savedAt) latest = { key, raw, data }
    }
  } catch { /* The editor still works when the browser blocks storage. */ }
  return latest
}

/** 这台电脑上还存着没保存到服务器的改动的稿件编号。 */
export function offlineDraftPostIds(ownerId) {
  const start = `yingmo:studio-draft:v1:${ownerId}:`
  const ids = new Set()
  try {
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index)
      if (!key?.startsWith(start)) continue
      const id = Number(key.slice(start.length).split(':')[0])
      if (Number.isInteger(id) && validDraft(localStorage.getItem(key))) ids.add(id)
    }
  } catch { /* Without storage there is nothing to mark. */ }
  return ids
}

export function writeOfflineDraft(ownerId, postId, writer, snapshot) {
  const key = prefix(ownerId, postId) + writer
  const data = { ...snapshot, savedAt: Date.now() }
  const raw = JSON.stringify(data)
  try {
    localStorage.setItem(key, raw)
    announce()
    return { key, raw, data }
  } catch {
    return null
  }
}

export function removeOfflineDraft(record) {
  if (!record) return
  try {
    if (localStorage.getItem(record.key) === record.raw) {
      localStorage.removeItem(record.key)
      announce()
    }
  } catch { /* The server save is already complete. */ }
}

/** 撤销期只处理删除当时的本机副本，不能误删另一窗口稍后写入的内容。 */
export function pendingDeletedDrafts(ownerId, post) {
  const start = prefix(ownerId, post.id)
  const records = []
  try {
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index)
      if (key?.startsWith(start)) records.push({ key, raw: localStorage.getItem(key) })
    }
  } catch { /* 存储暂不可用时保留原稿。 */ }
  return {
    expire() { records.forEach(removeOfflineDraft) },
    restore(version) {
      try {
        for (const { key, raw } of records) {
          const data = validDraft(raw)
          if (data?.baseVersion !== post.edit_version || data.createdAt !== post.created_at) continue
          if (localStorage.getItem(key) === raw) {
            localStorage.setItem(key, JSON.stringify({ ...data, baseVersion: version }))
          }
        }
        announce()
      } catch { /* 保留原有版本，打开时由冲突对照核对。 */ }
    },
  }
}
