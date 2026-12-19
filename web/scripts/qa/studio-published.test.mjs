import assert from 'node:assert/strict'
import test from 'node:test'
import { bookFrames } from '../../src/motion/bookOpening.js'
import { articleSaveFeedback, audienceChange, publishedLead, seriesCount } from '../../src/data/studioPublished.js'

const lead = (body, extra) => publishedLead({ body, content_format: 'markdown', ...extra })

test('写了导语就用导语', () => {
  assert.equal(lead('正文第一段。', { summary: ' 一句\n导语 ' }), '一句 导语')
})

test('跳过标题、图片、代码、公式块和表格，取第一段能读的文字', () => {
  assert.equal(lead('## 评测数据集\n在大模型的**评测**过程中，使用[标准化](https://a.b)的评测集。\n\n第二段。'),
    '在大模型的评测过程中，使用标准化的评测集。')
  const body = [
    '# 标题', '![图](a.png)', '[[ym-media:12]]', '```python\nprint("不是正文")\n\nx = 1\n```',
    '$$\na = b\n$$', '| 甲 | 乙 |\n| --- | --- |\n| 1 | 2 |', '---', '- `MMLU` 测的是知识面。',
  ].join('\n\n')
  assert.equal(lead(body), 'MMLU 测的是知识面。')
})

test('带行内公式的段落让给下一段，全文都不合适时留空', () => {
  assert.equal(lead('设 $\\mathbf{q}$ 为查询。\n\n先看整体。'), '先看整体。')
  assert.equal(lead('```js\n没写完的代码块'), '')
  assert.equal(lead(''), '')
})

test('下划线、乘号和价格不当成记号删掉', () => {
  assert.equal(lead('变量 max_new_tokens 取 2 * 3 * 4，花了 $5。'), '变量 max_new_tokens 取 2 * 3 * 4，花了 $5。')
})

test('纯文本原样取第一段', () => {
  assert.equal(publishedLead({ content_format: 'plain', body: '\n# 不是标题\n\n后文' }), '# 不是标题')
})

test('只有已发布的稿子换了可见范围才算公开或收回', () => {
  const open = { status: 'published', visibility: 'public' }
  const kept = { status: 'published', visibility: 'private' }
  assert.equal(audienceChange(kept, 'public'), 'opened')
  assert.equal(audienceChange(open, 'private'), 'closed')
  assert.equal(audienceChange(open, 'public'), null)
  assert.equal(audienceChange({ status: 'draft', visibility: 'private' }, 'public'), null)
  assert.equal(audienceChange(null, 'public'), null)
})

test('已发布文章手动保存改动才提示更新，切换可见范围优先说明公开或收回', () => {
  const open = { status: 'published', visibility: 'public' }
  const kept = { status: 'published', visibility: 'private' }
  const edit = { mode: 'manual', dirty: true }
  assert.equal(articleSaveFeedback(open, 'public', edit), 'updated')
  assert.equal(articleSaveFeedback(kept, 'private', edit), 'updated')
  assert.equal(articleSaveFeedback(kept, 'public', edit), 'opened')
  assert.equal(articleSaveFeedback(open, 'private', edit), 'closed')
  assert.equal(articleSaveFeedback(open, 'public', { mode: 'manual', dirty: false }), null)
  assert.equal(articleSaveFeedback({ status: 'archived' }, 'public', edit), null)
})

test('草稿存稿不翻书，首次发布即使已经存过稿也要翻书', () => {
  for (const draft of [null, { status: 'draft', visibility: 'private' }]) {
    assert.equal(articleSaveFeedback(draft, 'public', { mode: 'manual', dirty: true }), null)
    assert.equal(articleSaveFeedback(draft, 'public', { mode: 'auto', dirty: true }), null)
    assert.equal(articleSaveFeedback(draft, 'public', { mode: 'publish', dirty: false }), 'published')
    assert.equal(articleSaveFeedback(draft, 'public', { mode: 'verify', dirty: true }), 'published')
  }
})

test('整串的篇数把自己算进去，没串过就是 0', () => {
  assert.equal(seriesCount({ continuation: { chain_posts: [{ id: 2 }, { id: 3 }] } }), 3)
  assert.equal(seriesCount({ continuation: { chain_posts: [] } }), 0)
  assert.equal(seriesCount({}), 0)
})

for (const stacked of [false, true]) {
  const axis = stacked ? 'Y' : 'X'
  const length = stacked ? 310 : 344
  const { spine, bands, cast, edge } = bookFrames(length, length * 6, stacked)

  test(`小书${stacked ? '上掀' : '左翻'}时先抬外沿，书脊在纸面落下前停稳`, () => {
    assert.equal(spine[0].transform, `translate${axis}(-25%)`)
    assert.equal(spine.at(-1).transform, `translate${axis}(0%)`)
    assert.deepEqual(spine[2], spine[0])
    assert.notDeepEqual(edge[2], edge[0])
    assert.deepEqual(spine.at(-3), spine.at(-1))
    assert.notDeepEqual(edge.at(-3), edge.at(-1))
    assert.equal(cast[0].transform, `scale${axis}(0.5)`)
    assert.equal(cast.at(-1).transform, `scale${axis}(1)`)
  })

  test(`沿 ${axis} 轴展开时各段从外沿到书脊依次换面，正侧面仍能看见弧度`, () => {
    const flips = bands.map(band => band.flipAt)
    assert.ok(flips.at(-1) < .5 && flips[0] > .5)
    for (const [i, band] of bands.entries()) {
      assert.ok(band.flipAt > 0 && band.flipAt < 1)
      if (i) assert.ok(band.flipAt < flips[i - 1])
      assert.equal(band.poses.length, spine.length)
      assert.ok(band.poses.every(pose => !/Infinity|NaN/.test(pose.transform)))
    }
  })
}
