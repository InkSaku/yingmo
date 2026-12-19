import assert from 'node:assert/strict'
import test from 'node:test'
import { createArticleDraftQueue } from '../../src/data/offlineStudioDraft.js'
import { studioSaveStatus } from '../../src/data/studioSaveStatus.js'
import { studioSaveFailure } from '../../src/data/studioDraft.js'
import { keyboardInsets, writingScrollDelta } from '../../src/ui/writingCaret.js'

const saved = {
  post: { status: 'published', updated_at: '2026-12-12T08:00:00Z' },
  dirty: false, online: true, localAvailable: true,
}
const editing = { ...saved, dirty: true }
const network = { code: 'NETWORK_ERROR', status: 0 }
const failed = { ...editing, saveError: studioSaveFailure(network, { draft: false }) }

function localQueue(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const page = Object.assign(new EventTarget(), { document: new EventTarget() })
  return { page, queue: createArticleDraftQueue(page) }
}

test('键盘弹起后平移可见视口，只移动工具栏，不改变页面留白', () => {
  const at = offsetTop => keyboardInsets({ scale: 1, height: 328, offsetTop }, 664)
  assert.deepEqual([0, 120, 336].map(at), [
    { keyboard: 336, inset: 336 }, { keyboard: 336, inset: 216 }, { keyboard: 336, inset: 0 },
  ])
  assert.deepEqual(keyboardInsets({ scale: 1, height: 664, offsetTop: 0 }, 664), { keyboard: 0, inset: 0 })
  assert.deepEqual(keyboardInsets({ scale: 2, height: 332, offsetTop: 40 }, 664), { keyboard: 0, inset: 0 })
})

test('文章停笔 160 ms 只写最新版，连续输入每秒补写一次', t => {
  const { queue } = localQueue(t)
  const writes = []
  for (let i = 0; i < 11; i++) {
    queue.schedule(() => writes.push(i))
    t.mock.timers.tick(100)
  }
  assert.deepEqual(writes, [9])
  t.mock.timers.tick(59)
  assert.deepEqual(writes, [9])
  t.mock.timers.tick(1)
  assert.deepEqual(writes, [9, 10])
})

test('切后台、断网、离开和手动保存立即写入，多个离开事件不重复写', t => {
  const { page, queue } = localQueue(t)
  const writes = []
  const write = () => writes.push(writes.length)
  for (const event of ['offline', 'pagehide', 'beforeunload']) {
    queue.schedule(write)
    page.dispatchEvent(new Event(event))
  }
  queue.schedule(write)
  page.document.dispatchEvent(new Event('visibilitychange'))
  assert.equal(writes.length, 3)
  page.document.visibilityState = 'hidden'
  page.document.dispatchEvent(new Event('visibilitychange'))
  page.dispatchEvent(new Event('pagehide'))
  assert.equal(writes.length, 4)
  queue.schedule(write)
  assert.equal(writes.length, 5)
  page.document.visibilityState = 'visible'
  queue.schedule(write)
  queue.flush()
  assert.equal(writes.length, 6)
  t.mock.timers.tick(1200)
  assert.equal(writes.length, 6)
})

test('回执取消待写的旧稿，关页时首次写入失败也要立即警告', t => {
  const { page, queue } = localQueue(t)
  queue.schedule(() => assert.fail('不应恢复旧版本'))
  queue.cancel()
  t.mock.timers.tick(1200)
  queue.schedule(() => false)
  const event = new Event('beforeunload', { cancelable: true })
  page.dispatchEvent(event)
  assert.ok(event.defaultPrevented)
})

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
  assert.equal(studioSaveStatus(saved).action, 'revisions')
  assert.equal(studioSaveStatus(editing).action, 'save')
  assert.equal(studioSaveStatus({ ...failed, conflict: true }).action, 'conflict')
  assert.equal(studioSaveStatus({ ...editing, saving: true }).action, undefined)
  assert.equal(studioSaveStatus({ ...saved, post: null }).action, null)
  const status = studioSaveStatus(failed)
  assert.equal(status.label, '未同步 · 已存本机')
  assert.equal(status.compact, '未同步')
  assert.equal(status.action, 'retry')
  assert.match(status.detail, /线上版本/)
  assert.equal(failed.saveError.retry, false)
})

test('断网时说明重连后的行为，本机也写入失败时绝不声称已保存', () => {
  const offline = { ...editing, online: false }
  assert.equal(studioSaveStatus(offline).action, null)
  assert.match(studioSaveStatus(offline).detail, /再保存/)
  assert.match(studioSaveStatus({ ...offline, post: null }).detail, /自动补存/)
  for (const state of [editing, offline, failed]) {
    const status = studioSaveStatus({ ...state, localAvailable: false })
    assert.doesNotMatch(status.label + status.detail, /已存/)
    assert.match(status.detail, /复制正文/)
  }
})

test('草稿可直接补存，发布失败和公开整串确认必须回到发布设置', () => {
  const draft = { ...editing, post: { status: 'draft' } }
  const failure = studioSaveFailure(network, { draft: true })
  assert.equal(failure.retry, true)
  assert.equal(studioSaveStatus({ ...draft, saveError: failure }).action, 'retry')
  const publishing = studioSaveFailure(network, { draft: true, publishing: true })
  assert.equal(publishing.retry, false)
  assert.equal(studioSaveStatus({ ...draft, saveError: publishing }).action, 'settings')
  const widen = { code: 'CONTINUATION_WIDEN_CONFIRM', message: '请确认' }
  assert.equal(studioSaveStatus({ ...editing, saveError: widen }).action, 'settings')
  assert.equal(studioSaveStatus(editing, '请填写文章标题。').detail, '请填写文章标题。')
})

test('随记停笔前可以手动存稿，失败和离线时如实显示改动去向', () => {
  const note = { ...saved, postType: 'note', post: null }
  assert.equal(studioSaveStatus(note).label, '新随记')
  const draft = { ...note, dirty: true, post: { status: 'draft' } }
  assert.equal(studioSaveStatus(draft).action, 'save')
  const offline = studioSaveStatus({ ...draft, online: false })
  assert.equal(offline.compact, '仅存本机')
  assert.equal(offline.action, null)
  assert.match(offline.detail, /自动补存/)
  const error = studioSaveFailure({ status: 503 }, { draft: true })
  const retry = studioSaveStatus({ ...draft, saveError: error })
  assert.equal(retry.compact, '保存失败')
  assert.match(retry.label, /仅存本机/)
  assert.equal(retry.action, 'retry')
  const unavailable = studioSaveStatus({ ...draft, saveError: error, localAvailable: false })
  assert.doesNotMatch(unavailable.label + unavailable.detail, /已存|仅存/)
  assert.match(unavailable.detail, /复制正文/)
  assert.equal(studioSaveStatus({ ...draft, dirty: false }).action, 'revisions')
  assert.match(studioSaveStatus({ ...failed, postType: 'note' }).detail, /重试保存/)
})

test('随记发布结果未知时只能核对，未发布时不引向文章设置', () => {
  const saveError = { publishing: true, message: '请核对结果。', pendingPublication: {} }
  const note = { ...saved, post: { status: 'draft' }, postType: 'note', saveError }
  assert.equal(studioSaveStatus(note).compact, '发布未确认')
  assert.equal(studioSaveStatus(note).action, 'verify')
  assert.equal(studioSaveStatus({ ...note, online: false }).action, null)
  assert.equal(studioSaveStatus({ ...note, saving: true }).compact, '核对中')
  assert.equal(studioSaveStatus({ ...note, dirty: true }).action, 'verify')
  assert.match(studioSaveStatus({ ...note, dirty: true, localAvailable: false }).detail, /复制正文/)
  const checked = studioSaveStatus({ ...note, saveError: { publishing: true, message: '仍是草稿。' } })
  assert.equal(checked.label, '未发布')
  assert.equal(checked.action, null)
})
