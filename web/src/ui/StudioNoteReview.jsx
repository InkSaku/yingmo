import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { renderMarkdown } from '../content/MarkdownContent.jsx'
import { dateLabel, clockTime } from '../data/feedFormat.js'
import { isLongTitle, postPlaceLabel } from '../data/postsStream.js'
import { notePhotos, studioPostForm } from '../data/studioDraft.js'
import { useStudioPreview } from '../data/useStudioPreview.js'
import { NotePhotoSequence } from '../media/NotePhotoSequence.jsx'
import { StudioImage } from '../media/StudioImage.jsx'
import { Dialog } from './ExtraControls.jsx'
import { StudioEditorMark } from './StudioEditorMark.jsx'
import { Phrases } from './Phrases.jsx'
import '../styles/notes.css'

function Audience({ form, archived }) {
  const location = form.location.trim()
  const visible = !archived && form.visibility === 'public'
  return (
    <p className="note-review-audience">
      <strong>{archived ? '已归档' : visible ? '所有人可见' : '仅自己可见'}</strong>
      <span>{!location ? '未填写地点' : visible && form.show_location ? '地点公开 · ' + location : '地点不公开'}</span>
    </p>
  )
}

function NoteProof({ form, post, photos, preview }) {
  const [index, setIndex] = useState(0)
  const [now] = useState(() => new Date().toISOString())
  const title = form.title.trim()
  const time = form.occurred_at ? form.occurred_at + ':00+08:00' : post?.published_at || now
  const place = postPlaceLabel({ ...form, location: form.location.trim(), mood: post?.mood })
  const markdown = form.content_format === 'markdown'
  const inline = new Set(markdown ? [...form.body.matchAll(/\[\[ym-media:(\d+)\]\]/g)].map(match => Number(match[1])) : [])
  const gallery = photos.filter(photo => !inline.has(photo.id))
  const { content } = useMemo(() => renderMarkdown({
    html: preview.html, title, media: photos, imageComponent: StudioImage, paperCode: true,
  }), [preview.html, title, photos])

  return (
    <div className="notes-reading note-proof" tabIndex={0} role="region" aria-label="随记阅读效果">
      <article className="note-page">
        <header className="note-detail-front">
          <div className="note-detail-meta">
            <time dateTime={time}>{dateLabel(time)}<span className="note-clock">{clockTime(time)}</span></time>
            {place && <span>{place}</span>}
          </div>
          {title && <h3 className="note-detail-title" data-long={isLongTitle(title) || undefined}><Phrases text={title} /></h3>}
        </header>
        <div className="note-detail-body">
          {preview.message && (
            <p className="note-proof-message" role="status">
              {preview.message}
              {!preview.pending && !preview.html && ' 下方为原文。'}
              {preview.retry && <button type="button" className="lp-btn" onClick={preview.retry}>重试预览</button>}
            </p>
          )}
          {preview.html ? <div className="markdown-content note-copy">{content}</div>
            : form.body.trim() && !preview.pending && (
              <p className="note-copy note-copy-plain">{form.body.replace(/\[\[ym-media:\d+\]\]/g, '')}</p>
            )}
          {gallery.length > 0 && (
            <NotePhotoSequence media={gallery} index={Math.min(index, gallery.length - 1)}
              onSelect={setIndex} imageComponent={StudioImage} />
          )}
          {post?.external_video_url && <a className="note-text-action" href={post.external_video_url}
            target="_blank" rel="noopener noreferrer">查看附带的视频 ↗</a>}
        </div>
        {form.tag_names.length > 0 && <p className="note-taxonomy">{form.tag_names.join('　')}</p>}
      </article>
    </div>
  )
}

export function StudioNoteReview({ mode, studio, photos, submitting, canSave, onClose, onEdit, onRead, onNew, onConfirm }) {
  const { post, online, saving, conflict } = studio
  const opened = mode === 'opened'
  const published = opened || mode === 'published'
  const reading = mode === 'read'
  const draft = !post || post.status === 'draft'
  // 核对发布回执时，作者可能又写了几句。查看成稿只读已确认的版本。
  const form = mode === 'preview' ? studio.form : studioPostForm(post, 'note')
  const preview = useStudioPreview(form, post, online, !published, 'note')
  const title = opened ? '随记已公开' : published ? '随记已发布' : reading ? '随记成稿' : draft ? '发布预览' : '修改预览'
  const submitLabel = submitting ? '提交中…' : saving ? '保存中…' : draft ? '发布随记' : '保存修改'

  return (
    <Dialog open title={title} onClose={onClose} dismissible={!submitting}
      closeIcon={<StudioEditorMark name="close" />}
      className={published ? 'studio-dialog note-published' : 'studio-dialog note-review'}>
      <Audience form={form} archived={post?.status === 'archived'} />
      {published ? (
        <div className="studio-dialog-actions">
          <button type="button" className="lp-btn" onClick={onEdit}>继续修改</button>
          <button type="button" className="lp-btn" onClick={onNew}>再写一条</button>
          {post.visibility === 'public'
            ? <Link className="lp-cta" to={`/notes/${post.id}`} target="_blank" rel="noopener">查看成稿 ↗</Link>
            : <button type="button" className="lp-cta" onClick={onRead}>查看成稿</button>}
        </div>
      ) : <>
        <NoteProof form={form} post={post} photos={reading ? notePhotos(post, form, []) : photos} preview={preview} />
        <div className="studio-dialog-actions">
          {!reading && (!online || conflict) && (
            <span role="status">{conflict ? '请先返回处理版本冲突' : '请联网后提交'}</span>
          )}
          <button type="button" className="lp-btn" disabled={submitting} onClick={onEdit}>
            {reading ? '继续修改' : '返回修改'}
          </button>
          {!reading && <button type="button" className="lp-cta" disabled={!canSave || preview.pending}
            onClick={onConfirm}>{submitLabel}</button>}
        </div>
      </>}
    </Dialog>
  )
}
