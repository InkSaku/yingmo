import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { createCategory } from '../api/taxonomy.js'
import { ThemeToggle } from '../app/Shell.jsx'
import { continuationLabel } from '../data/continuations.js'
import { articleSlugFromTitle, validArticleSlug } from '../data/studioSlug.js'
import { useCategoryOptions } from '../data/useTaxonomy.js'
import { IMAGE_ACCEPT } from '../data/useStudioUpload.js'
import { StudioImage } from '../media/StudioImage.jsx'
import { InkArrow } from './InkArrow.jsx'
import { KeyCombo, State } from './Primitives.jsx'
import { StudioInkMark } from './StudioInkMarks.jsx'
import { StudioTagPicker } from './StudioTagPicker.jsx'
import '../styles/studio-manage.css'

export function validateArticle(form, slug) {
  if (!form.title.trim()) return '请填写文章标题。'
  if (!form.body.trim()) return '请先写下正文。'
  if (!validArticleSlug(slug)) return '文章网址需使用小写字母、数字和连字符。'
  return ''
}

const FONT_OPTIONS = [
  { value: 'serif', label: '宋体', sample: '宋' },
  { value: 'sans', label: '无衬线', sample: '黑' },
  { value: 'mono', label: '等宽', sample: '码' },
]

const SHORTCUT_LEGEND = [
  { desc: '指令面板', keys: ['⌘', 'K'] },
  { desc: '开关校样', keys: ['⌘', '\\'] },
  { desc: '设置与大纲', keys: ['⌘', '.'] },
  { desc: '保存改动', keys: ['⌘', 'S'] },
  { desc: '加粗', keys: ['⌘', 'B'] },
  { desc: '斜体', keys: ['⌘', 'I'] },
  { desc: '插入链接', keys: ['Shift', '⌘', 'K'] },
]

export function StudioPublishSettings({
  open,
  tab = 'settings',
  onTabChange,
  onClose,
  studio,
  media,
  cover,
  uploader,
  outline = [],
  onJumpHeading,
  writingFont = 'serif',
  onWritingFontChange,
  onOpenContinuation,
  onStartContinuation,
  startingContinuation = false,
  onOpenRevisions,
}) {
  const { form, post, edit, save, updateMedia, updateChainVisibility, saving, saveError, online, conflict } = studio
  const [suggestion, setSuggestion] = useState(null)
  const [validation, setValidation] = useState('')
  const [chainError, setChainError] = useState('')
  const [mediaError, setMediaError] = useState('')
  const [markingIllustration, setMarkingIllustration] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [quickCatOpen, setQuickCatOpen] = useState(false)
  const [quickCatName, setQuickCatName] = useState('')
  const [quickCatBusy, setQuickCatBusy] = useState(false)
  const [quickCatError, setQuickCatError] = useState('')
  const categoryOptions = useCategoryOptions(open && online)
  const coverInput = useRef(null)
  const layerRef = useRef(null)
  const panelRef = useRef(null)
  const previousFocusRef = useRef(null)
  const wasOpenRef = useRef(false)
  const formId = useId()
  const settingsTabId = useId()
  const outlineTabId = useId()
  const settingsPanelId = useId()
  const outlinePanelId = useId()

  const draft = !post || post.status === 'draft'
  const busy = submitting || markingIllustration || Boolean(uploader.progress)
  const autoSlug = draft && !form.slug.trim()
  const { title } = form
  const continuation = post?.continuation
  const chainPosts = continuation?.chain_posts ?? []
  const chainCount = chainPosts.length
  const laterCount = continuation?.later?.length ?? 0
  const widenPosts = saveError?.code === 'CONTINUATION_WIDEN_CONFIRM' ? (saveError.details?.posts ?? []) : null
  const shownSlug = form.slug.trim() || (suggestion?.title === title ? suggestion.slug : '')
  const destination = form.visibility === 'public'
    ? {
        title: draft ? '发布后公开' : '已公开',
        slug: shownSlug,
        note: '登录的读者可以在文章列表里读到这一篇。',
      }
    : {
        title: draft ? '发布后仅自己可见' : '仅自己可见',
        slug: shownSlug,
        note: '只留在写作后台，读者看不到，也不进相册。',
      }

  useLayoutEffect(() => {
    const layer = layerRef.current
    if (layer) layer.inert = !open
  }, [open])

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      previousFocusRef.current = document.activeElement
      const frame = requestAnimationFrame(() => {
        panelRef.current?.focus({ preventScroll: true })
      })
      wasOpenRef.current = true
      return () => cancelAnimationFrame(frame)
    }
    if (!open && wasOpenRef.current) {
      wasOpenRef.current = false
      const prev = previousFocusRef.current
      previousFocusRef.current = null
      if (prev && prev.isConnected && !layerRef.current?.contains(prev)) {
        prev.focus?.({ preventScroll: true })
      }
    }
    return undefined
  }, [open])

  useEffect(() => {
    if (!open) return undefined
    function handleKeyDown(event) {
      if (event.key !== 'Escape' || event.isComposing || busy) return
      event.preventDefault()
      onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open, busy, onClose])

  useEffect(() => {
    if (!autoSlug || !title.trim()) return undefined
    let active = true
    articleSlugFromTitle(title).then((slug) => {
      if (active) setSuggestion({ title, slug })
    }).catch(() => {})
    return () => { active = false }
  }, [autoSlug, title])

  function change(field, value) {
    setValidation('')
    setChainError('')
    if (field === 'cover_media_id') setMediaError('')
    edit({ [field]: value })
  }

  async function uploadCover(event) {
    const { files } = event.currentTarget
    const chosen = Array.from(files)
    event.currentTarget.value = ''
    setMediaError('')
    const [photo] = await uploader.upload(chosen, 'cover')
    if (photo) edit({ cover_media_id: photo.id }, [photo])
  }

  async function toggleIllustration(checked) {
    if (!cover || markingIllustration || submitting || !online) return
    setMarkingIllustration(true)
    setMediaError('')
    try {
      await updateMedia(cover.id, { is_illustration: checked })
    } catch (failure) {
      setMediaError(failure.message || '暂时无法更新封面插画标记，请重试。')
    } finally {
      setMarkingIllustration(false)
    }
  }

  async function handleQuickCreateCategory() {
    const name = quickCatName.trim()
    if (!name || quickCatBusy || !online) return
    setQuickCatBusy(true)
    setQuickCatError('')
    try {
      const slug = await articleSlugFromTitle(name)
      if (!validArticleSlug(slug)) {
        setQuickCatError('无法从名称自动生成网址标识，请到「主题」页创建。')
        return
      }
      const { data } = await createCategory({ name, slug })
      categoryOptions.appendCategory(data)
      change('category_id', data.id)
      setQuickCatName('')
      setQuickCatOpen(false)
    } catch (failure) {
      setQuickCatError(failure.message || '暂时无法新建分类，请重试。')
    } finally {
      setQuickCatBusy(false)
    }
  }

  async function submit(event) {
    event.preventDefault()
    if (saving || busy || conflict || !online) return
    setSubmitting(true)
    setValidation('')
    setChainError('')
    try {
      const slug = autoSlug ? await articleSlugFromTitle(title) : form.slug.trim().toLowerCase()
      const reason = validateArticle(form, slug)
      if (reason) {
        setValidation(reason)
        return
      }
      if (!draft && chainCount > 0 && post && form.visibility !== post.visibility) {
        try {
          await updateChainVisibility(form.visibility)
        } catch (failure) {
          setChainError(failure.message || '暂时无法同步系列可见范围，请重试。')
          return
        }
      }
      if (await save(draft ? 'publish' : 'manual', slug, { confirmWidenChain: Boolean(widenPosts) })) onClose()
    } catch {
      setValidation('暂时无法生成文章网址，请手动填写。')
    } finally {
      setSubmitting(false)
    }
  }

  function handleTabKeyDown(event) {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault()
      onTabChange?.(tab === 'settings' ? 'outline' : 'settings')
    }
  }

  return (
    <div
      ref={layerRef}
      className="studio-drawer-layer"
      data-open={open || undefined}
      aria-hidden={!open || undefined}
    >
      <div
        className="studio-drawer-backdrop"
        aria-hidden="true"
        onClick={() => { if (!busy) onClose() }}
      />
      <aside
        ref={panelRef}
        className="studio-drawer"
        role="dialog"
        aria-modal="true"
        aria-label="文章设置与大纲"
        tabIndex={-1}
      >
        <header className="studio-drawer-head">
          <div className="wood-seg studio-drawer-tabs" role="tablist" aria-label="文章侧栏" onKeyDown={handleTabKeyDown}>
            <button
              id={settingsTabId}
              type="button"
              role="tab"
              className="wood-seg-btn"
              data-qa="drawer-tab-settings"
              aria-selected={tab === 'settings'}
              aria-controls={settingsPanelId}
              tabIndex={tab === 'settings' ? 0 : -1}
              onClick={() => onTabChange?.('settings')}
            >
              <span>设置</span>
            </button>
            <button
              id={outlineTabId}
              type="button"
              role="tab"
              className="wood-seg-btn"
              data-qa="drawer-tab-outline"
              aria-selected={tab === 'outline'}
              aria-controls={outlinePanelId}
              tabIndex={tab === 'outline' ? 0 : -1}
              onClick={() => onTabChange?.('outline')}
            >
              <span>大纲</span>
              {outline.length > 0 && <span className="studio-drawer-count">{outline.length}</span>}
            </button>
          </div>
          <button
            type="button"
            className="studio-drawer-close"
            aria-label="关闭侧栏"
            disabled={busy}
            onClick={() => { if (!busy) onClose() }}
          >
            <span aria-hidden="true">×</span>
          </button>
        </header>

        <div className="studio-drawer-body">
          <div
            id={settingsPanelId}
            role="tabpanel"
            aria-labelledby={settingsTabId}
            hidden={tab !== 'settings'}
          >
            <form id={formId} onSubmit={submit} className="studio-publish-form studio-drawer-form">
              <fieldset disabled={submitting}>
                <section className="studio-publish-summary" aria-label="发布去向" data-visibility={form.visibility}>
                  <div className="studio-publish-summary-head">
                    <p className="studio-publish-summary-title">{destination.title}</p>
                    <fieldset className="studio-visibility">
                      <legend className="ps-sr-only">可见范围</legend>
                      <div className="wood-seg studio-visibility-tabs">
                        {[
                          ['public', '公开'],
                          ['private', '仅自己'],
                        ].map(([value, label]) => (
                          <label className="wood-seg-btn studio-visibility-option" key={value}>
                            <input
                              name="visibility"
                              type="radio"
                              value={value}
                              className="ps-sr-only"
                              checked={form.visibility === value}
                              onChange={() => change('visibility', value)}
                            />
                            <span>{label}</span>
                          </label>
                        ))}
                      </div>
                    </fieldset>
                  </div>
                  {form.visibility === 'public' && (
                    <p className="studio-publish-summary-url">
                      <span aria-hidden="true">/posts/</span>
                      {destination.slug || <span className="studio-publish-summary-pending">写好标题后自动生成</span>}
                    </p>
                  )}
                  <p className="studio-publish-summary-note">{destination.note}</p>
                  {chainCount > 0 && (
                    <p className="studio-chain-hint ps-muted">
                      {draft
                        ? `同系列已有 ${chainCount} 篇已发布文章，发布时将保持可见范围一致。`
                        : `同系列共有 ${chainCount + 1} 篇文章，修改可见范围会整串同步生效。`}
                    </p>
                  )}
                </section>

                <div className="studio-setting-group">
                  <label className="studio-setting-field">
                    <span>标题</span>
                    <input maxLength={240} value={form.title} onChange={(event) => change('title', event.target.value)} />
                  </label>
                  <label className="studio-setting-field">
                    <span>文章网址</span>
                    <span className="studio-slug-field">
                      <span aria-hidden="true">/posts/</span>
                      <input
                        maxLength={180}
                        value={form.slug}
                        autoCapitalize="none"
                        spellCheck={false}
                        autoComplete="off"
                        placeholder={suggestion?.title === title ? suggestion.slug : (draft ? '由标题生成' : undefined)}
                        onChange={(event) => change('slug', event.target.value)}
                      />
                    </span>
                  </label>
                </div>

                <div className="studio-setting-group">
                  <div className="studio-setting-field">
                    <label htmlFor="studio-cover">封面</label>
                    <div className="studio-cover-control">
                      <span className="studio-select-wrap">
                        <select
                          id="studio-cover"
                          value={cover?.id ?? ''}
                          onChange={(event) => change('cover_media_id', Number(event.target.value) || null)}
                        >
                          <option value="">不设封面</option>
                          {media.filter((item) => item.kind === 'image').map((item, index) => (
                            <option key={item.id} value={item.id}>
                              {item.original_filename || item.alt_text || `图片 ${index + 1}`}
                            </option>
                          ))}
                        </select>
                        <span className="studio-select-chevron" aria-hidden="true"><InkArrow direction="chevron-down" size={13} /></span>
                      </span>
                      <button
                        className="wood-tool-btn studio-upload-chip"
                        type="button"
                        disabled={Boolean(uploader.progress)}
                        onClick={() => coverInput.current?.click()}
                      >
                        <StudioInkMark name="image" size={19} />
                        <span>上传封面</span>
                      </button>
                      <input ref={coverInput} hidden type="file" accept={IMAGE_ACCEPT} onChange={uploadCover} />
                    </div>
                    {cover && (
                      <div className="studio-cover-preview">
                        <div className="studio-cover-thumb-wrap" data-illustration={cover.is_illustration || undefined}>
                          <StudioImage media={cover} thumbnail className="studio-cover-thumbnail" />
                        </div>
                        <label className="studio-switch-row">
                          <span className="studio-switch-copy">
                            <span>设为墨线题图</span>
                            <small>按插画叠印显示，不进入相册。</small>
                          </span>
                          <input
                            type="checkbox"
                            className="studio-switch-input"
                            checked={Boolean(cover.is_illustration)}
                            disabled={markingIllustration || !online}
                            onChange={(event) => void toggleIllustration(event.target.checked)}
                          />
                        </label>
                      </div>
                    )}
                  </div>
                </div>

                <div className="studio-setting-group">
                  <div className="studio-setting-field">
                    <div className="studio-setting-label-row">
                      <label htmlFor="studio-category">分类</label>
                      <button
                        type="button"
                        className="wood-mini-btn"
                        disabled={!online || submitting}
                        onClick={() => {
                          setQuickCatOpen((value) => !value)
                          setQuickCatError('')
                        }}
                      >
                        {quickCatOpen ? '收起' : '+ 新建分类'}
                      </button>
                    </div>
                    <span className="studio-select-wrap">
                      <select
                        id="studio-category"
                        value={form.category_id ?? ''}
                        disabled={categoryOptions.loading && !categoryOptions.items.length}
                        onChange={(event) => change('category_id', Number(event.target.value) || null)}
                      >
                        <option value="">不设分类</option>
                        {post?.category && !categoryOptions.items.some((item) => item.id === post.category.id) && (
                          <option value={post.category.id}>
                            {post.category.name}{post.category.is_active === false ? '（已停用）' : ''}
                          </option>
                        )}
                        {categoryOptions.items.map((item) => (
                          <option key={item.id} value={item.id}>{item.name}</option>
                        ))}
                      </select>
                      <span className="studio-select-chevron" aria-hidden="true"><InkArrow direction="chevron-down" size={13} /></span>
                    </span>
                    {categoryOptions.error && (
                      <p className="studio-inline-error">
                        分类选项加载失败。
                        <button type="button" className="wood-mini-btn" onClick={categoryOptions.refresh}>重试</button>
                      </p>
                    )}
                    {quickCatOpen && (
                      <div className="studio-quick-cat">
                        <input
                          type="text"
                          aria-label="新分类名称"
                          maxLength={100}
                          placeholder="输入新分类名，按回车创建"
                          disabled={quickCatBusy}
                          value={quickCatName}
                          onChange={(event) => {
                            setQuickCatName(event.target.value)
                            setQuickCatError('')
                          }}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter' && !event.isComposing) {
                              event.preventDefault()
                              void handleQuickCreateCategory()
                            }
                          }}
                        />
                        <button
                          type="button"
                          className="wood-mini-btn"
                          disabled={quickCatBusy || !quickCatName.trim()}
                          onClick={() => void handleQuickCreateCategory()}
                        >
                          {quickCatBusy ? '创建中…' : '创建'}
                        </button>
                      </div>
                    )}
                    {quickCatError && <p className="studio-inline-error">{quickCatError}</p>}
                  </div>

                  <div className="studio-setting-field">
                    <span>标签</span>
                    <StudioTagPicker
                      value={form.tag_names}
                      onChange={(nextTags) => change('tag_names', nextTags)}
                      disabled={submitting || !online}
                      initialTags={post?.tags ?? []}
                      active={open && tab === 'settings' && online}
                    />
                  </div>
                </div>

                <div className="studio-setting-group">
                  {post?.id && (
                    <div className="studio-setting-continuation">
                      <span className="studio-setting-sublabel">系列接续</span>
                      <div className="studio-continuation-row">
                        <p className="ps-muted">
                          {continuation?.is_continuation
                            ? (continuation.source?.state === 'available'
                              ? `↳ 接着《${continuationLabel(continuation.source)}》写`
                              : '接着写的文章已不在')
                            : laterCount > 0
                              ? `已作为起点，后续接着写了 ${laterCount} 篇`
                              : '未关联前后文章'}
                        </p>
                        <div className="studio-continuation-btns">
                          <button
                            type="button"
                            className="wood-tool-btn"
                            disabled={busy || !online}
                            onClick={onOpenContinuation}
                          >
                            <StudioInkMark name="link" size={18} />
                            <span>管理接续</span>
                          </button>
                          {continuation?.can_continue && (
                            <button
                              type="button"
                              className="wood-tool-btn"
                              disabled={busy || startingContinuation || !online}
                              onClick={onStartContinuation}
                            >
                              <StudioInkMark name="continue" size={18} />
                              <span>{startingContinuation ? '正在新建…' : '接着写'}</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  {post?.published_at && onOpenRevisions && (
                    <div className="studio-setting-continuation">
                      <span className="studio-setting-sublabel">修订历史</span>
                      <div className="studio-continuation-row">
                        <p className="ps-muted">已发布文章每次保存修改前都会自动留存一份快照。</p>
                        <button
                          type="button"
                          className="wood-tool-btn wood-save-btn"
                          disabled={busy || !online}
                          onClick={onOpenRevisions}
                        >
                          查看历史版本
                        </button>
                      </div>
                    </div>
                  )}

                  <label className="studio-setting-field">
                    <span>地点</span>
                    <input value={form.location} maxLength={255} onChange={(event) => change('location', event.target.value)} />
                  </label>
                  <label className="studio-switch-row">
                    <span className="studio-switch-copy">
                      <span>显示地点</span>
                      <small>打开后，登录的读者能在公开文章中看到地点。</small>
                    </span>
                    <input
                      type="checkbox"
                      className="studio-switch-input"
                      checked={form.show_location}
                      onChange={(event) => change('show_location', event.target.checked)}
                    />
                  </label>
                </div>
              </fieldset>

              {uploader.progress?.target === 'cover' && <p className="ps-muted" role="status">正在上传封面…</p>}
              {uploader.error && <State kind="error">{uploader.error}</State>}
              {mediaError && <State kind="error">{mediaError}</State>}
              {conflict && <State kind="error">请先处理版本冲突。</State>}
              {!online && <p className="ps-muted" role="status">联网后可以提交发布设置。</p>}
              {widenPosts && (
                <div className="studio-chain-warning" role="alert">
                  <p>{saveError.message || '公开这篇后，同系列下面这些仅自己可见的文章也会一并公开：'}</p>
                  {widenPosts.length > 0 && (
                    <ul>
                      {widenPosts.map((item) => <li key={item.id}>《{continuationLabel(item)}》</li>)}
                    </ul>
                  )}
                </div>
              )}
              {!widenPosts && (validation || chainError || saveError) && (
                <State kind="error">{validation || chainError || saveError.message}</State>
              )}
            </form>
          </div>

          <div
            id={outlinePanelId}
            role="tabpanel"
            aria-labelledby={outlineTabId}
            hidden={tab !== 'outline'}
            className="studio-drawer-outline-pane"
          >
            <section className="studio-drawer-section" aria-label="文章大纲">
              <h3 className="studio-drawer-section-title">大纲目录</h3>
              {outline.length === 0 ? (
                <p className="studio-outline-empty ps-muted">
                  在正文中使用 <code>#</code>、<code>##</code>、<code>###</code> 划分章节，这里会自动生成可跳转的目录。
                </p>
              ) : (
                <ul className="studio-outline-list">
                  {outline.map((item) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        className="studio-outline-item"
                        data-level={item.level}
                        onClick={() => onJumpHeading?.(item)}
                      >
                        <span className="studio-outline-dot" aria-hidden="true" />
                        <span className="studio-outline-text">{item.text}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="studio-drawer-section" aria-label="排版与外观">
              <h3 className="studio-drawer-section-title">写作字体与外观</h3>
              <div className="studio-font-cards" role="group" aria-label="正文字体">
                {FONT_OPTIONS.map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    className="studio-font-card"
                    aria-pressed={writingFont === item.value}
                    onClick={() => onWritingFontChange?.(item.value)}
                  >
                    <span className="studio-font-sample" data-font={item.value} aria-hidden="true">{item.sample}</span>
                    <span className="studio-font-label">{item.label}</span>
                  </button>
                ))}
              </div>
              <div className="studio-drawer-pref-row">
                <span className="studio-pref-label">显示主题</span>
                <div className="studio-drawer-theme-actions">
                  <ThemeToggle />
                  <Link className="ps-nav-link studio-drawer-blog-link" to="/" target="_blank" rel="noopener">
                    <span>回到博客</span>
                    <span aria-hidden="true">↗</span>
                  </Link>
                </div>
              </div>
            </section>

            <section className="studio-drawer-section" aria-label="常用快捷键">
              <h3 className="studio-drawer-section-title">快捷键</h3>
              <dl className="studio-shortcut-list">
                {SHORTCUT_LEGEND.map((item) => (
                  <div key={item.desc} className="studio-shortcut-row">
                    <dt>{item.desc}</dt>
                    <dd><KeyCombo keys={item.keys} /></dd>
                  </div>
                ))}
              </dl>
            </section>
          </div>
        </div>

        {tab === 'settings' && (
          <footer className="studio-drawer-footer">
            <button type="button" className="wood-tool-btn wood-save-btn" onClick={onClose} disabled={busy}>
              返回写作
            </button>
            <button
              type="submit"
              form={formId}
              className="wood-cta"
              disabled={busy || saving || conflict || !online}
            >
              <span>{submitting ? '正在提交…' : widenPosts ? '确认公开整串并发布' : (draft ? '发布文章' : '保存修改')}</span>
              <span className="wood-cta-arrow" aria-hidden="true"><InkArrow size={16} /></span>
            </button>
          </footer>
        )}
      </aside>
    </div>
  )
}
