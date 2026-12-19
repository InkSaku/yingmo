import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { createCategory } from '../api/taxonomy.js'
import { selectTheme, useTheme } from '../app/theme.js'
import { useDraftInput } from './useDraftInput.js'
import { continuationLabel } from '../data/continuations.js'
import { articleSlugFromTitle, validArticleSlug } from '../data/studioSlug.js'
import { useCategoryOptions } from '../data/useTaxonomy.js'
import { StudioDrawerOutline } from './StudioOutline.jsx'
import { revealOutlineItem } from './useOutlineLocation.js'
import { StudioPublishChecks } from './StudioPublishChecks.jsx'
import { StudioCoverInput, StudioCoverTarget } from './StudioCoverTarget.jsx'
import { KeyCombo, State } from './Primitives.jsx'
import { StudioArticlePicker, StudioArticleSwitch } from './StudioArticleFields.jsx'
import { StudioEditorMark } from './StudioEditorMark.jsx'
import { WritingLines } from './StudioWaiting.jsx'
import { StudioTagPicker } from './StudioTagPicker.jsx'

export function validateArticle(form, slug) {
  if (!form.title.trim()) return '请填写文章标题。'
  if (!form.body.trim()) return '请先写下正文。'
  if (!validArticleSlug(slug)) return '文章网址需使用小写字母、数字和连字符。'
  return ''
}

// 和后端 summary 字段的上限一致。
const LEAD_MAX = 500
const THEME_OPTIONS = [
  { value: 'system', label: '跟随系统' },
  { value: 'light', label: '浅色' },
  { value: 'dark', label: '深色' },
]

function DrawerThemeSegment() {
  const theme = useTheme()

  return (
    <div className="lp-seg studio-theme-seg" role="group" aria-label="显示主题">
      {THEME_OPTIONS.map((option) => (
        <button
          key={option.value}
          type="button"
          className="lp-seg-btn"
          aria-pressed={theme === option.value}
          onClick={() => selectTheme(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

const FONT_OPTIONS = [
  { value: 'serif', label: '宋体', sample: '宋' },
  { value: 'sans', label: '无衬线', sample: '黑' },
  { value: 'mono', label: '等宽', sample: '码' },
]

const SHORTCUT_LEGEND = [
  { desc: '指令面板', keys: ['⌘', 'K'] },
  { desc: '开关预览', keys: ['⌘', '\\'] },
  { desc: '设置与大纲', keys: ['⌘', '.'] },
  { desc: '保存改动', keys: ['⌘', 'S'] },
  { desc: '加粗', keys: ['⌘', 'B'] },
  { desc: '斜体', keys: ['⌘', 'I'] },
  { desc: '插入链接', keys: ['Shift', '⌘', 'K'] },
]

export function StudioPublishSettings({
  open,
  tab = 'settings',
  initialSection,
  onTabChange,
  onClose,
  onSubmit,
  studio,
  preview,
  media,
  cover,
  onCoverFiles,
  uploadBusy,
  uploader,
  outline = [],
  outlineOffset,
  onJumpHeading,
  writingFont = 'serif',
  onWritingFontChange,
  onSaveDraft,
  canSaveDraft,
  saveValidation,
  onOpenContinuation,
  onStartContinuation,
  startingContinuation = false,
  continuationError,
  onOpenRevisions,
}) {
  const { form, post, edit, saving, saveError, online, conflict } = studio
  const [suggestion, setSuggestion] = useState(null)
  const [issue, setIssue] = useState(null)
  const validation = issue && issue.title === form.title && issue.slug === form.slug
    && issue.hasBody === Boolean(form.body.trim()) ? issue.message : ''
  const setValidation = message => setIssue(message
    ? { message, title: form.title, slug: form.slug, hasBody: Boolean(form.body.trim()) } : null)
  const [submitting, setSubmitting] = useState(false)
  const [quickCatOpen, setQuickCatOpen] = useState(false)
  const [quickCatName, setQuickCatName] = useState('')
  const [quickCatBusy, setQuickCatBusy] = useState(false)
  const [quickCatError, setQuickCatError] = useState('')
  const categoryOptions = useCategoryOptions(open && online)
  const coverInput = useRef(null)
  const coverTarget = useRef(null)
  const drawerBody = useRef(null)
  const coverHeading = useRef(null)
  const layerRef = useRef(null)
  const panelRef = useRef(null)
  const widenWarningRef = useRef(null)
  const leadId = useId()
  const settingsTabId = useId()
  const outlineTabId = useId()
  const settingsPanelId = useId()
  const outlinePanelId = useId()
  const coverLabelId = useId()
  const categoryLabelId = useId()

  const titleInput = useDraftInput(form.title, value => change('title', value))
  const summaryInput = useDraftInput(form.summary ?? '', value => change('summary', value))
  const slugInput = useDraftInput(form.slug, value => change('slug', value))
  const locationInput = useDraftInput(form.location, value => change('location', value))

  const draft = !post || post.status === 'draft'
  const busy = submitting || Boolean(uploader.progress)
  const autoSlug = draft && !form.slug.trim()
  const { title } = form
  const showSettings = open && tab === 'settings'
  const coverOptions = [
    { value: null, label: '不设题图' },
    ...media.filter((item) => item.kind === 'image').map((item, index) => ({
      value: item.id,
      label: item.original_filename || item.alt_text || `图片 ${index + 1}`,
    })),
  ]
  if (form.cover_media_id && !cover) {
    coverOptions.push({ value: form.cover_media_id, label: '题图暂不可用' })
  }
  const categories = categoryOptions.items
  const categoryItems = [{ value: null, label: '不设分类' }]
  if (post?.category && !categories.some((item) => item.id === post.category.id)) {
    const { id, name, is_active } = post.category
    categoryItems.push({ value: id, label: is_active === false ? `${name}（已停用）` : name })
  }
  categoryItems.push(...categories.map((item) => ({ value: item.id, label: item.name })))
  if (form.category_id && !categoryItems.some((item) => item.value === form.category_id)) {
    categoryItems.push({ value: form.category_id, label: '当前分类' })
  }
  const visibilityPending = post && post.visibility !== form.visibility
  const continuation = post?.continuation
  const chainPosts = continuation?.chain_posts ?? []
  const chainCount = chainPosts.length
  const laterCount = continuation?.later?.length ?? 0
  const widenPosts = saveError?.code === 'CONTINUATION_WIDEN_CONFIRM' ? (saveError.details?.posts ?? []) : null
  const verify = Boolean(saveError?.pendingPublication)
  const duplicateSlug = saveError?.code === 'DUPLICATE_RESOURCE' && /slug|网址/i.test(saveError.message)
  const message = validation || saveValidation || (duplicateSlug ? '文章网址已被占用，请换一个。' : saveError?.message)
  const submitLabel = verify ? '核对结果' : draft ? '发布文章' : '保存修改'
  const invalidTitle = Boolean(validation && !title.trim())
  const invalidSlug = duplicateSlug || Boolean((validation || saveValidation) && message.includes('网址'))
  const warningId = useId()
  const titleField = useRef(null)
  const slugField = useRef(null)
  useLayoutEffect(() => {
    if (!showSettings || submitting || saving || verify) return
    const input = invalidTitle ? titleField.current : invalidSlug ? slugField.current : null
    if (input) {
      input.focus({ preventScroll: true })
      input.scrollIntoView({ block: 'nearest' })
    }
  }, [invalidTitle, invalidSlug, showSettings, submitting, saving, verify])
  const confirmLabel = draft ? '确认公开整串并发布' : '确认公开整串并保存'
  const shownSlug = form.slug.trim() || (suggestion?.title === title ? suggestion.slug : '')
  const destination = form.visibility === 'public'
    ? {
        title: draft ? '发布后公开' : (visibilityPending ? '保存后公开' : '已公开'),
        slug: shownSlug,
        note: '读者不用登录，就能在文章列表里读到这一篇。',
      }
    : {
        title: draft ? '发布后仅自己可见' : (visibilityPending ? '保存后仅自己可见' : '仅自己可见'),
        slug: shownSlug,
        note: '只留在写作后台，读者看不到，也不进相册。',
      }

  useLayoutEffect(() => {
    const layer = layerRef.current
    if (!open || !layer) return undefined
    layer.showModal()
    panelRef.current?.focus({ preventScroll: true })
    return () => {
      if (layer.open) layer.close()
    }
  }, [open])

  useLayoutEffect(() => {
    const body = drawerBody.current
    if (!open || !body) return
    // 只滚抽屉正文，保留下面的发布按钮和编辑器原来的阅读位置。
    function revealField() {
      const field = document.activeElement
      if (!body.contains(field) || !field.matches('input, textarea') || !matchMedia('(max-width: 960px)').matches) return
      const bounds = body.getBoundingClientRect()
      const rect = field.getBoundingClientRect()
      const gap = Math.max(0, Math.min(6, (bounds.height - rect.height) / 2))
      if (rect.bottom > bounds.bottom) body.scrollTop += rect.bottom - bounds.bottom + gap
      else if (rect.top < bounds.top) body.scrollTop += rect.top - bounds.top - gap
    }
    const observer = new ResizeObserver(revealField)
    observer.observe(body)
    body.addEventListener('focusin', revealField)
    return () => {
      observer.disconnect()
      body.removeEventListener('focusin', revealField)
    }
  }, [open])

  useLayoutEffect(() => {
    if (!open) return
    if (showSettings && initialSection === 'cover') {
      coverTarget.current?.focus({ preventScroll: true })
      coverHeading.current?.scrollIntoView({ block: 'start' })
    } else if (drawerBody.current) {
      drawerBody.current.scrollTop = 0
      if (!showSettings) revealOutlineItem(drawerBody.current)
    }
  }, [open, showSettings, initialSection])

  useLayoutEffect(() => {
    if (open && tab === 'settings' && saveError?.code === 'CONTINUATION_WIDEN_CONFIRM') widenWarningRef.current?.focus()
  }, [open, tab, saveError])

  useEffect(() => {
    if (!online || !autoSlug || !title.trim()) return undefined
    let active = true
    articleSlugFromTitle(title).then((slug) => {
      if (active) setSuggestion({ title, slug })
    }).catch(() => {})
    return () => { active = false }
  }, [online, autoSlug, title])

  function change(field, value) {
    setValidation('')
    edit({ [field]: value })
  }

  // 只改表单，随「保存修改」或发布一起提交；改回原样就不算改动（D-156）。
  function toggleIllustration(checked) {
    if (!cover) return
    const saved = Boolean(media.find((item) => item.id === cover.id)?.is_illustration)
    change('cover_illustration', checked === saved ? null : { media_id: cover.id, value: checked })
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

  async function submit() {
    if (saving || busy || conflict || !online) return
    setSubmitting(true)
    setValidation('')
    try {
      if (verify) {
        await onSubmit('verify')
        return
      }
      const slug = autoSlug ? await articleSlugFromTitle(title) : form.slug.trim().toLowerCase()
      const reason = validateArticle(form, slug)
      if (reason) {
        setValidation(reason)
        return
      }
      await onSubmit(draft ? 'publish' : 'manual', slug, { confirmWidenChain: Boolean(widenPosts) })
    } catch {
      setValidation('暂时无法生成文章网址，请手动填写。')
    } finally {
      setSubmitting(false)
    }
  }

  function handleTabKeyDown(event) {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault()
      event.currentTarget.querySelector('[role="tab"][aria-selected="false"]')?.focus()
      onTabChange?.(tab === 'settings' ? 'outline' : 'settings')
    }
  }

  function keepFocusInDrawer(event) {
    if (event.key !== 'Tab' || event.defaultPrevented) return
    const focusable = [...event.currentTarget.querySelectorAll('a[href], button, input, select, textarea, [tabindex]')]
      .filter((item) => item.tabIndex >= 0 && !item.matches(':disabled') && item.getClientRects().length)
    if (!focusable.length) return
    const active = document.activeElement
    const first = focusable[0]
    const last = focusable[focusable.length - 1]
    if (event.shiftKey ? (active === first || active === panelRef.current) : active === last) {
      event.preventDefault()
      const target = event.shiftKey ? last : first
      target.focus()
    }
  }

  return (
    <dialog
      ref={layerRef}
      className="studio-drawer-layer"
      data-open={open || undefined}
      aria-label="文章设置与大纲"
      onKeyDown={keepFocusInDrawer}
      onCancel={(event) => {
        event.preventDefault()
        if (!busy) onClose()
      }}
    >
      <div
        className="studio-drawer-backdrop"
        aria-hidden="true"
        onClick={() => { if (!busy) onClose() }}
      />
      <div
        ref={panelRef}
        className="studio-drawer"
        tabIndex={-1}
      >
        <header className="studio-drawer-head">
          <div className="lp-seg studio-drawer-tabs" role="tablist" aria-label="文章侧栏" onKeyDown={handleTabKeyDown}>
            <button
              id={settingsTabId}
              type="button"
              role="tab"
              className="lp-seg-btn"
              data-qa="drawer-tab-settings"
              aria-selected={tab === 'settings'}
              aria-controls={settingsPanelId}
              tabIndex={tab === 'settings' ? 0 : -1}
              onClick={() => onTabChange?.('settings')}
            >
              <span>发布设置</span>
            </button>
            <button
              id={outlineTabId}
              type="button"
              role="tab"
              className="lp-seg-btn"
              data-qa="drawer-tab-outline"
              aria-selected={tab === 'outline'}
              aria-controls={outlinePanelId}
              tabIndex={tab === 'outline' ? 0 : -1}
              onClick={() => onTabChange?.('outline')}
            >
              <span>大纲</span>
              {outline.length > 0 && <span className="lp-seg-count">{outline.length}</span>}
            </button>
          </div>
          <button
            type="button"
            className="lp-btn is-square"
            aria-label="关闭侧栏"
            disabled={busy}
            onClick={() => { if (!busy) onClose() }}
          >
            <StudioEditorMark name="close" />
          </button>
        </header>

        <div className="studio-drawer-body" ref={drawerBody}>
          <div
            id={settingsPanelId}
            role="tabpanel"
            aria-labelledby={settingsTabId}
            hidden={tab !== 'settings'}
          >
            <div className="studio-publish-form studio-drawer-form">
              <fieldset disabled={submitting}>
                <section className="studio-publish-summary" aria-label="发布去向" data-visibility={form.visibility}>
                  <div className="studio-publish-summary-head">
                    <p className="studio-publish-summary-title">{destination.title}</p>
                    <fieldset className="studio-visibility">
                      <legend className="ps-sr-only">可见范围</legend>
                      <div className="lp-seg studio-visibility-tabs">
                        {[
                          ['public', '公开'],
                          ['private', '仅自己'],
                        ].map(([value, label]) => (
                          <label className="lp-seg-btn studio-visibility-option" key={value}>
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
                  {form.visibility === 'public' && destination.slug && (
                    <p className="studio-publish-summary-url">
                      <span aria-hidden="true">/posts/</span>{destination.slug}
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

                {showSettings && (
                  <StudioPublishChecks form={form} preview={preview} media={media} cover={cover} edit={edit}
                    leadId={leadId} onJumpHeading={onJumpHeading} outline={outline} />
                )}

                <div className="studio-setting-group">
                  <label className="studio-setting-field">
                    <span>标题</span>
                    <input
                      type="text"
                      maxLength={240}
                      {...titleInput}
                      ref={titleField}
                      aria-invalid={invalidTitle || undefined}
                      aria-describedby={invalidTitle ? warningId : undefined}
                      placeholder="写下标题"
                    />
                  </label>
                  <div className="studio-setting-field">
                    <label htmlFor={leadId}>导语</label>
                    <textarea
                      id={leadId}
                      className="studio-lead-input"
                      rows={3}
                      maxLength={LEAD_MAX}
                      {...summaryInput}
                      placeholder="一两句话说这篇写了什么"
                      aria-describedby={`${leadId}-note`}
                    />
                    <p className="studio-lead-meta" id={`${leadId}-note`}>
                      <span>放在文章卷首，也用在文章列表和搜索结果里。留空时从正文开头截取。</span>
                      <span aria-hidden="true">{Array.from(form.summary ?? '').length} / {LEAD_MAX}</span>
                    </p>
                  </div>
                  <label className="studio-setting-field">
                    <span>文章网址</span>
                    <span className="studio-slug-field">
                      <span aria-hidden="true">/posts/</span>
                      <input
                        type="text"
                        maxLength={180}
                        {...slugInput}
                        ref={slugField}
                        aria-invalid={invalidSlug || undefined}
                        aria-describedby={invalidSlug ? warningId : undefined}
                        autoCapitalize="none"
                        spellCheck={false}
                        autoComplete="off"
                        placeholder={suggestion?.title === title ? suggestion.slug : (draft ? '由标题生成' : undefined)}
                      />
                    </span>
                  </label>
                </div>

                <div className="studio-setting-group">
                  <div className="studio-setting-field">
                    <span id={coverLabelId} ref={coverHeading} className="studio-cover-heading">文章题图</span>
                    <div className="editor-setting-content">
                      <div className="editor-setting-choices">
                        {showSettings && (
                          <StudioArticlePicker
                            labelId={coverLabelId}
                            options={coverOptions}
                            value={form.cover_media_id}
                            prompt="从稿件选图"
                            status="未设置"
                            disabled={busy}
                            onChange={(value) => change('cover_media_id', value)}
                          />
                        )}
                        <button
                          className="lp-btn is-sm"
                          type="button"
                          disabled={submitting || uploadBusy}
                          onClick={() => coverInput.current?.click()}
                        >
                          <StudioEditorMark name="image" size={14} />
                          <span>上传题图</span>
                        </button>
                        <StudioCoverInput ref={coverInput} onFiles={onCoverFiles} />
                      </div>
                      <StudioCoverTarget ref={coverTarget} compact cover={cover} onFiles={onCoverFiles}
                        busy={submitting || uploadBusy} uploader={uploader} />
                      {uploader.progress?.target === 'cover' && <span className="ps-sr-only" role="status">正在上传题图…</span>}
                      {uploader.error && <State kind="error">{uploader.error}</State>}
                      {cover && (
                        <div className="editor-setting-cover">
                          <button type="button" className="lp-btn is-danger" disabled={busy}
                            onClick={() => change('cover_media_id', null)}>移除题图</button>
                          <StudioArticleSwitch
                            label="题图是插画"
                            description="打开后叠印在纸上显示，不进入相册。"
                            checked={Boolean(cover.is_illustration)}
                            onChange={toggleIllustration}
                          />
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                <div className="studio-setting-group">
                  <div className="studio-setting-field">
                    <span id={categoryLabelId}>分类</span>
                    <div className="editor-setting-content">
                      <div className="editor-setting-choices">
                        {showSettings && online && categoryOptions.loading && categoryItems.length === 1 ? (
                          <div className="editor-setting-status">
                            <WritingLines local className="is-category" label="正在读取分类" lines={[58]} />
                          </div>
                        ) : showSettings && (
                          <StudioArticlePicker
                            labelId={categoryLabelId}
                            options={categoryItems}
                            value={form.category_id}
                            status="未设置"
                            onChange={(value) => change('category_id', value)}
                          />
                        )}
                        <button
                          type="button"
                          className="lp-btn is-sm"
                          disabled={!online || submitting}
                          aria-expanded={quickCatOpen}
                          onClick={() => {
                            setQuickCatOpen((value) => !value)
                            setQuickCatError('')
                          }}
                        >
                          {quickCatOpen ? '收起' : '+ 新建分类'}
                        </button>
                      </div>
                      {categoryOptions.error && (
                        <p className="studio-inline-error">
                          分类选项加载失败。
                          <button type="button" className="lp-btn is-sm" onClick={categoryOptions.refresh}>重试</button>
                        </p>
                      )}
                      {quickCatOpen && (
                        <div className="studio-quick-cat">
                          <input
                            type="text"
                            aria-label="新分类名称"
                            maxLength={100}
                            placeholder="输入新分类名"
                            disabled={quickCatBusy}
                            value={quickCatName}
                            onChange={(event) => {
                              setQuickCatName(event.target.value)
                              setQuickCatError('')
                            }}
                            onKeyDown={(event) => {
                              if (event.key === 'Enter' && !event.nativeEvent.isComposing && event.nativeEvent.keyCode !== 229) {
                                event.preventDefault()
                                void handleQuickCreateCategory()
                              }
                            }}
                          />
                          <button
                            type="button"
                            className="lp-btn is-sm"
                            disabled={quickCatBusy || !quickCatName.trim()}
                            onClick={() => void handleQuickCreateCategory()}
                          >
                            {quickCatBusy ? '创建中…' : '创建'}
                          </button>
                        </div>
                      )}
                      {quickCatError && <p className="studio-inline-error">{quickCatError}</p>}
                    </div>
                  </div>

                  <div className="studio-setting-field">
                    <span>标签</span>
                    <StudioTagPicker
                      value={form.tag_names}
                      onChange={(nextTags) => change('tag_names', nextTags)}
                      disabled={submitting || !online}
                      initialTags={post?.tags ?? []}
                      active={showSettings && online}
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
                            className="lp-btn is-sm"
                            disabled={busy || !online}
                            onClick={onOpenContinuation}
                          >
                            <StudioEditorMark name="link" size={14} />
                            <span>串前后篇</span>
                          </button>
                          {continuation?.can_continue && (
                            <button
                              type="button"
                              className="lp-btn is-sm"
                              disabled={busy || startingContinuation || !online || !studio.localAvailable}
                              onClick={onStartContinuation}
                            >
                              <StudioEditorMark name="continue" size={14} />
                              <span>{startingContinuation ? '正在新建…' : '写续篇'}</span>
                            </button>
                          )}
                        </div>
                      </div>
                      {!studio.localAvailable && continuation?.can_continue && <p role="alert">请先保存修改再写续篇。</p>}
                      {continuationError && <p className="studio-inline-error" role="alert">{continuationError}</p>}
                    </div>
                  )}

                  {post?.id && onOpenRevisions && (
                    <div className="studio-setting-continuation">
                      <span className="studio-setting-sublabel">修订历史</span>
                      <div className="studio-continuation-row">
                        <p className="ps-muted">{draft ? '大段删减前自动留下正文快照，最多保留 10 份。' : '每次保存修改前都会自动留存一份快照。'}</p>
                        <div className="studio-continuation-btns">
                          <button
                            type="button"
                            className="lp-btn is-sm"
                            disabled={busy || !online}
                            onClick={onOpenRevisions}
                          >
                            <StudioEditorMark name="clock" size={14} />
                            <span>查看历史版本</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  <label className="studio-setting-field">
                    <span>地点</span>
                    <input
                      type="text"
                      {...locationInput}
                      maxLength={255}
                      placeholder="例如：图书馆、海边"
                    />
                  </label>
                  <StudioArticleSwitch
                    label="显示地点"
                    description="读者可在这篇公开文章里看到地点。"
                    checked={form.show_location}
                    onChange={(checked) => change('show_location', checked)}
                  />
                </div>
              </fieldset>

              {conflict && <State kind="error">请先处理版本冲突。</State>}
              {widenPosts && (
                <div ref={widenWarningRef} tabIndex={-1} className="studio-chain-warning" role="alert">
                  <p>{saveError.message || '公开这篇后，同系列下面这些仅自己可见的文章也会一并公开：'}</p>
                  {widenPosts.length > 0 && (
                    <ul>
                      {widenPosts.map((item) => <li key={item.id}>《{continuationLabel(item)}》</li>)}
                    </ul>
                  )}
                </div>
              )}
            </div>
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
              {open && tab === 'outline' && (
                <StudioDrawerOutline outline={outline} offset={outlineOffset} onJump={onJumpHeading} />
              )}
              {outline.length === 0 && (
                <p className="studio-outline-empty ps-muted">
                  在正文中使用 <code>#</code>、<code>##</code>、<code>###</code> 划分章节，这里会自动生成可跳转的目录。
                </p>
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
                <DrawerThemeSegment />
              </div>
              <div className="studio-drawer-pref-row">
                <span className="studio-pref-label">公开站点</span>
                <Link className="lp-btn is-sm" to="/" target="_blank" rel="noopener">
                  <StudioEditorMark name="article" size={14} />
                  <span>回到博客</span>
                  <StudioEditorMark name="upRight" size={13} />
                </Link>
              </div>
            </section>

            <section className="studio-drawer-section" aria-label="常用快捷键">
              <h3 className="studio-drawer-section-title">快捷键</h3>
              <dl className="studio-shortcut-list">
                {SHORTCUT_LEGEND.map((item) => (
                  <div key={item.desc} className="studio-shortcut-row">
                    <dt>{item.desc}</dt>
                    <dd>
                      <span className="ps-sr-only">{item.keys.join(' + ')}</span>
                      <KeyCombo keys={item.keys} />
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          </div>
        </div>

        {tab === 'settings' && (
          <footer className="studio-drawer-footer">
            {!widenPosts && message && (
              <p id={warningId} className="studio-submit-error" role="alert">{message}</p>
            )}
            {!online && !message && (
              <p className="studio-submit-error" role="status">联网后可以提交发布设置。</p>
            )}
            {onSaveDraft && (
              <button
                type="button"
                className="lp-btn editor-drawer-save"
                onClick={() => void onSaveDraft()}
                disabled={!canSaveDraft || busy}
              >
                保存草稿
              </button>
            )}
            <button type="button" className="lp-btn" onClick={onClose} disabled={busy}>
              返回写作
            </button>
            <button
              type="button"
              onClick={submit}
              className="lp-cta"
              disabled={busy || saving || conflict || !online}
            >
              <span>{submitting ? (verify ? '正在核对…' : '正在提交…') : (widenPosts ? confirmLabel : submitLabel)}</span>
              <StudioEditorMark name="right" size={14} />
            </button>
          </footer>
        )}
      </div>
    </dialog>
  )
}
