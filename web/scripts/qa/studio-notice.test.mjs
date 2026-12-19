import assert from 'node:assert/strict'
import test from 'node:test'
import { studioNoticeProgress } from '../../src/data/studioNotice.js'
import { uploadVisualRatio } from '../../src/data/useStudioUpload.js'

test('单文件上传字节比例留出后端转码收尾空间，无效值退回不确定态', () => {
  assert.equal(uploadVisualRatio(null), null)
  assert.equal(uploadVisualRatio(undefined), null)
  assert.equal(uploadVisualRatio(Number.NaN), null)
  assert.equal(uploadVisualRatio(0), 0.04)
  assert.equal(uploadVisualRatio(0.5), 0.47)
  assert.equal(uploadVisualRatio(1), 0.9)
  assert.equal(uploadVisualRatio(1.4), 0.9)
  assert.equal(uploadVisualRatio(-0.2), 0.04)
})

test('非 busy 提示不产生进度条与读数', () => {
  assert.deepEqual(studioNoticeProgress(null), {
    busy: false, determinate: false, scale: null, count: null, percent: null,
  })
  assert.deepEqual(studioNoticeProgress({ message: '题图已换好。' }), {
    busy: false, determinate: false, scale: null, count: null, percent: null,
  })
  assert.deepEqual(studioNoticeProgress({ tone: 'error', message: '没传上去' }), {
    busy: false, determinate: false, scale: null, count: null, percent: null,
  })
})

test('单文件无字节比例时走不确定流动墨线', () => {
  assert.deepEqual(studioNoticeProgress({ tone: 'busy', message: '正在上传题图', current: 1, total: 1, ratio: null }), {
    busy: true, determinate: false, scale: null, count: null, percent: null,
  })
})

test('单文件拿到字节比例后输出比例与百分比', () => {
  const result = studioNoticeProgress({ tone: 'busy', message: '正在上传题图', current: 1, total: 1, ratio: 0.58 })
  assert.equal(result.busy, true)
  assert.equal(result.determinate, true)
  assert.equal(result.scale, 0.58)
  assert.equal(result.count, null)
  assert.equal(result.percent, 58)
})

test('多文件任务优先展示补零计数，并结合当前文件比例推进墨线', () => {
  const withoutSub = studioNoticeProgress({ tone: 'busy', message: '正在上传图片', current: 2, total: 5 })
  assert.equal(withoutSub.determinate, true)
  assert.deepEqual(withoutSub.count, { current: '02', total: '05' })
  assert.equal(withoutSub.percent, null)
  assert.ok(withoutSub.scale > 0.25 && withoutSub.scale < 0.35)

  const withSub = studioNoticeProgress({ tone: 'busy', message: '正在上传图片', current: 3, total: 5, ratio: 0.8 })
  assert.deepEqual(withSub.count, { current: '03', total: '05' })
  assert.ok(Math.abs(withSub.scale - 0.56) < 0.001)
})
