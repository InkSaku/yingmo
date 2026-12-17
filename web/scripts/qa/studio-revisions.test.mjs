import assert from 'node:assert/strict'
import test from 'node:test'
import { restoredNotice, restoreEffect } from '../../src/data/revisions.js'

const open = { status: 'published', visibility: 'public' }
const kept = { status: 'published', visibility: 'private' }
const draft = { status: 'draft', visibility: 'private' }
const version = { source_edit_version: 3 }

test('恢复前说清读者那边会怎样', () => {
  assert.equal(restoreEffect(open, { visibility: 'public' }), '读者看到的内容会立刻换成这一版。')
  assert.equal(restoreEffect(kept, { visibility: 'public' }), '恢复后会改为公开，读者就能读到。')
  assert.equal(restoreEffect(open, { visibility: 'private' }), '恢复后会改为仅自己，读者就看不到了。')
  assert.equal(restoreEffect(kept, { visibility: 'private' }), '')
  assert.equal(restoreEffect(draft, { visibility: 'public' }), '')
})

test('草稿快照只换正文，不提可见范围', () => {
  const snapshot = { draft_body: true, visibility: 'private' }
  assert.equal(restoreEffect(open, snapshot), '读者看到的内容会立刻换成这一版。')
  assert.equal(restoreEffect(draft, snapshot), '')
  assert.deepEqual(restoredNotice(draft, draft, { ...version, draft_body: true }), { tone: undefined, message: '已恢复版本 #3 的正文。' })
})

test('恢复后写明用了哪一版、读者能不能看到', () => {
  assert.equal(restoredNotice(open, open, version).message, '已恢复到版本 #3，读者现在看到的就是这一版。')
  assert.equal(restoredNotice(kept, open, version).message, '已恢复到版本 #3，同时改为公开，读者现在就能读到。')
  assert.equal(restoredNotice(open, kept, version).message, '已恢复到版本 #3，同时改为仅自己，读者看不到了。')
  assert.equal(restoredNotice(draft, draft, version).message, '已恢复到版本 #3。')
})

test('有东西没能一起恢复时，提示留到作者关掉', () => {
  assert.deepEqual(restoredNotice(draft, draft, version, ['部分历史配图已不可用，恢复时已跳过。']),
    { tone: 'note', message: '已恢复到版本 #3。部分历史配图已不可用，恢复时已跳过。' })
})
