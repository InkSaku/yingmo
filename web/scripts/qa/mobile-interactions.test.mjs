import assert from 'node:assert/strict'
import test from 'node:test'
import { guardHistory, warnBeforeLeaving } from '../../src/app/leaveGuard.js'
import { createRequestId } from '../../src/data/requestId.js'
import { searchQueryLength, suggestionQuery } from '../../src/data/useSearch.js'
import { followWritingCaret } from '../../src/ui/writingCaret.js'

test('离开时检查刚写的内容，写入失败可取消后退，恢复后不再拦截', t => {
  const calls = []
  const original = globalThis.window
  const browser = new EventTarget()
  browser.history = { state: { idx: 3 }, go: delta => calls.push(delta) }
  browser.confirm = text => { calls.push(text); return false }
  globalThis.window = browser
  let message = ''
  const release = warnBeforeLeaving(() => message)
  t.after(() => {
    release()
    if (original === undefined) delete globalThis.window
    else globalThis.window = original
  })
  const back = { state: { idx: 1 }, stopImmediatePropagation: () => calls.push('stop') }
  message = '本机写入失败'
  guardHistory(back)
  assert.deepEqual(calls, [message, 'stop', 2])
  assert.equal(browser.dispatchEvent(new Event('beforeunload', { cancelable: true })), false)
  message = ''
  guardHistory(back)
  assert.equal(calls.length, 3)
  assert.equal(browser.dispatchEvent(new Event('beforeunload', { cancelable: true })), true)
})

test('键盘变高只补偿被压住的行，读到上文、缩放和键盘收起时保持原位', () => {
  const from = { top: 0, height: 440, scale: 1 }
  const to = { ...from, height: 408 }
  const follow = (y, a = from, b = to) => followWritingCaret({ top: y, bottom: y + 32 }, a, b, 57, 66)
  assert.equal(follow(336), true)
  assert.equal(follow(1246), false)
  assert.equal(follow(392), false)
  assert.equal(follow(290), false)
  assert.equal(follow(80, from, { ...to, top: 150 }), true)
  assert.equal(follow(336, from, { ...to, scale: 2 }), false)
  assert.equal(follow(336, to, from), false)
})

test('建议可直接搜索，长标题截取完整字符，保留末尾命中的词', () => {
  assert.equal(suggestionQuery('最后一班车', '班车'), '最后一班车')
  const title = '下雨了🌧'.repeat(35) + 'Station'
  for (const word of ['雨', '🌧', 'STATION']) {
    const query = suggestionQuery(title, word)
    assert.equal(searchQueryLength(query), 100)
    assert.ok(query.toLowerCase().includes(word.toLowerCase()))
    assert.ok(title.includes(query))
    assert.ok(query.isWellFormed())
  }
})

test('没有 randomUUID 的手机浏览器也可以为草稿和照片生成独立标识', t => {
  const original = Object.getOwnPropertyDescriptor(globalThis.crypto, 'randomUUID')
  Object.defineProperty(globalThis.crypto, 'randomUUID', { configurable: true, value: undefined })
  t.after(() => {
    if (original) Object.defineProperty(globalThis.crypto, 'randomUUID', original)
    else delete globalThis.crypto.randomUUID
  })
  const first = createRequestId()
  assert.match(first, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
  assert.notEqual(createRequestId(), first)
})
