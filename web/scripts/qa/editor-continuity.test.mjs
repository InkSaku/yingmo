import assert from 'node:assert/strict'
import test from 'node:test'
import { articleSaveStatus } from '../../src/data/articleSaveStatus.js'
import { studioSaveFailure } from '../../src/data/studioDraft.js'
import { writingScrollDelta } from '../../src/ui/writingCaret.js'

const saved = {
  post: { status: 'published', updated_at: '2026-12-12T08:00:00Z' },
  dirty: false, online: true, localAvailable: true,
}
const editing = { ...saved, dirty: true }
const network = { code: 'NETWORK_ERROR', status: 0 }
const failed = { ...editing, saveError: studioSaveFailure(network, { draft: false }) }

test('正文输入避开真实的工具栏和缩小的手机视口，位置合适时不滚动', () => {
  for (const [top, limit] of [[843, 839], [779, 778], [465, 402]]) {
    const caret = { top, bottom: top + 24, height: 24 }
    const delta = writingScrollDelta(caret, 60, limit)
    assert.ok(delta > 0 && caret.bottom - delta <= limit - 24)
    const moved = { ...caret, top: top - delta, bottom: caret.bottom - delta }
    assert.equal(writingScrollDelta(moved, 60, limit), 0)
  }
  assert.equal(writingScrollDelta({ top: 250, bottom: 274, height: 24 }, 60, 839), 0)
})

test('向上移动避开书眉，极矮视口不在上下边缘间反复跳动', () => {
  const caret = { top: 46, bottom: 70, height: 24 }
  const delta = writingScrollDelta(caret, 60, 100)
  assert.ok(caret.top - delta >= 60 && caret.bottom - delta <= 100)
  assert.equal(writingScrollDelta(caret, 60, 80), 0)
})

test('保存状态只在已保存时打开修订，修改和冲突各走自己的入口', () => {
  assert.equal(articleSaveStatus(saved).action, 'revisions')
  assert.equal(articleSaveStatus(editing).action, 'save')
  assert.equal(articleSaveStatus({ ...failed, conflict: true }).action, 'conflict')
  assert.equal(articleSaveStatus({ ...editing, saving: true }).action, undefined)
  assert.equal(articleSaveStatus({ ...saved, post: null }).action, null)
  const status = articleSaveStatus(failed)
  assert.equal(status.label, '未同步 · 已存本机')
  assert.equal(status.compact, '未同步')
  assert.equal(status.action, 'retry')
  assert.match(status.detail, /线上版本/)
  assert.equal(failed.saveError.retry, false)
})

test('断网时说明重连后的行为，本机也写入失败时绝不声称已保存', () => {
  const offline = { ...editing, online: false }
  assert.equal(articleSaveStatus(offline).action, null)
  assert.match(articleSaveStatus(offline).detail, /再保存/)
  assert.match(articleSaveStatus({ ...offline, post: null }).detail, /自动补存/)
  for (const state of [editing, offline, failed]) {
    const status = articleSaveStatus({ ...state, localAvailable: false })
    assert.doesNotMatch(status.label + status.detail, /已存/)
    assert.match(status.detail, /复制正文/)
  }
})

test('草稿可直接补存，发布失败和公开整串确认必须回到发布设置', () => {
  const draft = { ...editing, post: { status: 'draft' } }
  const failure = studioSaveFailure(network, { draft: true })
  assert.equal(failure.retry, true)
  assert.equal(articleSaveStatus({ ...draft, saveError: failure }).action, 'retry')
  const publishing = studioSaveFailure(network, { draft: true, publishing: true })
  assert.equal(publishing.retry, false)
  assert.equal(articleSaveStatus({ ...draft, saveError: publishing }).action, 'settings')
  const widen = { code: 'CONTINUATION_WIDEN_CONFIRM', message: '请确认' }
  assert.equal(articleSaveStatus({ ...editing, saveError: widen }).action, 'settings')
  assert.equal(articleSaveStatus(editing, '请填写文章标题。').detail, '请填写文章标题。')
})
