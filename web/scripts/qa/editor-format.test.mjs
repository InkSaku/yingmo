import assert from 'node:assert/strict'
import test from 'node:test'
import { applyMarkdownFormat } from '../../src/content/markdownEditing.js'
import { inkLines } from '../../src/content/markdownInk.js'
import { reflowScrollDelta } from '../../src/ui/writingCaret.js'

function toggle({ body, start, end }, action = 'inlineCode') {
  return applyMarkdownFormat(body, start, end, action)
}

test('只包住选中的 AddNorm，原句中的空格、标点和同名词不变', () => {
  const body = '自注意力加 AddNorm，以及 FFN 加 AddNorm。'
  const start = body.lastIndexOf('AddNorm')
  const range = { body, start, end: start + 7 }
  const code = toggle(range)
  assert.equal(code.body, '自注意力加 AddNorm，以及 FFN 加 `AddNorm`。')
  assert.equal(code.body.slice(code.start, code.end), 'AddNorm')
  assert.deepEqual(toggle(code), range)
  assert.deepEqual(toggle({ body: code.body, start, end: start + 9 }), range)
  assert.deepEqual(toggle({ ...range, start: start - 1 }), code)
})

test('已有反引号时选用更长的记号，包含边界空格的写法也能还原', () => {
  for (const text of ['a`b', 'x``y', '`开头', '末尾`', '`', '`x` 和 `y`']) {
    const range = { body: '先 ' + text + '。', start: 2, end: 2 + text.length }
    const code = toggle(range)
    assert.deepEqual(toggle(code), range)
    const parts = inkLines(code.body)[0].parts
    assert.equal(parts.map(part => part.text).join(''), code.body)
    assert.equal(parts.find(part => part.kind === 'code').text, code.body.slice(2, -1))
  }
})

test('多行选区用代码块，原有围栏和各行缩进保留', () => {
  const body = '  x\n```\n  y'
  const range = { body, start: 0, end: body.length }
  assert.equal(toggle(range), null)
  assert.equal(toggle(range, 'inlineMath'), null)
  const code = toggle(range, 'code')
  assert.equal(code.body, '````\n' + body + '\n````')
  assert.equal(code.body.slice(code.start, code.end), body)
})

test('行内公式和独立公式使用不同的记号，无选区时可直接替换占位字', () => {
  const range = { body: '设 x_i 为变量。', start: 2, end: 5 }
  const inline = toggle(range, 'inlineMath')
  assert.equal(inline.body, '设 $x_i$ 为变量。')
  assert.deepEqual(toggle(inline, 'inlineMath'), range)
  assert.equal(toggle(range, 'math').body, '设 \n\n$$\nx_i\n$$\n\n 为变量。')
  const code = toggle({ body: '。', start: 0, end: 0 })
  assert.deepEqual(code, { body: '`代码`。', start: 1, end: 3 })
})

test('紧挨数字时使用括号公式，不把金额当公式', () => {
  const range = { body: 'x2，$5 和 $6。', start: 0, end: 1 }
  const inline = toggle(range, 'inlineMath')
  assert.equal(inline.body, '\\(x\\)2，$5 和 $6。')
  assert.deepEqual(toggle(inline, 'inlineMath'), range)
  assert.deepEqual(inkLines(inline.body)[0].parts.filter(part => part.kind === 'math').map(part => part.text), ['\\(x\\)'])
})

test('换字体或栏宽只找回被移出屏幕的当前行，主动翻阅时保留阅读位置', () => {
  const moved = { localTop: 36000, top: -3760, bottom: -3740, height: 20 }
  assert.equal(reflowScrollDelta(moved, 40010, 60, 840), -4000)
  assert.equal(reflowScrollDelta(moved, 37500, 60, 840), 0)
  assert.equal(reflowScrollDelta({ ...moved, top: 210, bottom: 230 }, 36020, 60, 840), 0)
})
