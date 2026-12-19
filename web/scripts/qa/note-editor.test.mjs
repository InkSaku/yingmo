import assert from 'node:assert/strict'
import test from 'node:test'
import { scheduleNoteAutosave } from '../../src/data/noteAutosave.js'
import { completeUpload, photoSlots, insertPhoto, keepNotePhotos } from '../../src/data/notePhotos.js'
import { compareNoteText, noteComparison } from '../../src/data/noteComparison.js'
import { studioPostForm, studioPostChanges } from '../../src/data/studioDraft.js'
import { studioSaveStatus } from '../../src/data/studioSaveStatus.js'
import { followWritingCaret } from '../../src/ui/writingCaret.js'
import { noteInsets } from '../../src/ui/noteViewport.js'

const photo = id => ({ id, kind: 'image' })
const note = (...ids) => ({ post_type: 'note', status: 'draft', bound_media: ids.map(photo), body: '夜里下了一场雨。' })
const model = post => ({ post, form: studioPostForm(post, 'note'), uploads: [] })

test('两张失败后按相反顺序重试，后面成功的照片不挪位', () => {
  const tasks = ['甲', '乙', '丙', '丁'].map(key => ({ key, beforeId: null }))
  const photos = [photo(1), photo(2)]
  let queue = completeUpload(tasks, tasks[3], 2)
  queue = completeUpload(queue, queue[0], 1)
  // 甲、丁已成功，两张失败的照片按选择顺序留位。
  assert.deepEqual(photoSlots(photos, queue).map(item => item.key ?? item.id), [1, '乙', '丙', 2])
  let state = model(note(1, 2))
  for (const [index, id] of [[1, 3], [0, 4]]) {
    const task = queue[index]
    state.form = { ...state.form, ...insertPhoto(state, photo(id), task.beforeId) }
    state.uploads.push(photo(id))
    queue = completeUpload(queue, task, id)
  }
  assert.equal(queue.length, 0)
  assert.deepEqual(studioPostChanges(state.post, state.form, state.uploads), {
    attach_image_ids: [3, 4], image_order: [1, 4, 3, 2],
  })
})

test('撤销移除恢复原位，不触发重复绑定或回滚新写的正文', () => {
  const state = model(note(4, 2, 5))
  state.form.removedImageIds = [2]
  state.form.body = '夜里下了一场雪。'
  const restored = { ...state.form, ...insertPhoto(state, photo(2), 5) }
  assert.deepEqual(studioPostChanges(state.post, restored, []), { body: '夜里下了一场雪。' })
  const end = { ...state.form, ...insertPhoto(state, photo(2)) }
  assert.deepEqual(end.imageOrder, [4, 5, 2])
})

test('上传未完成时书眉不报已保存，存稿失败与版本冲突优先显示', () => {
  const studio = { ...model(note(1)), postType: 'note', online: true, localAvailable: true }
  const uploads = { queue: [{}, {}], failed: 0 }
  const pending = studioSaveStatus(studio, '', uploads)
  assert.equal(pending.compact, '0/2 张')
  assert.equal(pending.action, 'photos')
  assert.equal(studioSaveStatus(studio, '', { ...uploads, failed: 1 }).compact, '上传失败')
  assert.equal(studioSaveStatus({ ...studio, conflict: true }, '', uploads).action, 'conflict')
  assert.equal(studioSaveStatus({ ...studio, dirty: true, localAvailable: false }, '', uploads).label, '尚未保存')
})

test('书眉区分单张、整批上传进度和等待联网，批次结束后恢复稿件状态', () => {
  const studio = { postType: 'note', online: true }
  const single = { queue: [{}], completed: 0, failed: 0 }
  const batch = { ...single, completed: 3 }
  assert.equal(studioSaveStatus(studio, '', single).compact, '上传中')
  assert.equal(studioSaveStatus(studio, '', batch).compact, '3/4 张')
  assert.equal(studioSaveStatus({ ...studio, online: false }, '', batch).label, '1 张照片等待联网')
  assert.equal(studioSaveStatus(studio, '', { ...batch, queue: [] }).compact, '新随记')
})

test('切后台和进入往返缓存只补存一次，前一份回执到达时仍在后台就立即补存新改动', () => {
  const page = Object.assign(new EventTarget(), { document: new EventTarget() })
  const saved = []
  scheduleNoteAutosave(() => saved.push('第一句'), 1200, page)
  page.document.visibilityState = 'hidden'
  page.document.dispatchEvent(new Event('visibilitychange'))
  page.dispatchEvent(Object.assign(new Event('pagehide'), { persisted: true }))
  assert.deepEqual(saved, ['第一句'])
  scheduleNoteAutosave(() => saved.push('第二句'), 1200, page)
  assert.deepEqual(saved, ['第一句', '第二句'])
})

test('只收到 pagehide 时区分往返缓存和彻底卸载，已撤销的定时保存不会被唤起', () => {
  const page = Object.assign(new EventTarget(), { document: new EventTarget() })
  const saved = []
  const cancel = scheduleNoteAutosave(() => saved.push('旧稿'), 1200, page)
  cancel()
  for (const persisted of [true, false]) {
    scheduleNoteAutosave(() => saved.push(persisted), 1200, page)
    page.dispatchEvent(Object.assign(new Event('pagehide'), { persisted }))
  }
  page.document.visibilityState = 'hidden'
  page.document.dispatchEvent(new Event('visibilitychange'))
  assert.deepEqual(saved, [true])
})

test('键盘挤压可见视口时上下分别让位，不重复计算已平移或被浏览器扣掉的高度', () => {
  const screen = { offsetTop: 60, height: 335, scale: 1 }
  assert.deepEqual(noteInsets(screen, 844), { top: 60, bottom: 449, keyboard: 509 })
  // 平移到头，书眉和提示跟着走，页面留白不变。
  assert.deepEqual(noteInsets({ ...screen, offsetTop: 509 }, 844), { top: 509, bottom: 0, keyboard: 509 })
  assert.deepEqual(noteInsets(screen, 395), { top: 60, bottom: 0, keyboard: 60 })
  assert.deepEqual(noteInsets({ ...screen, scale: 2 }, 844), { top: 0, bottom: 0, keyboard: 0 })
  assert.deepEqual(noteInsets(null, 844), { top: 0, bottom: 0, keyboard: 0 })
})

test('只在可见行被键盘或平移后的书眉挡住时跟随光标，不打断翻阅和缩放', () => {
  const full = { top: 0, height: 844, scale: 1 }
  const short = { top: 60, height: 335, scale: 1 }
  const follow = (y, from = full, to = short) => followWritingCaret({ top: y, bottom: y + 25 }, from, to, 55)
  assert.equal(follow(502), true)
  assert.equal(follow(78), true)
  assert.equal(follow(300), false)
  assert.equal(follow(930), false)
  assert.equal(follow(20), false)
  assert.equal(follow(502, short, full), false)
  assert.equal(follow(355, short, { ...short, top: 0 }), false)
  assert.equal(follow(502, full, { ...short, scale: 2 }), false)
})

test('同字数、两处不同、插入、删除和组合字符分别标出实际改动', () => {
  const changes = (a, b) => compareNoteText(a, b).map(parts => parts.filter(p => p.changed).map(p => p.text))
  assert.deepEqual(changes('夜里下了一场雨。', '夜里下了一场雪。'), [['雨'], ['雪']])
  assert.deepEqual(changes('夜里下了一场雨。', '早上下了一场雪。'), [['夜里', '雨'], ['早上', '雪']])
  assert.deepEqual(changes('雨停了。', '雨\n停了。'), [[], ['\n']])
  assert.deepEqual(changes('👩🏻‍💻看海', '看海'), [['👩🏻‍💻'], []])
  assert.deepEqual(changes('风'.repeat(5000) + '雪', '风'.repeat(5000) + '雨'), [['雪'], ['雨']])
})

test('只改可见范围时只补充可见范围，顺序相同时不展示照片', () => {
  const local = model(note(1, 2))
  const server = { ...note(1, 2), visibility: 'private' }
  const [a, b] = noteComparison({ ...local, conflictServer: server })
  assert.deepEqual(a.fields, [['可见范围', '公开']])
  assert.deepEqual(b.fields, [['可见范围', '仅自己']])
  assert.equal(a.photos, null)
  assert.equal(b.photos, null)
})

test('只换图片顺序的冲突显示双方实际顺序，保留本机以新版本重新计算', () => {
  const local = model(note(1, 2, 3))
  local.form.imageOrder = [2, 3, 1]
  const server = note(1, 3, 2)
  const [a, b] = noteComparison({ ...local, conflictServer: server })
  assert.deepEqual(a.photos.map(p => p.id), [2, 3, 1])
  assert.deepEqual(b.photos.map(p => p.id), [1, 3, 2])
  assert.deepEqual(a.fields, [])
  const next = keepNotePhotos(local, server)
  assert.deepEqual(studioPostChanges(server, next.form, next.uploads), { image_order: [2, 3, 1] })
  const revised = note(2, 3, 5)
  const diff = keepNotePhotos(local, revised)
  assert.deepEqual(studioPostChanges(revised, diff.form, diff.uploads),
    { attach_image_ids: [1], detach_image_ids: [5], image_order: [2, 3, 1] })
})
