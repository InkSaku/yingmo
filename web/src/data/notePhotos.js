import { notePhotos } from './studioDraft.js'

// 较早失败的文件留在下一张成功照片之前。重试成功时把它插回原位。
export function completeUpload(queue, task, id) {
  const index = queue.indexOf(task)
  return queue.flatMap((item, i) => {
    if (item === task) return []
    if (i < index && item.beforeId === task.beforeId) return [{ ...item, beforeId: id }]
    return [item]
  })
}

export function photoSlots(photos, queue) {
  const slots = [...photos]
  for (const task of queue) {
    const index = slots.findIndex(photo => photo.id === task.beforeId)
    slots.splice(index < 0 ? slots.length : index, 0, task)
  }
  return slots
}

export function insertPhoto(model, photo, beforeId) {
  const { post, form, uploads } = model
  const imageOrder = notePhotos(post, form, uploads).map(item => item.id)
  const index = imageOrder.indexOf(beforeId)
  imageOrder.splice(index < 0 ? imageOrder.length : index, 0, photo.id)
  return { imageOrder, removedImageIds: form.removedImageIds.filter(id => id !== photo.id) }
}

// 本机选择保留的照片顺序必须以刚复核的服务器版本为基准重新计算。
export function keepNotePhotos(model, serverPost) {
  const photos = notePhotos(model.post, model.form, model.uploads)
  const ids = photos.map(photo => photo.id)
  const remote = notePhotos(serverPost, {}, []).map(photo => photo.id)
  return {
    form: { ...model.form, imageOrder: ids, removedImageIds: remote.filter(id => !ids.includes(id)) },
    uploads: photos.filter(photo => !remote.includes(photo.id)),
  }
}
