// Notebook 导入的转换规则（D-198）。DataFrame、SVG 等需要浏览器的部分不在这里测。
import assert from 'node:assert/strict'
import test from 'node:test'
import {
  convertNotebook, fillNotebookImages, missingNotebookImages, refillNotebookImages, uploadNotebookImages,
} from '../../src/data/notebookImport.js'

const PNG = 'iVBORw0KGgo='
const OTHER = 'AAAAAAAAAAA='
const image = (data = PNG) => ({ 'image/png': data })
const md = (source, attachments) => ({ cell_type: 'markdown', metadata: {}, source, attachments })
const code = (source, outputs = []) => ({ cell_type: 'code', metadata: {}, source, outputs })

function convert(cells, options) {
  return convertNotebook(JSON.stringify({ nbformat: 4, nbformat_minor: 5, metadata: {}, cells }), options)
}

/** 转换后的正文，图片占位换成 [图1]，方便比对。 */
function body(...cells) {
  const { markdown, images } = convert(cells)
  return images.reduce((text, { token }, index) => text.replaceAll(token, `[图${index + 1}]`), markdown)
}

test('没收尾的代码块只到本格为止', () => {
  assert.equal(body(md('```python\nx = 1'), md('## 标题')), '```python\nx = 1\n```\n\n## 标题')
  assert.equal(body(md('正文\n~~~~\na'), md('后')), '正文\n~~~~\na\n~~~~\n\n后')
  // 围栏后面什么都没有，是多打的一行。
  assert.equal(body(md('正文\n```'), md('后')), '正文\n\n后')
  assert.equal(body(md('- 项\n\n  ```js\n  a'), md('后')), '- 项\n\n  ```js\n  a\n  ```\n\n后')
  assert.equal(body(md('> ```\n> a\n\n后')), '> ```\n> a\n> ```\n\n后')
})

test('收好尾的代码原样保留', () => {
  for (const source of [
    '```html\n<div>\n  <img src="a.png">\n\n\n[1]: x\n</div>\n```',
    '````md\n```\n$ a $\n```\n````',
    '段落\n\n    $ a $ <div>\n\n    ![x](a.png)',
    '- 项\n\n  ```\n  <center>\n  ```\n- 二',
    '行内 `<div> $ a $ [^1]` 与 ``![x](a.png)``',
    '行内 ```foo``` 不是围栏',
    '跨行的 `代码\n$ a $` 结束',
  ]) assert.equal(body(md(source)), source)
})

test('没收尾的标签和注释不影响后面的单元格', () => {
  assert.equal(body(md('<div class="alert">\n提示 **重点**'), md('## 后')), '提示 **重点**\n\n## 后')
  assert.equal(body(md('<b>粗'), md('后')), '粗\n\n后')
  assert.equal(body(md('<a id="s1">\n\n段'), md('后')), '<a id="s1"></a>\n\n段\n\n后')
  assert.equal(body(md('<ul>\n<li>一'), md('后')), '<ul>\n<li>一\n</li></ul>\n\n后')
  assert.equal(body(md('正文\n\n<!-- 待补\n\n没写完'), md('后')), '正文\n\n<!-- 待补\n\n没写完-->\n\n后')
  assert.equal(body(md('<h2 align="center">标题\n\n段')), '<h2 align="center">标题</h2>\n\n段')
})

test('写完整的标签和普通尖括号不动', () => {
  for (const source of [
    'H<sub>2</sub>O <b>粗</b> <font color="red">红</font>',
    '比较 a<b 且 c>d，词元 <bos>、List<String>',
    '公式 $a<b>c$ 和 `<b>`',
    '<table>\n<tr><td><p>甲</p></td></tr>\n</table>',
    '<pre>\n  <div> $ a $\n\n\n  x\n</pre>',
    '<!-- <div> $ a $ -->',
  ]) assert.equal(body(md(source)), source)
})

test('两格用同样的编号时各指各的', () => {
  assert.equal(
    body(md('见[论文][1]、[1]。\n\n[1]: https://a.example/one "甲"'), md('见[代码][1]。\n\n[1]: https://b.example/two')),
    '见[论文](https://a.example/one "甲")、[1](https://a.example/one "甲")。\n\n见[代码](https://b.example/two)。',
  )
  assert.equal(body(md('甲[^1]\n\n[^1]: 一'), md('乙[^1]\n\n[^1]: 二')), '甲[^1]\n\n[^1]: 一\n\n乙[^1-2]\n\n[^1-2]: 二')
  const { markdown } = convert([md('甲[^1]\n\n[^1]: 一')], { existingBody: '原文[^1]\n\n[^1]: 已有' })
  assert.equal(markdown, '甲[^1-2]\n\n[^1-2]: 一')
})

test('不是引用的方括号不动', () => {
  assert.equal(body(md('$x[1]$ 与 `a[1]`、[2]、[x](u)[1]\n\n[1]: https://a.example')), '$x[1]$ 与 `a[1]`、[2]、[x](u)[1](https://a.example)')
  // 紧跟在文字后面的不是定义，照 Jupyter 的样子显示出来。
  assert.equal(body(md('参考：\n[1]: https://a.example')), '参考：\n&#91;1]: https://a.example')
  assert.equal(body(md('![图][p] [![图][p]][1]\n\n[p]: attachment:a.png\n[1]: https://a.example', { 'a.png': image() })), '[图1]\n\n [[图1]](https://a.example)')
})

test('相邻单元格的编号列表分开编号，接着编的不拆', () => {
  assert.equal(body(md('1. 甲\n2. 乙'), md('1. 丙')), '1. 甲\n2. 乙\n\n<!-- -->\n\n1. 丙')
  assert.equal(body(md('1. 甲\n2. 乙'), md('3. 丙')), '1. 甲\n2. 乙\n\n3. 丙')
  assert.equal(body(md('正文 1. 甲'), md('1. 丙')), '正文 1. 甲\n\n1. 丙')
})

test('居中、提示框和折叠块的内容照常排版', () => {
  const attachments = { 'a.png': image() }
  for (const source of [
    '<div align="center">\n  <img src="attachment:a.png" width="300">\n</div>',
    '<center><img src="attachment:a.png"></center>',
    '<p align=center>\n\n![](attachment:a.png)\n\n</p>',
    '<img\n  src="attachment:a.png"\n  width="300">',
  ]) assert.equal(body(md(`前\n\n${source}\n\n后`, attachments)), '前\n\n[图1]\n\n后')
  assert.equal(
    body(md('<details>\n<summary><b>点开</b></summary>\n\n**答案**\n\n```js\na\n```\n\n</details>\n\n后')),
    '**点开**\n\n**答案**\n\n```js\na\n```\n\n后',
  )
  assert.equal(body(md('<div id="toc" class="alert">\n    <p>缩进着写的</p>\n    - 甲\n      - 乙\n</div>')), '<a id="toc"></a>\n\n缩进着写的\n\n- 甲\n  - 乙')
  assert.equal(body(md('- 项\n  <div>甲</div>\n- 二')), '- 项\n  \n  甲\n  \n- 二'.replace(/\n {2}\n/g, '\n\n'))
})

test('表格、标题和链接里的图片留在原处', () => {
  const attachments = { 'a.png': image(), 'b.png': image(OTHER) }
  assert.equal(
    body(md('| 图 | 说明 |\n|---|---|\n| ![](attachment:a.png) | 甲 |\n| <img src="attachment:b.png"> | 乙 |', attachments)),
    '| 图 | 说明 |\n|---|---|\n| [图1] | 甲 |\n| [图2] | 乙 |',
  )
  assert.equal(body(md('图 | 说明\n--- | ---\n![](attachment:a.png) | $$x$$', attachments)), '图 | 说明\n--- | ---\n[图1] | $x$')
  assert.equal(body(md('[![](attachment:a.png)](https://a.example)', attachments)), '[[图1]](https://a.example)')
  assert.equal(body(md('<a href="u">\n<img src="attachment:a.png">\n</a>', attachments)), '<a href="u">[图1]</a>')
  assert.equal(body(md('## ![](attachment:a.png) 标题', attachments)), '## [图1] 标题')
  assert.equal(body(md('<table>\n<tr><td><img src="attachment:a.png"></td></tr>\n</table>', attachments)), '<table>\n<tr><td>[图1]</td></tr>\n</table>')
  assert.equal(body(md('文字![](attachment:a.png)文字', attachments)), '文字\n\n[图1]\n\n文字')
})

test('网络图片留下原图链接并计数', () => {
  const { markdown, stats, images } = convert([md([
    '![结构图](https://a.example/a_(1).png "标题")', '<img alt="乙" src="//a.example/b.png">',
    '[![徽章](https://a.example/c.svg)](https://a.example/x)', '![丁][d]\n\n[d]: https://a.example/d.png',
  ].join('\n\n'))])
  assert.equal(markdown, [
    '*（网络图片「结构图」未导入，[查看原图](<https://a.example/a_(1).png>)）*',
    '*（网络图片「乙」未导入，[查看原图](https://a.example/b.png)）*',
    '[徽章](https://a.example/x)',
    '*（网络图片「丁」未导入，[查看原图](https://a.example/d.png)）*',
  ].join('\n\n'))
  assert.equal(stats.remoteImages, 4)
  assert.equal(images.length, 0)
})

test('读不到的图片都留说明', () => {
  const { markdown, stats } = convert([md('![](img/a.png) ![](attachment:x.png) ![](data:image/bmp;base64,AAAA)')])
  assert.equal(stats.localImages, 3)
  assert.doesNotMatch(markdown, /base64/)
})

test('同一张图只传一次', () => {
  const { images, markdown } = convert([
    md('![](attachment:a.png)', { 'a.png': image() }), md('![](attachment:b.png)', { 'b.png': image() }),
    code('x', [{ output_type: 'display_data', data: { 'image/png': PNG } }, { output_type: 'display_data', data: { 'image/png': OTHER } }]),
  ])
  assert.equal(images.length, 2)
  assert.equal(markdown.split(images[0].token).length, 4)
})

const sample = (count) => convert(Array.from({ length: count }, (_, index) => md('![](attachment:a.png)', { 'a.png': image(btoa(`图${index}`.repeat(1).replace('图', 'i'))) })))
const toFile = async (item) => item.name

test('次数用完就停，失败的可以按原位补回', async () => {
  const { images, markdown } = sample(5)
  let calls = 0
  const limited = await uploadNotebookImages(images, {
    toFile,
    upload: async () => {
      calls += 1
      if (calls > 2) throw Object.assign(new Error('操作太频繁，请稍后再试。'), { status: 429 })
      return { data: { id: calls } }
    },
  })
  assert.equal(calls, 3)
  assert.equal(limited.media.size, 2)
  assert.deepEqual(limited.failures.map(({ reason, retryable }) => [reason, retryable]), Array(3).fill(['操作太频繁，请稍后再试。', true]))

  const partial = fillNotebookImages(markdown, images, limited.media, '我的*笔记|1.ipynb')
  assert.equal(partial, [
    '[[ym-media:1]]', '[[ym-media:2]]', ...[3, 4, 5].map((index) => `*（「我的 笔记 1」第 ${index} 张图片未能导入）*`),
  ].join('\n\n'))

  // 作者改过正文：删了第 4 张的说明，第 5 张挪到了前面。
  const edited = '*（「我的 笔记 1」第 5 张图片未能导入）*\n\n新写的\n\n*（「我的 笔记 1」第 3 张图片未能导入）*'
  const missing = missingNotebookImages(edited, limited.failures.map((failure) => failure.image), '我的*笔记|1.ipynb')
  assert.deepEqual(missing, [images[2], images[4]])
  const retried = await uploadNotebookImages(missing, { toFile, upload: async (name) => ({ data: { id: name } }) })
  assert.equal(refillNotebookImages(edited, retried.media, '我的*笔记|1.ipynb'), '[[ym-media:notebook-image-5]]\n\n新写的\n\n[[ym-media:notebook-image-3]]')
})

test('单张图有问题时继续传后面的，也不提供重试', async () => {
  const { images } = sample(3)
  const result = await uploadNotebookImages(images, {
    toFile: async (item) => { if (item === images[0]) throw new Error('bad'); return item.name },
    upload: async (name) => {
      if (name.endsWith('2')) throw Object.assign(new Error('图片不得超过 15 MB。'), { status: 413 })
      return { data: { id: 9 } }
    },
  })
  assert.deepEqual(result.failures.map(({ reason, retryable }) => [reason, retryable]), [['图片内容无法识别。', false], ['图片不得超过 15 MB。', false]])
  assert.equal(result.media.size, 1)
})

test('取消后不再上传', async () => {
  const { images } = sample(3)
  const controller = new AbortController()
  let calls = 0
  const result = await uploadNotebookImages(images, {
    toFile, signal: controller.signal, upload: async () => { calls += 1; controller.abort(); throw new Error('已取消') },
  })
  assert.equal(calls, 1)
  assert.equal(result.failures.length, 0)
})

test('写坏的内容不会让转换卡住', () => {
  const started = performance.now()
  for (const source of ['<img src="a '.repeat(5000), `${'> '.repeat(400)}x\n\n[^1]: 注`, '[a '.repeat(20000), '<a '.repeat(10000), '$ a '.repeat(10000)]) convert([md(source)])
  assert.ok(performance.now() - started < 3000)
})
