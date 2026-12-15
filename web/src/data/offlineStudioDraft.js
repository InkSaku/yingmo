// 同一个标签页里的本机草稿有变动时发出，稿件列表据此更新本机内容与存稿状态。
export const OFFLINE_DRAFTS_CHANGED = 'yingmo:studio-drafts-changed'

// 每个文章编辑会话各自合并输入。停笔 160 ms 写入，连续输入也每秒留一份。
// 只持有读取当前稿件的函数，不在定时器里留下可能被保存回执替换的旧快照。
export function createArticleDraftQueue(page = window) {
  let pending
  let timer
  let deadline

  function cancel() {
    if (!pending) return
    pending = null
    clearTimeout(timer)
    clearTimeout(deadline)
    page.removeEventListener('beforeunload', beforeUnload)
    page.removeEventListener('pagehide', flush)
    page.removeEventListener('offline', flush)
    page.document.removeEventListener('visibilitychange', onVisibility)
  }

  function flush() {
    if (!pending) return true
    const write = pending
    cancel()
    return write()
  }

  function beforeUnload(event) {
    // 第一次写入就失败时，React 还来不及挂上存储不可用的离开提醒。
    if (!flush()) event.preventDefault()
  }

  function onVisibility() {
    if (page.document.visibilityState === 'hidden') flush()
  }

  function schedule(write) {
    if (!pending) {
      page.addEventListener('beforeunload', beforeUnload)
      page.addEventListener('pagehide', flush)
      page.addEventListener('offline', flush)
      page.document.addEventListener('visibilitychange', onVisibility)
      deadline = setTimeout(flush, 1000)
    }
    pending = write
    clearTimeout(timer)
    if (page.document.visibilityState === 'hidden') flush()
    else timer = setTimeout(flush, 160)
  }

  return { schedule, flush, cancel }
}

function prefix(ownerId, postId) {
  return `yingmo:studio-draft:v1:${ownerId}:${postId ?? 'new'}:`
}

function announce() {
  window.dispatchEvent(new Event(OFFLINE_DRAFTS_CHANGED))
}

function validDraft(raw) {
  let data
  try { data = JSON.parse(raw) } catch { return null }
  if (typeof data?.form?.body !== 'string' || typeof data.form.title !== 'string' || !Array.isArray(data.uploads)) return null
  return Number.isFinite(data.savedAt) && Number.isFinite(new Date(data.savedAt).getTime()) ? data : null
}

export function readOfflineDraft(ownerId, postId, draftKey) {
  const start = prefix(ownerId, postId)
  let latest = null
  try {
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index)
      if (!key?.startsWith(start)) continue
      const raw = localStorage.getItem(key)
      const data = validDraft(raw)
      if (!data || (draftKey && data.draftKey !== draftKey)) continue
      if (!latest || data.savedAt > latest.data.savedAt) latest = { key, raw, data }
    }
  } catch { /* The editor still works when the browser blocks storage. */ }
  return latest
}

/** 已有稿件按编号、新稿按首次创建的幂等键取最新副本，与编辑器的恢复规则一致。 */
export function listOfflineDrafts(ownerId, postType) {
  const start = `yingmo:studio-draft:v1:${ownerId}:`
  const newId = postType === 'note' ? 'new-note' : 'new'
  const drafts = new Map()
  try {
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index)
      if (!key?.startsWith(start)) continue
      const id = key.slice(start.length).split(':')[0]
      if (id !== newId && !/^[1-9]\d*$/.test(id)) continue
      const data = validDraft(localStorage.getItem(key))
      if (!data || ('occurred_at' in data.form) !== (postType === 'note')) continue
      const identity = id === newId ? data.draftKey : Number(id)
      if (id === newId ? !identity || typeof identity !== 'string' : !Number.isSafeInteger(identity)) continue
      const previous = drafts.get(identity)
      if (!previous || data.savedAt > previous.savedAt) drafts.set(identity, data)
    }
  } catch { /* 存储不可用时仍能列出服务器稿件。 */ }
  return drafts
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
