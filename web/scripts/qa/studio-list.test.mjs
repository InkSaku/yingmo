import assert from 'node:assert/strict'
import test from 'node:test'
import { listOfflineDrafts, readOfflineDraft } from '../../src/data/offlineStudioDraft.js'
import { matchingDrafts, savedGroup, studioListRows } from '../../src/data/studioListDrafts.js'
import { confirmWritingPosition, newNotePosition, resumeWritingPosition, saveWritingPosition } from '../../src/data/writingPosition.js'

function storage(t) {
  const data = new Map()
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      get length() { return data.size },
      key: index => [...data.keys()][index],
      getItem: key => data.get(key) ?? null,
      setItem: (key, value) => data.set(key, value),
      removeItem: key => data.delete(key),
    },
  })
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original)
    else delete globalThis.localStorage
  })
  return data
}

function note(draftKey, body, savedAt = 1000) {
  return { draftKey, form: { body, title: '', occurred_at: '' }, uploads: [], savedAt }
}

test('两条未首存随记按创建键独立恢复，同一稿的多窗口副本取最新一份，账号和类型隔离', t => {
  const data = storage(t)
  const store = (key, value) => data.set('yingmo:studio-draft:v1:' + key, JSON.stringify(value))
  store('1:new-note:a', note('one', '旧句'))
  store('1:new-note:b', note('two', '另一条', 3000))
  store('1:new-note:c', note('one', '新句', 2000))
  store('1:new:x', { draftKey: 'article', form: { body: '正文', title: '文章' }, uploads: [], savedAt: 500 })
  store('2:new-note:a', note('three', '其他作者'))
  store('1:new-note:d', { form: null })
  store('1:new-note:e', note('error', '无效时间', 1e30))
  const drafts = listOfflineDrafts(1, 'note')
  assert.deepEqual([...drafts.keys()], ['one', 'two'])
  assert.equal(drafts.get('one').form.body, '新句')
  assert.equal(readOfflineDraft(1, 'new-note', 'one').data.form.body, '新句')
  assert.equal(readOfflineDraft(1, 'new-note', 'empty'), null)
  assert.equal(readOfflineDraft(1, 'new-note').data.form.body, '另一条')
  assert.deepEqual([...listOfflineDrafts(1, 'article').keys()], ['article'])
  assert.equal(matchingDrafts(drafts, '新句').fresh.length, 1)
})

test('本机标题、首句、图片和时间用于排序检索，服务器编号、组别与版本保持原样', () => {
  const server = {
    id: 73, post_type: 'note', status: 'published', visibility: 'private', edit_version: 4,
    title: '昨天', content_excerpt: '旧句', created_at: 'a', updated_at: new Date(100).toISOString(),
  }
  const local = note('key', '[[ym-media:12]]\n## 清晨路过 ABC 街', 3000)
  Object.assign(local, { baseVersion: 4, createdAt: 'a', preview: { visual_count: 2, thumbnail_media: { id: 12 } } })
  Object.assign(local.form, { title: '今天', visibility: 'public' })
  const drafts = new Map([[73, local], ['fresh', note('fresh', '新随记', 2000)]])
  assert.equal(matchingDrafts(drafts, 'abc').ids, '73')
  assert.equal(matchingDrafts(drafts, '其他').ids, '')
  const published = studioListRows([{ ...server, id: 8 }, server], drafts, [], 'note')
  assert.equal(published.length, 2)
  const [row] = published
  assert.equal(row.id, 73)
  assert.equal(row.title, '今天')
  assert.equal(row.content_excerpt, '清晨路过 ABC 街')
  assert.equal(row.visibility, 'private')
  assert.equal(row.updated_at, new Date(3000).toISOString())
  assert.equal(row.visual_count, 2)
  assert.equal(row.thumbnail_media.id, 12)
  assert.equal(row.needsReview, false)
  assert.equal(server.title, '昨天')
  const changed = studioListRows([{ ...server, edit_version: 5 }], drafts, [], 'note')
  assert.equal(changed[0].needsReview, true)
})

test('列表断网时只补同组、匹配搜索且缺少服务端记录的本机副本', () => {
  const local = { ...note('a', '山雾'), group: savedGroup({ status: 'draft' }) }
  const drafts = new Map([[3, local], [4, { ...local, group: 'private' }], [5, note('b', '另一座山')]])
  const { matches } = matchingDrafts(drafts, '山雾')
  assert.equal(savedGroup({ status: 'published', visibility: 'public' }), 'published')
  assert.equal(savedGroup({ status: 'archived', visibility: 'public' }), 'private')
  assert.deepEqual(studioListRows([], drafts, [], 'note'), [])
  const fallback = { group: 'draft', ids: matches }
  const rows = studioListRows([], drafts, [], 'note', fallback)
  assert.deepEqual(rows.map(row => [row.id, row.localOnly, row.content_excerpt]), [[3, true, '山雾']])
  const listed = studioListRows([{ id: 3 }], drafts, [], 'note', fallback)
  assert.equal(listed.length, 1)
  assert.equal(listed[0].localOnly, undefined)
})

test('首存回执中断时合并同一键，保留可核对的本机入口，不凭相同文字合并两条随记', () => {
  const first = note('first', '同一句话', 2000)
  const second = note('second', '同一句话', 1000)
  const drafts = new Map([['first', first], ['second', second]])
  const items = [{ id: 10, client_draft_key: 'first', status: 'draft' }]
  const rows = studioListRows(items, drafts, [first, second], 'note')
  assert.deepEqual(rows.map(row => [row.draftKey, row.received]), [['first', true], ['second', false]])
  assert.equal(studioListRows([], drafts, [first, second], 'note').length, 2)
})

test('随记从本机稿到首次保存、再到离开补存，光标跟随同一正文，版本变化时不误定位', t => {
  const data = storage(t)
  const local = newNotePosition('one')
  const server = { post_type: 'note', id: 5, body: '雨天，慢慢走。', edit_version: 1, created_at: 'now' }
  saveWritingPosition(1, local, server.body, [], 3)
  assert.equal(resumeWritingPosition(1, newNotePosition('two'), server.body, []), null)
  confirmWritingPosition(1, local, server)
  assert.equal(data.size, 1)
  assert.doesNotMatch([...data.values()][0], /雨天/)
  assert.equal(resumeWritingPosition(1, server, server.body, []).offset, 3)
  assert.equal(resumeWritingPosition(1, server, '晴天，慢慢走。', []), null)
  const saved = { ...server, edit_version: 2 }
  assert.equal(resumeWritingPosition(1, saved, saved.body, []), null)
  confirmWritingPosition(1, server, saved)
  assert.equal(resumeWritingPosition(1, saved, saved.body, []).offset, 3)
  saveWritingPosition(1, saved, saved.body, [], 0)
  assert.equal(resumeWritingPosition(1, saved, saved.body, []).offset, 0)
})
