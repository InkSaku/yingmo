import { useRef, useState } from 'react'
import { photoSlots } from '../data/notePhotos.js'
import { IMAGE_ACCEPT } from '../data/useStudioUpload.js'
import { NotePhotoPreview } from './NotePhotoPreview.jsx'
import { StudioImage } from '../media/StudioImage.jsx'
import { StudioEditorMark } from './StudioEditorMark.jsx'

const PHOTO_DRAG_TYPE = 'application/x-yingmo-note-photo'

function PendingPhoto({ task, index, uploader, online, conflict, onCancel }) {
  const picker = useRef(null)
  const state = task.error ? '上传失败' : !online ? '等待联网' : task === uploader.active ? '上传中' : '等待上传'
  return (
    <li className="studio-note-photo-card" data-upload={task.error ? 'failed' : 'pending'}>
      <div className="note-photo-print">
        <NotePhotoPreview file={task.file} />
        <span className="note-upload-state">{state}</span>
      </div>
      <div className="studio-note-move">
        {task.replace ? <>
          <button type="button" disabled={conflict} aria-label={`更换第 ${index + 1} 张照片`}
            onClick={() => picker.current.click()}>换一张</button>
          <input ref={picker} type="file" accept={IMAGE_ACCEPT} hidden onChange={event => {
            const [file] = event.currentTarget.files
            event.currentTarget.value = ''
            if (file) uploader.retry(task, file)
          }} />
        </> : task.error && (
          <button type="button" disabled={!online || conflict} aria-label={`重试上传第 ${index + 1} 张照片`}
            onClick={() => uploader.retry(task)}>重试</button>
        )}
        <button type="button" aria-label={`取消第 ${index + 1} 张照片的上传`} onClick={onCancel}>取消</button>
      </div>
    </li>
  )
}

export function StudioNotePhotos({ photos, uploader, studio, list, addButton, onOrder, onRemove }) {
  const [dragging, setDragging] = useState(null)
  const [dropTarget, setDropTarget] = useState(null)
  const [notice, setNotice] = useState('')
  const slots = photoSlots(photos, uploader.queue)
  const canMove = photos.length > 1 && !uploader.queue.length
  const pending = uploader.queue.length - uploader.failed
  const total = uploader.completed + uploader.queue.length

  function focusNeighbor(index, pointer) {
    requestAnimationFrame(() => {
      const items = list.current?.children
      const neighbor = items?.[Math.min(index, items.length - 1)]
      if (!neighbor) {
        if (addButton.current?.disabled) document.querySelector('.note-back')?.focus({ preventScroll: true })
        else addButton.current?.focus({ preventScroll: pointer })
        return
      }
      const target = neighbor.querySelector('.studio-note-remove,button:not(:disabled)')
      target?.focus({ preventScroll: true })
      neighbor.scrollIntoView({ block: 'nearest', behavior: 'instant' })
    })
  }

  function movePhoto(from, to, focusButton) {
    if (!canMove || from < 0 || from === to || to < 0 || to >= photos.length) return
    const order = photos.map(({ id }) => id)
    const [id] = order.splice(from, 1)
    order.splice(to, 0, id)
    onOrder(order)
    setNotice(`第 ${from + 1} 张照片移到了第 ${to + 1} 张。`)
    if (!focusButton) return
    requestAnimationFrame(() => {
      const card = list.current?.querySelector(`[data-photo-id="${id}"]`)
      const preferred = card?.querySelector(`[data-move="${focusButton}"]:enabled`)
      const target = preferred ?? card?.querySelector('[data-move]:enabled')
      target?.focus()
    })
  }

  function dropPhoto(event, index) {
    const id = Number(event.dataTransfer.getData(PHOTO_DRAG_TYPE))
    setDragging(null)
    setDropTarget(null)
    if (dragging !== id) return
    event.preventDefault()
    movePhoto(photos.findIndex(photo => photo.id === id), index)
  }

  return <>
    {uploader.queue.length > 0 && (
      <div className="note-upload-progress" role="status">
        <p>已上传 {uploader.completed} / {total} 张
          {!studio.online && pending > 0 ? '。请保留此页，联网后继续。' : uploader.active ? `，正在上传第 ${slots.indexOf(uploader.active) + 1} 张` : ''}
        </p>
        {slots.map((item, index) => item.error && (
          <p role="alert" key={item.key}>第 {index + 1} 张 · {item.file.name} · {item.error}</p>
        ))}
      </div>
    )}
    {slots.length > 0 && (
      <ul ref={list} className="studio-note-thumbnails" aria-label="随记配图" tabIndex={-1}>
        {slots.map((photo, index) => photo.file ? (
          <PendingPhoto key={photo.key} task={photo} index={index} uploader={uploader}
            online={studio.online} conflict={studio.conflict}
            onCancel={event => { uploader.cancel(photo); focusNeighbor(index, event.detail > 0) }} />
        ) : (
          <li key={photo.id} className="studio-note-photo-card" data-photo-id={photo.id}
            data-dragging={dragging === photo.id || undefined}
            data-drop-target={dropTarget === index && dragging !== photo.id || undefined}
            draggable={canMove}
            onDragStart={event => {
              event.dataTransfer.effectAllowed = 'move'
              event.dataTransfer.setData(PHOTO_DRAG_TYPE, String(photo.id))
              setDragging(photo.id)
            }}
            onDragEnd={() => { setDragging(null); setDropTarget(null) }}
            onDragOver={event => {
              if (!event.dataTransfer.types.includes(PHOTO_DRAG_TYPE)) return
              event.preventDefault()
              event.dataTransfer.dropEffect = 'move'
              if (dropTarget !== index) setDropTarget(index)
            }}
            onDrop={event => dropPhoto(event, index)}
          >
            <div className="note-photo-print">
              <StudioImage media={photo} thumbnail />
              {index === 0 && <span className="note-first-photo">列表首图</span>}
              <button type="button" className="studio-note-remove" aria-label={`移除第 ${index + 1} 张照片`}
                title="移除照片" onClick={event => {
                  onRemove(photo, photos.indexOf(photo), index)
                  focusNeighbor(index, event.detail > 0)
                }}>
                <StudioEditorMark name="close" size={16} />
              </button>
            </div>
            {slots.length > 1 && (
              <div className="studio-note-move">
                <button type="button" data-move="earlier" disabled={!canMove || index === 0}
                  aria-label={`把第 ${index + 1} 张照片往前移`}
                  onClick={() => movePhoto(index, index - 1, 'earlier')}>
                  <StudioEditorMark name="left" />
                </button>
                <button type="button" data-move="later" disabled={!canMove || index === slots.length - 1}
                  aria-label={`把第 ${index + 1} 张照片往后移`}
                  onClick={() => movePhoto(index, index + 1, 'later')}>
                  <StudioEditorMark name="right" />
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
    )}
    {slots.length > 1 && !uploader.queue.length && (
      <p className="studio-input-help ps-muted">拖动照片或点箭头调整顺序。</p>
    )}
    <p className="ps-sr-only" role="status">{notice}</p>
  </>
}
