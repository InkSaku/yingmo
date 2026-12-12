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
