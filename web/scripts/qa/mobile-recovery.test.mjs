import assert from 'node:assert/strict'
import test from 'node:test'
import { publishStudioPost } from '../../src/api/studio.js'
import { acquireImageUrl, onImageRecovery, peekImageUrl, preloadImage, releaseImageUrl } from '../../src/media/imageCache.js'

test('发布超时会停止等待，不能自动再发一次', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const sent = []
  t.mock.method(globalThis, 'fetch', (path, { method, signal }) => new Promise((_, reject) => {
    sent.push({ path, method, signal })
    signal.addEventListener('abort', () => reject(signal.reason), { once: true })
  }))
  const request = publishStudioPost(15, { expected_version: 3 })
  t.mock.timers.tick(12_000)
  await assert.rejects(request, { code: 'NETWORK_ERROR' })
  t.mock.timers.tick(60_000)
  assert.equal(sent.length, 1)
  assert.equal(sent[0].method, 'POST')
  assert.equal(sent[0].path, '/api/v1/posts/15/publish')
  assert.equal(sent[0].signal.aborted, true)
})

function images(t) {
  const original = globalThis.window
  t.mock.timers.enable({ apis: ['setTimeout'] })
  globalThis.window = globalThis
  t.after(() => {
    t.mock.timers.tick(10 * 60_000)
    if (original === undefined) delete globalThis.window
    else globalThis.window = original
  })
  const inflight = new Map()
  t.mock.method(globalThis, 'fetch', (path, { signal }) => new Promise((resolve, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason), { once: true })
    inflight.set(path, {
      signal,
      fail: () => reject(new Error('offline')),
      finish: () => resolve(new Response('photo', { headers: { 'Content-Type': 'image/jpeg' } })),
    })
  }))
  return inflight
}

const photo = n => '/api/v1/uploads/images/' + n

test('当前预览可以越过等待的邻图，取消预取不影响仍在看的图片', async t => {
  const requests = images(t)
  const cancel = new AbortController()
  for (let i = 1; i <= 6; ++i) preloadImage(photo(i), cancel.signal)
  assert.equal(requests.size, 4)
  const current = acquireImageUrl(photo(6), { urgent: true })
  const shared = acquireImageUrl(photo(2))
  requests.get(photo(1)).finish()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(requests.has(photo(5)), false)
  assert.equal(requests.has(photo(6)), true)
  cancel.abort()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(requests.get(photo(3)).signal.aborted, true)
  for (const n of [2, 6]) {
    assert.equal(requests.get(photo(n)).signal.aborted, false)
    requests.get(photo(n)).finish()
  }
  for (const url of await Promise.all([current, shared])) releaseImageUrl(url)
})

test('同一张照片重新取得后通知失败的正文，只在订阅期间通知', async t => {
  const requests = images(t)
  const path = photo(7)
  const first = acquireImageUrl(path)
  requests.get(path).fail()
  await assert.rejects(first)
  assert.equal(peekImageUrl(path), null)
  const updates = []
  const stop = onImageRecovery(path, () => updates.push(peekImageUrl(path)))
  onImageRecovery(path, () => updates.push('已离开'))()
  const second = acquireImageUrl(path)
  requests.get(path).finish()
  const url = await second
  stop()
  assert.deepEqual(updates, [url])
  releaseImageUrl(url)
})
