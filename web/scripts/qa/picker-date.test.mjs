import assert from 'node:assert/strict'
import test from 'node:test'
import { beijingDateTime, monthDays, shiftDate } from '../../src/data/pickerDate.js'
import { studioPostChanges, studioPostForm } from '../../src/data/studioDraft.js'

test('北京时间跨年，打开未设置的记录时间不会补写当前时间', () => {
  assert.equal(beijingDateTime(Date.parse('2026-12-31T16:05:59Z')), '2027-01-01T00:05')
  const form = studioPostForm(null, 'note')
  assert.equal(form.occurred_at, '')
  assert.deepEqual(studioPostChanges(null, form, []), {})
})

test('随记重新打开保持北京时间，修改后提交分钟和偏移量，清除时回到发布时间', () => {
  const post = { occurred_at: '2026-12-13T11:54:00Z' }
  const form = studioPostForm(post, 'note')
  assert.equal(form.occurred_at, '2026-12-13T19:54')
  assert.deepEqual(studioPostChanges(post, form, []), {})
  form.occurred_at = '2028-02-29T00:09'
  assert.deepEqual(studioPostChanges(post, form, []), { occurred_at: '2028-02-29T00:09:00+08:00' })
  form.occurred_at = ''
  assert.deepEqual(studioPostChanges(post, form, []), { occurred_at: null })
})

test('月历从周日开始，跨年补齐相邻月份，六行月份不漏最后一天', () => {
  const days = monthDays('2026-12')
  assert.equal(days[0], '2026-11-29')
  assert.equal(days[14], '2026-12-13')
  assert.equal(days.at(-1), '2027-01-09')
  assert.equal(monthDays('2026-08')[36], '2026-08-31')
  assert.equal(monthDays('2026-02')[0], '2026-02-01')
})

test('日历在月末、闰日、夏令时切换与四位年份边界上移动', () => {
  assert.equal(shiftDate('2028-01-31', { months: 1 }), '2028-02-29')
  assert.equal(shiftDate('2028-02-29', { months: -12 }), '2027-02-28')
  assert.equal(shiftDate('2026-12-31', { days: 1 }), '2027-01-01')
  assert.equal(shiftDate('2026-03-08', { days: 1 }), '2026-03-09')
  assert.equal(shiftDate('2026-11-01', { days: -1 }), '2026-10-31')
  assert.equal(shiftDate('0001-01-01', { days: -1 }), null)
  assert.equal(shiftDate('9999-12-31', { months: 1 }), null)
})
