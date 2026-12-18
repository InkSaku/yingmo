import assert from 'node:assert/strict'
import test from 'node:test'
import { coverFileError, coverTransferFiles, readCoverClipboard } from '../../src/data/useStudioUpload.js'

const photo = new File(['sample'], '岸边.png', { type: 'image/png' })
const fileItem = { kind: 'file', getAsFile: () => photo }

test('题图只收一张图片，文件管理器没给类型时仍可按文件名识别', () => {
  assert.equal(coverFileError([photo]), '')
  assert.equal(coverFileError([new File([], '山海.JPG')]), '')
  assert.equal(coverFileError([new File([], '山海.heic')]), '')
  assert.match(coverFileError([photo, photo]), /一张/)
  assert.match(coverFileError([new File([], '附件.pdf', { type: 'application/pdf' })]), /格式/)
})

test('拖放和粘贴优先用文件列表，只有剪贴板项时也能取图，不上传网址', () => {
  const link = { kind: 'string', type: 'text/uri-list' }
  assert.deepEqual(coverTransferFiles({ files: [photo], items: [fileItem] }), [photo])
  assert.deepEqual(coverTransferFiles({ files: [], items: [link, fileItem, { kind: 'file', getAsFile: () => null }] }), [photo])
  assert.match(coverFileError(coverTransferFiles({ files: [], items: [link] })), /图片本身/)
})

test('触屏粘贴只读一张图片的一种格式，跳过同一项里的文本和网页', async () => {
  const reads = []
  const item = {
    types: ['text/html', 'text/plain', 'image/png', 'image/jpeg'],
    getType: async type => { reads.push(type); return photo },
  }
  const { file } = await readCoverClipboard({ read: async () => [item] })
  assert.equal(file.type, photo.type)
  assert.equal(await file.text(), await photo.text())
  assert.deepEqual(reads, ['image/png'])
  const { error } = await readCoverClipboard({ read: async () => [item, item] })
  assert.match(error, /一张/)
  assert.deepEqual(reads, ['image/png'])
})

test('剪贴板没有图片或浏览器不允许读取时提示改用上传', async () => {
  const empty = await readCoverClipboard({ read: async () => [{ types: ['text/plain'] }] })
  assert.match(empty.error, /没有可用的图片/)
  const denied = await readCoverClipboard({ read: async () => { throw new DOMException('denied', 'NotAllowedError') } })
  assert.match(denied.error, /上传/)
})
