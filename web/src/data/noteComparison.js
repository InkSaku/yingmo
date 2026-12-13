import { notePhotos, studioPostForm } from './studioDraft.js'

// 短随记按可见字符比较，保留组合字和 emoji。长稿只取首处改动前后的上下文。
function excerpt(body, start) {
  let from = Math.max(0, start - 80)
  let to = Math.min(body.length, from + 240)
  if (/[\uDC00-\uDFFF]/.test(body[from])) from--
  if (/[\uDC00-\uDFFF]/.test(body[to])) to++
  return (from ? '…' : '') + body.slice(from, to) + (to < body.length ? '…' : '')
}

export function compareNoteText(local, remote) {
  const long = Math.max(local.length, remote.length) > 512
  if (local === remote) {
    const text = long ? excerpt(local, 0) : local
    return [[{ text, changed: false }], [{ text, changed: false }]]
  }
  let start = 0
  while (start < local.length && local[start] === remote[start]) start++
  const segmenter = Intl.Segmenter && new Intl.Segmenter('zh-CN', { granularity: 'grapheme' })
  function split(text) {
    const value = long ? excerpt(text, start) : text
    return segmenter ? Array.from(segmenter.segment(value), item => item.segment) : Array.from(value)
  }
  const left = split(local)
  const right = split(remote)
  // 最长公共子序列，避免把两处改动间没变的句子一起标出。
  const lengths = Array.from({ length: left.length + 1 }, () => new Uint16Array(right.length + 1))
  for (let i = left.length - 1; i >= 0; i--) {
    for (let j = right.length - 1; j >= 0; j--) {
      lengths[i][j] = left[i] === right[j]
        ? 1 + lengths[i + 1][j + 1]
        : Math.max(lengths[i + 1][j], lengths[i][j + 1])
    }
  }

  const sides = [[], []]
  function append(side, text, changed) {
    const last = sides[side].at(-1)
    if (last?.changed === changed) last.text += text
    else sides[side].push({ text, changed })
  }

  let i = 0
  let j = 0
  while (i < left.length || j < right.length) {
    if (left[i] === right[j]) {
      append(0, left[i++], false)
      append(1, right[j++], false)
    } else if (j === right.length || (i < left.length && lengths[i + 1][j] >= lengths[i][j + 1])) {
      append(0, left[i++], true)
    } else {
      append(1, right[j++], true)
    }
  }
  return sides
}

export function noteComparison({ post, form, uploads, conflictServer }) {
  const other = studioPostForm(conflictServer, 'note')
  const photos = [notePhotos(post, form, uploads), notePhotos(conflictServer, other, [])]
  const samePhotos = photos[0].length === photos[1].length
    && photos[0].every((photo, index) => photo.id === photos[1][index].id)
  const fields = [
    ['标题', item => item.title.trim()],
    ['可见范围', item => item.visibility === 'private' ? '仅自己' : '公开'],
    ['标签', item => item.tag_names.join('、')],
    ['记录时间', item => item.occurred_at.replace('T', ' ')],
    ['地点', item => item.location.trim()],
    ['显示地点', item => item.show_location ? '开' : '关'],
  ].map(([label, read]) => [label, read(form), read(other)]).filter(([, a, b]) => a !== b)

  const text = compareNoteText(form.body, other.body)
  return [form, other].map((item, index) => ({
    body: item.body,
    excerpted: Math.max(form.body.length, other.body.length) > 512 && item.body.length > 0,
    parts: text[index],
    photos: samePhotos ? null : photos[index],
    fields: fields.map(row => [row[0], row[index + 1] || '未填写']),
  }))
}
