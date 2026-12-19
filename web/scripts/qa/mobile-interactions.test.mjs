import assert from 'node:assert/strict'
import test from 'node:test'
import { guardHistory, warnBeforeLeaving } from '../../src/app/leaveGuard.js'
import { lineOffsetAt } from '../../src/content/markdownEditing.js'
import { inkLines } from '../../src/content/markdownInk.js'
import { createRequestId } from '../../src/data/requestId.js'
import { searchQueryLength, suggestionQuery } from '../../src/data/useSearch.js'
import { stepDraftInput } from '../../src/ui/useDraftInput.js'
import { noteInsets } from '../../src/ui/noteViewport.js'
import { followWritingCaret, isUnzoomed, keyboardInsets } from '../../src/ui/writingCaret.js'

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

test('输入法状态机兜底安卓漏发 compositionend、Safari 先落字与失焦提交', () => {
  const init = text => ({ marked: null, composing: false, lastCommitted: text })
  // 1. 标准中文输入：组字期不提交，确认后提交一次。
  let s = stepDraftInput(init('窗外'), { type: 'start', text: '窗外' })
  s = stepDraftInput(s, { type: 'change', text: '窗外yu', isComposing: true })
  assert.equal(s.commit, null)
  assert.equal(s.marked, '窗外yu')
  s = stepDraftInput(s, { type: 'end', text: '窗外雨' })
  assert.equal(s.commit, '窗外雨')
  assert.equal(s.marked, null)

  // 2. Safari 先发 isComposing=false 的 change，同帧再发 compositionend：不重复提交。
  s = stepDraftInput(init(''), { type: 'start', text: '' })
  s = stepDraftInput(s, { type: 'change', text: 'hua', isComposing: true })
  s = stepDraftInput(s, { type: 'change', text: '花', isComposing: false })
  assert.equal(s.commit, '花')
  assert.equal(s.marked, null)
  s = stepDraftInput(s, { type: 'end', text: '花' })
  assert.equal(s.commit, null)

  // 3. 安卓 Gboard 未发 start/end 直接发 isComposing=true，随后非组字输入不会卡死。
  s = stepDraftInput(init(''), { type: 'change', text: 'hel', isComposing: true })
  assert.equal(s.commit, null)
  s = stepDraftInput(s, { type: 'change', text: 'hello ', isComposing: false })
  assert.equal(s.commit, 'hello ')
  assert.equal(s.marked, null)
  assert.equal(s.composing, false)

  // 4. 安卓/微信失焦时漏发 compositionend：blur 兜底提交并清掉 marked。
  s = stepDraftInput(init('旧'), { type: 'start', text: '旧' })
  s = stepDraftInput(s, { type: 'change', text: '旧字', isComposing: true })
  s = stepDraftInput(s, { type: 'blur', text: '旧字' })
  assert.equal(s.commit, '旧字')
  assert.equal(s.marked, null)
  assert.equal(s.composing, false)

  // 5. 合成事件缺少 isComposing 字段时沿用 composing 状态。
  s = stepDraftInput(init('A'), { type: 'start', text: 'A' })
  s = stepDraftInput(s, { type: 'change', text: 'Ani', isComposing: undefined })
  assert.equal(s.commit, null)
  assert.equal(s.marked, 'Ani')
  s = stepDraftInput(s, { type: 'end', text: 'A' })
  assert.equal(s.commit, null)
})

test('iOS 视口极小浮点漂移仍按未缩放处理，真正放大时继续让给浏览器平移', () => {
  assert.equal(isUnzoomed(1), true)
  assert.equal(isUnzoomed(1.0001), true)
  assert.equal(isUnzoomed(0.9999), true)
  assert.equal(isUnzoomed(1.25), false)
  assert.deepEqual(keyboardInsets({ scale: 1.0001, height: 340, offsetTop: 20 }, 844), { keyboard: 504, inset: 484 })
  assert.deepEqual(noteInsets({ scale: 0.9998, height: 340, offsetTop: 20 }, 844), { top: 20, bottom: 484, keyboard: 504 })
  assert.equal(followWritingCaret({ top: 340, bottom: 372 }, { top: 0, height: 440, scale: 1.0001 }, { top: 0, height: 360, scale: 0.9999 }, 56, 60), true)
})

test('着墨增量缓存与无缓存结果完全一致，并复用未变普通行的对象引用', () => {
  const cache = { normal: null }
  const first = [
    '# 标题',
    '',
    '普通中文段落。',
    '含 `code` 与 **强调** 和 $x+1$ 与 [链接](https://a.test)',
    '[[ym-media:12]]',
    '```js',
    'const x = 1',
    '```',
    '$$',
    'E = mc^2',
    '$$',
    '> 引用行',
    '- 列表项',
    '| a | b |',
  ].join('\n')
  const r1 = inkLines(first, cache)
  assert.deepEqual(r1, inkLines(first))

  const second = first.replace('普通中文段落。', '普通中文段落。\n新增的一行')
  const r2 = inkLines(second, cache)
  assert.deepEqual(r2, inkLines(second))
  assert.equal(r2[0], r1[0])
  assert.equal(r2[2], r1[2])
  assert.equal(r2[12], r1[11])

  // 拆开围栏时，原本普通行落进代码块，结果仍与全量解析一致。
  const brokenFence = second.replace('```\n$$', '$$')
  assert.deepEqual(inkLines(brokenFence, cache), inkLines(brokenFence))
})

test('lineOffsetAt 零分配定位行号与列偏移', () => {
  assert.deepEqual(lineOffsetAt('', 0), { line: 0, column: 0 })
  assert.deepEqual(lineOffsetAt('abc', 2), { line: 0, column: 2 })
  assert.deepEqual(lineOffsetAt('a\nb\n\nc', 0), { line: 0, column: 0 })
  assert.deepEqual(lineOffsetAt('a\nb\n\nc', 1), { line: 0, column: 1 })
  assert.deepEqual(lineOffsetAt('a\nb\n\nc', 2), { line: 1, column: 0 })
  assert.deepEqual(lineOffsetAt('a\nb\n\nc', 4), { line: 2, column: 0 })
  assert.deepEqual(lineOffsetAt('a\nb\n\nc', 6), { line: 3, column: 1 })
})
