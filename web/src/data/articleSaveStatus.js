import { clockTime } from './feedFormat.js'
import { isTransientSaveError, studioSaveLabel, studioSaveTone } from './studioDraft.js'

// 顶栏文案和点击动作一起决定。失败时不能把作者带到修订历史。
export function articleSaveStatus(studio, validation = '') {
  const { post, dirty, saving, conflict, online, localAvailable, recovered, saveError } = studio
  const draft = !post || post.status === 'draft'
  if (conflict) return { tone: 'error', label: '版本冲突待处理', compact: '冲突', action: 'conflict' }
  if (saving) return { tone: 'saving', label: '正在保存…', compact: '保存中' }

  const settings = saveError?.publishing || saveError?.code === 'CONTINUATION_WIDEN_CONFIRM'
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
    const label = saveError?.publishing ? '发布未确认'
      : !dirty ? '保存未确认' : !online ? '离线 · 已存本机' : '未同步 · 已存本机'
    const manualFailure = !draft && dirty && online && isTransientSaveError(saveError)
    const message = manualFailure ? '暂时连不上服务器。修改已存本机，请重试保存以更新线上版本。' : saveError?.message
    return {
      tone: 'error', label, compact: label.split(' · ')[0],
      detail: validation || (!online && dirty && !settings ? offline : message),
      action: retry,
    }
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
    label: post?.updated_at ? `已保存 ${clockTime(post.updated_at)}` : studioSaveLabel(studio),
    compact: post ? '已保存' : '新草稿',
    action: post && online ? 'revisions' : null,
  }
}
