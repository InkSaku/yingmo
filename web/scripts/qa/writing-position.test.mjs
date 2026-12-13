import assert from 'node:assert/strict'
import test from 'node:test'
import { extractMarkdownOutline } from '../../src/content/markdownEditing.js'
import {
  confirmWritingPosition, headingAt, newNotePosition, resumeWritingPosition, saveWritingPosition,
} from '../../src/data/writingPosition.js'
import { revealOutlineItem } from '../../src/ui/useOutlineLocation.js'

const post = { id: 49, created_at: '2026-12-03', edit_version: 124 }
const text = '## 6. 编码器\n\n### 6.1 编码块\n\n这里接着写\n\n### 6.2 整句\n'
const outline = extractMarkdownOutline(text)
const offset = text.indexOf('接着写')
const newer = { ...post, edit_version: 125 }

function memory(t) {
  const data = new Map()
  const old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      setItem: (key, value) => data.set(key, value),
      getItem: key => data.get(key) ?? null,
      removeItem: key => data.delete(key),
    },
  })
  t.after(() => {
    if (old) Object.defineProperty(globalThis, 'localStorage', old)
    else delete globalThis.localStorage
  })
  return data
}

test('同一版本的本机稿恢复字符位置，不另存标题和正文，回篇首清除记录', t => {
  const data = memory(t)
  saveWritingPosition(1, post, text, outline, offset)
  assert.deepEqual(resumeWritingPosition(1, post, text, outline), { offset })
  assert.doesNotMatch([...data.values()][0], /编码|接着写/)
  assert.equal(resumeWritingPosition(2, post, text, outline), null)
  assert.equal(resumeWritingPosition(1, { ...post, id: 50 }, text, outline), null)
  assert.equal(resumeWritingPosition(1, { ...post, created_at: '2026-12-04' }, text, outline), null)
  saveWritingPosition(1, post, text, outline, 0)
  assert.equal(data.size, 0)
})

test('正文或版本不同时只建议唯一同级标题，不使用旧偏移，不猜测重名和已删除的小节', t => {
  memory(t)
  saveWritingPosition(1, post, text, outline, offset)
  assert.deepEqual(resumeWritingPosition(1, newer, text, outline), { heading: outline[1] })
  const changed = '多了一段\n' + text
  const next = extractMarkdownOutline(changed)
  assert.deepEqual(resumeWritingPosition(1, post, changed, next), { heading: next[1] })
  for (const body of [text + text, '## 6.1 编码块\n', '无标题']) {
    assert.equal(resumeWritingPosition(1, newer, body, extractMarkdownOutline(body)), null)
  }
  saveWritingPosition(1, post, text + text, extractMarkdownOutline(text + text), offset)
  assert.equal(resumeWritingPosition(1, newer, text, outline), null)
})

test('草稿离开后补存只更新相符版本与正文的记录，纯文本也能续写', t => {
  memory(t)
  saveWritingPosition(1, post, '正文', [], 1)
  confirmWritingPosition(1, post, { ...newer, body: '不同' })
  assert.equal(resumeWritingPosition(1, newer, '正文', []), null)
  confirmWritingPosition(1, post, { ...newer, body: '正文' })
  assert.deepEqual(resumeWritingPosition(1, newer, '正文', []), { offset: 1 })
})

test('首次保存中继续写随记再切后台，位置跟随本机正文穿过两次回执', t => {
  const data = memory(t)
  const initial = newNotePosition('local')
  const first = { ...post, post_type: 'note', body: '走到桥边，' }
  const body = first.body + '才想起没有带相机。'
  const second = { ...first, edit_version: first.edit_version + 1, body }
  const offset = body.length - 1
  saveWritingPosition(1, initial, body, [], offset)
  confirmWritingPosition(1, initial, first, body)
  assert.equal(data.size, 1)
  assert.equal(resumeWritingPosition(1, first, first.body, []), null)
  assert.deepEqual(resumeWritingPosition(1, first, body, []), { offset })
  confirmWritingPosition(1, first, second)
  assert.deepEqual(resumeWritingPosition(1, second, body, []), { offset })
  assert.equal(resumeWritingPosition(1, first, body, []), null)
})

test('损坏记录和浏览器禁止写入都不阻断编辑', t => {
  const data = memory(t)
  saveWritingPosition(1, post, text, outline, offset)
  data.set([...data.keys()][0], '{')
  assert.equal(resumeWritingPosition(1, post, text, outline), null)
  localStorage.setItem = () => { throw Error('quota') }
  assert.doesNotThrow(() => saveWritingPosition(1, post, text, outline, offset))
})

test('展开大纲只滚动自己的容器，当前小节留在可见区域时不重新定位', () => {
  assert.equal(headingAt(outline, offset), outline[1])
  assert.equal(headingAt(outline, outline[2].charOffset), outline[2])
  const container = {
    scrollTop: 0,
    getBoundingClientRect: () => ({ top: 82, bottom: 882 }),
    querySelector: () => ({ getBoundingClientRect: () => ({
      top: 1735 - container.scrollTop, bottom: 1775 - container.scrollTop, height: 40,
    }) }),
  }
  revealOutlineItem(container, 40)
  assert.equal(1735 - container.scrollTop, 482)
  container.scrollTop -= 50
  const manual = container.scrollTop
  revealOutlineItem(container, 40)
  assert.equal(container.scrollTop, manual)
})
