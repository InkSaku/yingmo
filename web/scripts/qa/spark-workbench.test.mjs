import assert from 'node:assert/strict'
import test from 'node:test'
import { arrangeFriends, mergeSparkJob } from '../../src/data/spark.js'

const contacts = [
  { id: 1, display_name: '老周', selected: true, streak_days: 385 },
  { id: 2, display_name: '小蓝', selected: true, streak_days: 382 },
  { id: 3, display_name: '七七', selected: false, streak_days: 304 },
  { id: 4, display_name: '阿宁', selected: false, streak_days: 180 },
  { id: 5, display_name: '木木', selected: false, streak_days: 51, previous_names: ['木头'] },
]
const saved = Object.fromEntries(contacts.map((c) => [c.id, c.selected]))
const names = (list) => list.map((c) => c.display_name)

test('没保存前，勾上或取消一位，「全部」里的次序不变', () => {
  const before = names(arrangeFriends(contacts, { scope: 'all', selection: saved }))
  assert.deepEqual(before, ['老周', '小蓝', '七七', '阿宁', '木木'])
  const ticked = arrangeFriends(contacts, { scope: 'all', selection: { ...saved, 4: true } })
  assert.deepEqual(names(ticked), before)
  const unticked = arrangeFriends(contacts, { scope: 'all', selection: { ...saved, 1: false } })
  assert.deepEqual(names(unticked), before)
})

test('「已选」里取消勾选的人留在原位，新勾上的人也能看到', () => {
  const list = arrangeFriends(contacts, { scope: 'selected', selection: { ...saved, 1: false, 4: true } })
  assert.deepEqual(names(list), ['老周', '小蓝', '阿宁'])
})

test('保存后按新的已选重排，搜索仍认改名前的名字', () => {
  const after = contacts.map((c) => ({ ...c, selected: c.id === 4 || c.id === 2 }))
  const selection = Object.fromEntries(after.map((c) => [c.id, c.selected]))
  assert.deepEqual(names(arrangeFriends(after, { scope: 'all', selection })), ['小蓝', '阿宁', '老周', '七七', '木木'])
  assert.deepEqual(names(arrangeFriends(after, { scope: 'selected', selection })), ['小蓝', '阿宁'])
  assert.deepEqual(names(arrangeFriends(contacts, { scope: 'all', query: '木头', selection: saved })), ['木木'])
})

test('刚提交的任务并到最前，同一任务只留一条，不改原数据', () => {
  const data = { bound: true, jobs: [{ id: 'old', status: 'succeeded' }] }
  const next = mergeSparkJob(data, { id: 'new', status: 'queued', kind: 'dry_run' })
  assert.deepEqual(next.jobs.map((j) => j.id), ['new', 'old'])
  assert.equal(data.jobs.length, 1)
  const again = mergeSparkJob(next, { id: 'new', status: 'running', kind: 'dry_run' })
  assert.deepEqual(again.jobs.map((j) => `${j.id}:${j.status}`), ['new:running', 'old:succeeded'])
  assert.equal(mergeSparkJob(null, { id: 'x' }), null)
  assert.equal(mergeSparkJob(data, null), data)
})
