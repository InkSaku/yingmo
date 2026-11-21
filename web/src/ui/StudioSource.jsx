import { useRef, useState } from 'react'
import { applyMarkdownFormat, insertImagePlaceholders, markdownShortcut } from '../content/markdownEditing.js'
import { IMAGE_ACCEPT } from '../data/useStudioUpload.js'

const actions = [
  ['heading', '标题'], ['bold', '加粗'], ['italic', '斜体'], ['link', '链接'],
  ['quote', '引用'], ['list', '列表'], ['ordered', '有序列表'], ['code', '代码块'],
]

export function StudioSource({ form, edit, uploader }) {
  const input = useRef(null)
  const files = useRef(null)
  const [dragging, setDragging] = useState(false)
  const plain = form.content_format === 'plain'

  function select({ start, end }, previousFocus) {
    requestAnimationFrame(() => {
      const textarea = input.current
      if (!textarea || (previousFocus && document.activeElement !== previousFocus)) return
      textarea.focus({ preventScroll: true })
      textarea.setSelectionRange(start, end)
    })
  }

  function format(action) {
    const { value, selectionStart, selectionEnd } = input.current
    const result = applyMarkdownFormat(value, selectionStart, selectionEnd, action)
    edit({ body: result.body })
    select(result)
  }

  async function insertFiles(files) {
    const textarea = input.current
    if (!textarea || !files.length) return
    const { value, selectionEnd } = textarea
    const active = document.activeElement
    const images = await uploader.upload(files, 'body')
    if (!images.length) return
    let result
    edit(({ body }) => {
      result = insertImagePlaceholders(body, body === value ? selectionEnd : body.length, images)
      return { body: result.body }
    }, images)
    if (active === textarea) select(result, active)
  }

  function dragOver(event) {
    if (plain || !event.dataTransfer.types.includes('Files')) return
    event.preventDefault()
    event.dataTransfer.dropEffect = uploader.progress ? 'none' : 'copy'
    if (!uploader.progress) setDragging(true)
  }

  function drop(event) {
    if (!event.dataTransfer.files.length) return
    event.preventDefault()
    setDragging(false)
    if (!plain && !uploader.progress) void insertFiles(Array.from(event.dataTransfer.files))
  }

  return (
    <section className="studio-source" aria-labelledby="studio-source-label">
      <div className="ps-rule-head studio-pane-head">
        <label htmlFor="studio-source" id="studio-source-label">{plain ? '纯文本' : 'Markdown'}</label>
        {plain && <button className="ps-chip" type="button" onClick={() => edit({ content_format: 'markdown' })}>转成 Markdown</button>}
      </div>
      {!plain && (
        <div className="studio-format" role="group" aria-label="正文格式">
          {actions.map(([action, label]) => (
            <button key={action} className="ps-chip" type="button" onMouseDown={(event) => event.preventDefault()}
              onClick={() => format(action)}>{label}</button>
          ))}
          <button className="ps-chip studio-upload-button" type="button" disabled={Boolean(uploader.progress)}
            onClick={() => files.current.click()}><span aria-hidden="true">↑</span> 插入图片</button>
          <input ref={files} type="file" hidden accept={IMAGE_ACCEPT} multiple onChange={(event) => {
            const chosen = Array.from(event.currentTarget.files)
            event.currentTarget.value = ''
            void insertFiles(chosen)
          }} />
        </div>
      )}
      <textarea ref={input} id="studio-source" className="studio-source-input" value={form.body}
        data-dragging={dragging || undefined} placeholder="从这里开始写。" spellCheck={false} autoCapitalize="none"
        onChange={(event) => edit({ body: event.target.value })}
        onKeyDown={(event) => {
          const action = !plain && markdownShortcut(event.nativeEvent)
          if (!action) return
          event.preventDefault()
          format(action)
        }}
        onPaste={(event) => {
          const images = [...event.clipboardData.files].filter((file) => file.type.startsWith('image/'))
          if (plain || !images.length) return
          event.preventDefault()
          void insertFiles(images)
        }}
        onDragOver={dragOver} onDragLeave={() => setDragging(false)} onDrop={drop} />
      {!plain && <p className="studio-input-help ps-muted">支持粘贴和拖入图片</p>}
    </section>
  )
}
