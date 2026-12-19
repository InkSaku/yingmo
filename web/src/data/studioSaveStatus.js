import { clockTime } from './feedFormat.js'
import { isTransientSaveError, studioSaveLabel, studioSaveTone } from './studioDraft.js'

// 顶栏文案和点击动作一起决定。失败时不能把作者带到修订历史。
export function studioSaveStatus(studio, validation = '', uploads) {
  const { post, dirty, saving, conflict, online, localAvailable, recovered, saveError } = studio
  const draft = !post || post.status === 'draft'
  const note = studio.postType === 'note'
  if (conflict) return { tone: 'error', label: '版本冲突待处理', compact: '冲突', action: 'conflict' }
  if (saving && saveError?.pendingPublication) return { tone: 'saving', label: '正在核对…', compact: '核对中' }
  if (saving) return { tone: 'saving', label: '正在保存…', compact: '保存中' }

  if (note && saveError?.publishing) {
    const label = saveError.pendingPublication ? '发布未确认' : '未发布'
    const warning = !dirty ? '' : localAvailable ? '改动已存本机。' : '本机无法存稿，离开前请先复制正文。'
    return {
      tone: 'error', label, compact: label, detail: warning + saveError.message,
      action: online && saveError.pendingPublication ? 'verify' : null,
    }
  }
  const settings = !note && (saveError?.publishing || saveError?.code === 'CONTINUATION_WIDEN_CONFIRM')
  const retry = settings ? 'settings' : online && dirty && !validation ? 'retry' : null
  if (dirty && !localAvailable) {
    const reason = validation || (saveError && !isTransientSaveError(saveError) ? saveError.message : '')
    return {
      tone: 'error', label: '尚未保存', compact: '未保存',
      detail: reason + (online && !saveError ? '本机存储暂不可用。离开前请先保存或复制正文。'
        : '线上和本机都未能保存。离开前请先复制正文。'),
      action: retry,
    }
  }
  if (validation || saveError || (dirty && !online)) {
    const offline = draft ? '已存到本机，联网后会自动补存。' : '已存到本机，联网后请再保存一次。'
    const label = note && dirty ? (!online ? '离线 · 仅存本机' : '保存失败 · 仅存本机')
      : saveError?.publishing ? (saveError.pendingPublication ? '发布未确认' : '未发布')
      : !dirty ? '保存未确认' : !online ? '离线 · 已存本机' : '未同步 · 已存本机'
    const manualFailure = !draft && dirty && online && isTransientSaveError(saveError)
    const message = manualFailure ? '暂时连不上服务器。修改已存本机，请重试保存以更新线上版本。' : saveError?.message
    return {
      tone: 'error', label, compact: note && !online ? '仅存本机' : label.split(' · ')[0],
      detail: validation || (!online && dirty && !settings ? offline : message),
      action: retry,
    }
  }
  if (uploads?.queue.length) {
    const count = uploads.queue.length
    if (!online) return { tone: 'error', label: `${count} 张照片等待联网`, compact: '等待联网', action: 'photos' }
    if (uploads.failed) return { tone: 'error', label: `${uploads.failed} 张照片上传失败`, compact: '上传失败', action: 'photos' }
    const completed = uploads.completed ?? 0
    const total = completed + count
    if (total > 1) {
      const progress = `${completed}/${total}`
      return { tone: 'saving', label: `已上传 ${progress} 张照片`, compact: `${progress} 张`, action: 'photos' }
    }
    return { tone: 'saving', label: '照片上传中', compact: '上传中', action: 'photos' }
  }
  if (dirty) {
    return {
      tone: 'dirty',
      label: recovered ? '已恢复本机草稿' : draft ? '草稿有改动' : '有待保存的修改',
      compact: recovered ? '本机稿' : '待保存',
      action: 'save',
    }
  }
  return {
    tone: studioSaveTone(studio),
    label: post?.updated_at ? `已保存 ${clockTime(post.updated_at)}` : note && !post ? '新随记' : studioSaveLabel(studio),
    compact: post ? '已保存' : note ? '新随记' : '新草稿',
    action: post && online ? 'revisions' : null,
  }
}
