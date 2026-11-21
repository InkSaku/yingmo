import { useEffect, useRef, useState } from 'react'
import { articleSlugFromTitle, validArticleSlug } from '../data/studioSlug.js'
import { IMAGE_ACCEPT } from '../data/useStudioUpload.js'
import { StudioImage } from '../media/StudioImage.jsx'
import { Dialog } from './ExtraControls.jsx'
import { State } from './Primitives.jsx'

export function validateArticle(form, slug) {
  if (!form.title.trim()) return '请填写文章标题。'
  if (!form.body.trim()) return '请先写下正文。'
  if (!validArticleSlug(slug)) return '文章网址需使用小写字母、数字和连字符。'
  return ''
}

export function StudioPublishSettings({ onClose, studio, media, cover, uploader }) {
  const { form, post, edit, save, saving, saveError, online, conflict } = studio
  const [suggestion, setSuggestion] = useState(null)
  const [validation, setValidation] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const coverInput = useRef(null)
  const draft = !post || post.status === 'draft'
  const busy = submitting || Boolean(uploader.progress)
  const autoSlug = draft && !form.slug.trim()
  const { title } = form

  useEffect(() => {
    if (!autoSlug || !title.trim()) return
    let active = true
    articleSlugFromTitle(title).then((slug) => {
      if (active) setSuggestion({ title, slug })
    }).catch(() => {})
    return () => { active = false }
  }, [autoSlug, title])

  function change(field, value) {
    setValidation('')
    edit({ [field]: value })
  }

  async function uploadCover(event) {
    const { files } = event.currentTarget
    const chosen = Array.from(files)
    event.currentTarget.value = ''
    const [photo] = await uploader.upload(chosen, 'cover')
    if (photo) edit({ cover_media_id: photo.id }, [photo])
  }

  async function submit(event) {
    event.preventDefault()
    if (saving || busy || conflict || !online) return
    setSubmitting(true)
    setValidation('')
    try {
      const slug = autoSlug ? await articleSlugFromTitle(title) : form.slug.trim().toLowerCase()
      const reason = validateArticle(form, slug)
      if (reason) {
        setValidation(reason)
        return
      }
      if (await save(draft ? 'publish' : 'manual', slug)) onClose()
    } catch {
      setValidation('暂时无法生成文章网址，请手动填写。')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog open onClose={() => { if (!busy) onClose() }} title="发布设置" className="studio-dialog studio-publish-dialog">
      <form onSubmit={submit} className="studio-publish-form">
        <fieldset disabled={submitting}>
          <label className="studio-setting-field">
            <span>标题</span>
            <input maxLength={240} value={form.title} onChange={(event) => change('title', event.target.value)} />
          </label>
          <label className="studio-setting-field">
            <span>文章网址</span>
            <span className="studio-slug-field">
              <span aria-hidden="true">/posts/</span>
              <input maxLength={180} value={form.slug} autoCapitalize="none" spellCheck={false} autoComplete="off"
                placeholder={suggestion?.title === title ? suggestion.slug : (draft ? '由标题生成' : undefined)}
                onChange={(event) => change('slug', event.target.value)} />
            </span>
          </label>
          <div className="studio-setting-field">
            <label htmlFor="studio-cover">封面</label>
            <div className="studio-cover-control">
              <select id="studio-cover" value={cover?.id ?? ''} onChange={(event) => change('cover_media_id', Number(event.target.value) || null)}>
                <option value="">不设封面</option>
                {media.filter((item) => item.kind === 'image').map((item, index) => (
                  <option key={item.id} value={item.id}>{item.original_filename || item.alt_text || `图片 ${index + 1}`}</option>
                ))}
              </select>
              <button className="ps-chip" type="button" disabled={Boolean(uploader.progress)} onClick={() => coverInput.current.click()}>上传封面</button>
              <input ref={coverInput} hidden type="file" accept={IMAGE_ACCEPT} onChange={uploadCover} />
            </div>
            {cover && <StudioImage media={cover} thumbnail className="studio-cover-thumbnail" />}
          </div>
          <fieldset className="studio-visibility">
            <legend>可见范围</legend>
            {[
              ['public', '公开'], ['private', '仅自己'],
            ].map(([value, label]) => (
              <label key={value}><input name="visibility" type="radio" value={value}
                checked={form.visibility === value} onChange={() => change('visibility', value)} />{label}</label>
            ))}
          </fieldset>
          <label className="studio-setting-field">
            <span>地点</span>
            <input value={form.location} maxLength={255} onChange={(event) => change('location', event.target.value)} />
          </label>
          <label className="studio-location-toggle">
            <input type="checkbox" checked={form.show_location} onChange={(event) => change('show_location', event.target.checked)} />
            <span>显示地点 <small>打开后，公开文章会显示地点。</small></span>
          </label>
        </fieldset>
        {uploader.progress?.target === 'cover' && <p className="ps-muted" role="status">正在上传封面…</p>}
        {uploader.error && <State kind="error">{uploader.error}</State>}
        {conflict && <State kind="error">请先处理版本冲突。</State>}
        {!online && <p className="ps-muted" role="status">联网后可以提交发布设置。</p>}
        {(validation || saveError) && <State kind="error">{validation || saveError.message}</State>}
        <div className="studio-dialog-actions">
          <button type="button" className="ps-chip" onClick={onClose} disabled={busy}>返回编辑</button>
          <button type="submit" className="ps-pill" disabled={busy || saving || conflict || !online}>
            {submitting ? '正在提交…' : (draft ? '发布文章' : '保存修改')}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
