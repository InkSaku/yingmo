import { audienceChange } from './studioPublished.js'

export const revisionFieldLabels = {
  title: '标题',
  summary: '摘要',
  body: '正文',
  content_format: '内容格式',
  cover_media_id: '封面',
  category_id: '分类',
  tag_ids: '标签',
  visibility: '可见范围',
  occurred_at: '记录时间',
  location: '地点',
  mood: '心情',
  show_location: '显示地点',
  external_video_url: '外部视频',
  slug: '文章网址',
  note_media_ids: '配图',
  image_alt_texts: '图片替代文字',
}

export function revisionReasonLabel(reason) {
  if (reason === 'restore') return '恢复版本前留档'
  return '修改保存前留档'
}

export function revisionChangedLabels(fields = []) {
  return fields.map((field) => revisionFieldLabels[field] || field)
}

const isOpen = post => post?.status === 'published' && post.visibility === 'public'

// 恢复会带回当时的可见范围，确认前先说读者那边会怎样（D-195）。只恢复正文的草稿快照不动可见范围。
export function restoreEffect(post, snapshot) {
  const change = snapshot.draft_body ? null
    : audienceChange(post, snapshot.visibility === 'public' ? 'public' : 'private')
  if (change === 'opened') return '恢复后会改为公开，读者就能读到。'
  if (change === 'closed') return '恢复后会改为仅自己，读者就看不到了。'
  return isOpen(post) ? '读者看到的内容会立刻换成这一版。' : ''
}

export function restoredNotice(before, after, revision, warnings = []) {
  const version = `版本 #${revision.source_edit_version}`
  const change = audienceChange(before, after.visibility)
  const readers = change === 'opened' ? '，同时改为公开，读者现在就能读到'
    : change === 'closed' ? '，同时改为仅自己，读者看不到了'
      : isOpen(after) ? '，读者现在看到的就是这一版' : ''
  return {
    // 有配图、分类没能一起恢复时，留到作者看完自己关。
    tone: warnings.length ? 'note' : undefined,
    message: `已恢复${revision.draft_body ? `${version} 的正文` : `到${version}`}${readers}。${warnings.join('')}`,
  }
}
