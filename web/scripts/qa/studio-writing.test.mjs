import assert from 'node:assert/strict'
import test from 'node:test'
import { extractMarkdownOutline } from '../../src/content/markdownEditing.js'
import { acknowledgedForm, hasStudioPostChanges, studioPostChanges, studioPostForm } from '../../src/data/studioDraft.js'
import { previewSection } from '../../src/ui/usePreviewPosition.js'

test('预览按光标上方的同级标题定位，区分重名并忽略代码块', () => {
  const source = [
    '# 题名', '', '## 练习', '', '例一', '', '~~~md', '## 练习', '~~~', '',
    '## 练习', '', '例二', '', '##### 说明', '', '注释',
  ].join('\n')
  const outline = extractMarkdownOutline(source)
  const headings = [
    { level: 1, text: '题名', id: null },
    { level: 2, text: '练习', id: 'ex1' },
    { level: 2, text: '练习', id: 'ex2' },
    { level: 5, text: '说明', id: 'hint' },
  ]
  assert.equal(previewSection(outline, headings, 0), null)
  assert.equal(previewSection(outline, headings, 3), null)
  assert.equal(previewSection(outline, headings, source.indexOf('~~~\n')), 'ex1')
  assert.equal(previewSection(outline, headings, source.indexOf('例二')), 'ex2')
  assert.equal(previewSection(outline, headings, source.length), 'hint')
})

test('标题有显式锚点或格式差异时，优先匹配文字，数量不符时不猜位置', () => {
  const outline = extractMarkdownOutline('引子\n\n## 标题 {#ym-h-section}\n\n### $x$')
  const headings = [
    { level: 2, text: '标题', id: 'ym-h-section' },
    { level: 2, text: '附加标题', id: 'extra' },
    { level: 3, text: 'x', id: 'math' },
  ]
  assert.equal(previewSection(outline, headings, 1), null)
  assert.equal(previewSection(outline, headings, outline[0].charOffset), 'ym-h-section')
  assert.equal(previewSection(outline, headings, outline[1].charOffset), 'math')
  assert.equal(previewSection(outline, [...headings, { level: 3, text: 'y', id: 'other' }], 100), null)
})

test('题图、正文图和新上传的图片只提交修改过的替代文字', () => {
  const post = { cover_media_id: 7, cover_media: { id: 7, alt_text: '溪水' }, bound_media: [{ id: 8, alt_text: '海' }] }
  const form = studioPostForm(post, 'article')
  form.image_alt_texts = { 7: ' 溪水 ', 8: '', 9: ' 树影 ', 10: '已移除' }
  assert.deepEqual(studioPostChanges(post, form, [{ id: 9 }]), {
    image_alt_texts: { 8: '', 9: '树影' }, attach_image_ids: [9],
  })
  form.image_alt_texts[8] = '海'
  assert.deepEqual(studioPostChanges(post, form, []), {})
})

test('存稿回执不吃掉首尾空格，也不因此反复存稿', () => {
  const saved = { title: 'Hello', body: '  正文 \n\n', summary: '导语', location: null, bound_media: [{ id: 8, alt_text: 'Blue' }, { id: 9, alt_text: '海' }] }
  const form = { ...studioPostForm(null), title: 'Hello ', body: '  正文 \n\n', summary: ' 导语', location: ' ', image_alt_texts: { 8: 'Blue ', 9: '海' } }
  const merged = acknowledgedForm(saved, form, form)
  assert.deepEqual([merged.title, merged.body, merged.summary, merged.location], ['Hello ', '  正文 \n\n', ' 导语', ' '])
  assert.deepEqual(merged.image_alt_texts, { 8: 'Blue ' })
  assert.equal(hasStudioPostChanges(saved, merged, []), false)
})

test('存稿回执保留提交后新写的字段，其余以服务器为准', () => {
  const submitted = { ...studioPostForm(null), title: 'Hello ', slug: 'a' }
  const current = { ...submitted, title: 'Hello world', body: '等回执时写的' }
  const merged = acknowledgedForm({ title: 'Hello', slug: 'a-2', body: '' }, submitted, current)
  assert.deepEqual([merged.title, merged.body, merged.slug], ['Hello world', '等回执时写的', 'a-2'])
  assert.equal(acknowledgedForm({ slug: 'a-2' }, submitted, submitted, new Set(['slug'])).slug, 'a')
})

test('随记的标题和地点同样保留空格，不混入文章字段', () => {
  const form = { ...studioPostForm(null, 'note'), title: 'Blue ', location: 'West ' }
  const merged = acknowledgedForm({ title: 'Blue', location: 'West' }, form, form)
  assert.deepEqual([merged.title, merged.location, 'summary' in merged], ['Blue ', 'West ', false])
})
