// 续写不另存稿件或标题。指纹只用于比对当前文本，不能代替服务端的版本校验。
function fingerprint(text) {
  let hash = 2166136261
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619)
  return `${text.length}-${hash >>> 0}`
}

function headingKey(item) {
  return fingerprint(`${item.level}:${item.text.normalize('NFC').trim()}`)
}

export function headingAt(outline, offset) {
  return outline.findLast(item => item.charOffset <= offset)
}

// 首次联网前没有稿件编号。只在本机按新稿的幂等键区分随记。
export function newNotePosition(draftKey) {
  return { id: `new-note:${draftKey}`, post_type: 'note', created_at: null, edit_version: null }
}

function key(ownerId, post) {
  return `yingmo:studio-position:v1:${ownerId}:${post.id}`
}

function read(ownerId, post) {
  try {
    const entry = JSON.parse(localStorage.getItem(key(ownerId, post)))
    if (entry && entry.created === post.created_at) return entry
  } catch { /* 本机存储不可用时正常打开文章。 */ }
  return null
}

export function saveWritingPosition(ownerId, post, body, outline, offset) {
  const heading = headingAt(outline, offset)
  const section = heading && headingKey(heading)
  try {
    if ((!offset && post.post_type !== 'note') || !body) {
      localStorage.removeItem(key(ownerId, post))
      return
    }
    localStorage.setItem(key(ownerId, post), JSON.stringify({
      created: post.created_at, version: post.edit_version, body: fingerprint(body), offset,
      section: section && outline.filter(item => headingKey(item) === section).length === 1 ? section : null,
    }))
  } catch { /* 不影响存稿。 */ }
}

// 离开编辑器前触发的草稿补存，可能在页面卸载后才完成。
export function confirmWritingPosition(ownerId, previous, saved, body = saved.body ?? '') {
  if (previous.created_at != null && previous.created_at !== saved.created_at) return
  const entry = read(ownerId, previous)
  if (!entry || entry.version !== previous.edit_version || entry.body !== fingerprint(body)) return
  try {
    localStorage.setItem(key(ownerId, saved), JSON.stringify({
      ...entry, created: saved.created_at, version: saved.edit_version,
    }))
    if (previous.id !== saved.id) localStorage.removeItem(key(ownerId, previous))
  } catch { /* 下次按版本变化处理。 */ }
}

export function resumeWritingPosition(ownerId, post, body, outline) {
  const entry = read(ownerId, post)
  if (!entry || !Number.isSafeInteger(entry.offset) || entry.offset < 0) return null
  if (entry.version === post.edit_version && entry.body === fingerprint(body)) {
    return entry.offset <= body.length ? { offset: entry.offset } : null
  }
  if (!entry.section) return null
  const matches = outline.filter(item => headingKey(item) === entry.section)
  return matches.length === 1 ? { heading: matches[0] } : null
}
