import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../../app/auth/use-auth.js'
import { applyMarkdownFormat, extractMarkdownOutline, insertImagePlaceholders, measureTextareaRange } from '../../content/markdownEditing.js'
import { continuationGapLabel, continuationLabel } from '../../data/continuations.js'
import { clockTime, ledgerDate } from '../../data/feedFormat.js'
import { NOTEBOOK_ACCEPT } from '../../data/notebookFile.js'
import { changedCharCount, hasInvalidDraftSlug, studioDraftStats, studioSaveLabel, studioSaveTone } from '../../data/studioDraft.js'
import { useContinuationDraftStarter } from '../../data/useContinuations.js'
import { useNotebookImport } from '../../data/useNotebookImport.js'
import { useStudioPost } from '../../data/useStudioPost.js'
import { IMAGE_ACCEPT, useStudioUpload } from '../../data/useStudioUpload.js'
import { StudioImage } from '../../media/StudioImage.jsx'
import { ContinuationLinkDialog } from '../../ui/ContinuationLinkDialog.jsx'
import { State } from '../../ui/Primitives.jsx'
import { StudioCommandPalette } from '../../ui/StudioCommandPalette.jsx'
import { StudioConflict } from '../../ui/StudioConflict.jsx'
import { StudioInkstone } from '../../ui/StudioInkstone.jsx'
import { StudioSeal } from '../../ui/StudioSeal.jsx'
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  BoldIcon,
  BulletListIcon,
  ChainSeriesIcon,
  CodeIcon,
  CommandIcon,
  CoverImageIcon,
  ExternalLinkIcon,
  HeadingIcon,
  InkRuleStroke,
  ItalicIcon,
  LinkIcon,
  MathIcon,
  NotebookIcon,
  OrderedListIcon,
  OutlineIcon,
  PlusIcon,
  ProofBookIcon,
  QuoteIcon,
  SaveIcon,
  SlidersIcon,
  TrashIcon,
  TypeFontIcon,
} from '../../ui/StudioIcons.jsx'
import { StudioPreview } from '../../ui/StudioPreview.jsx'
import { StudioPublishSettings, validateArticle } from '../../ui/StudioPublishSettings.jsx'
import { QuickInsertPopover, StudioSource } from '../../ui/StudioSource.jsx'

const NARROW_QUERY = '(max-width: 960px)'
const WRITING_FONT_KEY = 'yingmo-studio-font'
const WRITING_FONT_LABEL = { sans: '无衬线', serif: '宋体', mono: '等宽' }

function readWritingFont() {
  try {
    const saved = localStorage.getItem(WRITING_FONT_KEY)
    return saved === 'serif' || saved === 'mono' ? saved : 'sans'
  } catch {
    return 'sans'
  }
}

function subscribeNarrow(callback) {
  if (typeof window === 'undefined' || !window.matchMedia) return () => {}
  const media = window.matchMedia(NARROW_QUERY)
  media.addEventListener('change', callback)
  return () => media.removeEventListener('change', callback)
}

function getNarrowSnapshot() {
  if (typeof window === 'undefined' || !window.matchMedia) return false
  return window.matchMedia(NARROW_QUERY).matches
}

function useIsNarrow() {
  return useSyncExternalStore(subscribeNarrow, getNarrowSnapshot, () => false)
}

function EditorStatus({ message, retry }) {
  return (
    <main className="ps-container studio-workspace studio-notice" id="main" tabIndex={-1}>
      <h1 className="ps-h2">{message ? '文章暂时打不开' : '正在打开文章…'}</h1>
      {message && <State kind="error">{message}</State>}
      {retry && <button type="button" className="ps-chip" onClick={retry}>重试</button>}
      <Link className="studio-back" to="/studio">
        <ArrowLeftIcon size={14} className="studio-back-arrow" />
        <span>回到文章</span>
      </Link>
    </main>
  )
}

function StudioEditorSession({ postId, editorKey, pendingNotebook }) {
  const { user } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const assignPost = useCallback((id) => {
    void navigate(`/studio/${id}`, { replace: true, state: { studioEditorKey: editorKey } })
  }, [navigate, editorKey])

  const studio = useStudioPost(user.id, postId, assignPost)
  const uploader = useStudioUpload()
  const { post, form, edit, save, uploads, loading, loadError, retryLoad, saving, dirty, online, conflict } = studio
  const notebook = useNotebookImport({ form, edit })
  const starter = useContinuationDraftStarter()

  const consumedNotebook = useRef(null)
  const titleRef = useRef(null)
  const bodyRef = useRef(null)
  const coverInputRef = useRef(null)
  const bodyFilesInputRef = useRef(null)
  const notebookInputRef = useRef(null)
  const lastPointerRef = useRef(null)

  const isNarrow = useIsNarrow()
  const [proofOpen, setProofOpen] = useState(false)
  const [drawer, setDrawer] = useState({ open: false, tab: 'settings' })
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [gutterInsertOpen, setGutterInsertOpen] = useState(false)
  const [footerInsertOpen, setFooterInsertOpen] = useState(false)
  const [dialog, setDialog] = useState(null)
  const [validation, setValidation] = useState('')
  const [writingFont, setWritingFont] = useState(readWritingFont)
  const [scrolled, setScrolled] = useState(() => (typeof window !== 'undefined' ? window.scrollY > 20 : false))
  const [typingQuiet, setTypingQuiet] = useState(false)
  const [titleFocused, setTitleFocused] = useState(false)
  const [bodyFocused, setBodyFocused] = useState(false)
  const [baselineBody, setBaselineBody] = useState(null)
  const [justPublished, setJustPublished] = useState(false)
  const lastStatus = useRef(null)

  const draft = !post || post.status === 'draft'
  const plain = form.content_format === 'plain'
  const media = useMemo(() => {
    const result = new Map([...(post?.bound_media ?? []), ...uploads].map((photo) => [photo.id, photo]))
    if (post?.cover_media) result.set(post.cover_media.id, post.cover_media)
    return [...result.values()]
  }, [post, uploads])
  const cover = media.find((photo) => photo.id === form.cover_media_id) || null
  const uploadBusy = Boolean(uploader.progress || notebook.progress)
  const stats = useMemo(() => studioDraftStats(form.body), [form.body])
  const outline = useMemo(() => (plain ? [] : extractMarkdownOutline(form.body)), [form.body, plain])
  const saveTone = studioSaveTone(studio)
  const savedAt = post?.updated_at ? clockTime(post.updated_at) : ''
  // 写作页用研墨、落墨的说法；离线、冲突和出错仍用原来的提示
  // 只有草稿会自动保存，已发表的改动要手动保存，所以照旧提示「有待保存」
  const saveStatusText = saveTone === 'dirty' && draft && online && studio.localAvailable && !studio.recovered
    ? '研墨中'
    : saveTone === 'saving'
      ? '落墨中…'
      : saveTone === 'ok' && savedAt
        ? `已落墨 · ${savedAt}`
        : studioSaveLabel(studio)
  const published = post?.status === 'published'
  const changedChars = useMemo(
    () => (baselineBody === null ? 0 : changedCharCount(baselineBody, form.body)),
    [baselineBody, form.body],
  )
  const inkRuleDrawn = Boolean(form.title.trim() || form.body.trim() || titleFocused || bodyFocused)
  const inkRuleActive = titleFocused || bodyFocused

  const overlayOpen = drawer.open || paletteOpen || Boolean(dialog) || gutterInsertOpen || footerInsertOpen
  const hasAlert = Boolean(
    validation
    || starter.error
    || studio.saveError
    || uploader.error
    || notebook.error
    || notebook.notice
    || conflict
    || (!studio.localAvailable && dirty)
    || uploader.progress
    || notebook.progress,
  )
  const isTypingFaded = typingQuiet && !overlayOpen && !hasAlert

  useEffect(() => {
    if (!loading && !loadError && baselineBody === null) setBaselineBody(form.body)
  }, [loading, loadError, baselineBody, form.body])

  useEffect(() => {
    const status = post?.status ?? null
    if (lastStatus.current === 'draft' && status === 'published') setJustPublished(true)
    lastStatus.current = status
  }, [post?.status])

  const wakeChrome = useCallback(() => {
    setTypingQuiet(false)
  }, [])

  const markTyping = useCallback(() => {
    if (!overlayOpen) setTypingQuiet(true)
  }, [overlayOpen])

  const changeWritingFont = useCallback((nextFont) => {
    setWritingFont(nextFont)
    try {
      localStorage.setItem(WRITING_FONT_KEY, nextFont)
    } catch { /* 本地偏好不可写时仅在当前会话生效 */ }
  }, [])

  const resizeTitle = useCallback(() => {
    const element = titleRef.current
    if (!element) return
    element.style.height = 'auto'
    element.style.height = `${element.scrollHeight}px`
  }, [])

  useLayoutEffect(() => {
    if (loading || loadError) return
    resizeTitle()
  }, [loading, loadError, form.title, proofOpen, isNarrow, writingFont, resizeTitle])

  useEffect(() => {
    if (loading || loadError) return undefined
    let active = true
    window.addEventListener('resize', resizeTitle)
    document.fonts?.ready?.then(() => {
      if (active) resizeTitle()
    })
    return () => {
      active = false
      window.removeEventListener('resize', resizeTitle)
    }
  }, [loading, loadError, resizeTitle])

  useEffect(() => {
    function handleScroll() {
      setScrolled(window.scrollY > 20)
    }
    window.addEventListener('scroll', handleScroll, { passive: true })
    return () => window.removeEventListener('scroll', handleScroll)
  }, [])

  useEffect(() => {
    if (!typingQuiet) return undefined
    function handlePointerMove(event) {
      const prev = lastPointerRef.current
      lastPointerRef.current = { x: event.clientX, y: event.clientY }
      if (!prev) return
      if (Math.hypot(event.clientX - prev.x, event.clientY - prev.y) > 6) {
        setTypingQuiet(false)
      }
    }
    function handleKeyDown(event) {
      if (event.key === 'Escape') setTypingQuiet(false)
    }
    window.addEventListener('pointermove', handlePointerMove, { passive: true })
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      lastPointerRef.current = null
      window.removeEventListener('pointermove', handlePointerMove)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [typingQuiet])

  useEffect(() => {
    if (loading || loadError || !pendingNotebook || consumedNotebook.current === pendingNotebook) return
    consumedNotebook.current = pendingNotebook
    void navigate(location.pathname, { replace: true, state: { studioEditorKey: editorKey } })
    void notebook.importFile(pendingNotebook)
  }, [loading, loadError, pendingNotebook, location.pathname, navigate, editorKey, notebook])

  const selectBodyRange = useCallback(({ start, end }, previousFocus) => {
    requestAnimationFrame(() => {
      const textarea = bodyRef.current
      if (!textarea || (previousFocus && document.activeElement !== previousFocus)) return
      textarea.focus({ preventScroll: true })
      textarea.setSelectionRange(start, end)
    })
  }, [])

  const formatBody = useCallback((action) => {
    if (plain) return
    if (isNarrow && proofOpen) setProofOpen(false)
    const textarea = bodyRef.current
    if (!textarea) return
    const { value, selectionStart, selectionEnd } = textarea
    const result = applyMarkdownFormat(value, selectionStart, selectionEnd, action)
    edit({ body: result.body })
    selectBodyRange(result)
  }, [plain, isNarrow, proofOpen, edit, selectBodyRange])

  const insertBodyFiles = useCallback(async (chosen) => {
    const textarea = bodyRef.current
    if (!textarea || !chosen.length) return
    const { value, selectionEnd } = textarea
    const active = document.activeElement
    const images = await uploader.upload(chosen, 'body')
    if (!images.length) return
    let result
    edit(({ body }) => {
      const currentTextarea = bodyRef.current
      const position = currentTextarea && document.activeElement === currentTextarea
        ? currentTextarea.selectionEnd
        : (body === value ? selectionEnd : body.length)
      result = insertImagePlaceholders(body, position, images)
      return { body: result.body }
    }, images)
    if (active === textarea) selectBodyRange(result, active)
  }, [uploader, edit, selectBodyRange])

  const uploadCoverFile = useCallback(async (event) => {
    const chosen = Array.from(event.currentTarget.files || [])
    event.currentTarget.value = ''
    if (!chosen.length) return
    uploader.clearError()
    const [photo] = await uploader.upload(chosen, 'cover')
    if (photo) edit({ cover_media_id: photo.id }, [photo])
  }, [uploader, edit])

  const saveEdits = useCallback(async () => {
    const reason = draft
      ? (hasInvalidDraftSlug(form) ? '文章网址需使用小写字母、数字和连字符。' : '')
      : validateArticle(form, form.slug)
    if (reason) {
      setValidation(reason)
      return
    }
    setValidation('')
    await save('manual')
  }, [draft, form, save])

  const openDrawer = useCallback((nextTab = 'settings') => {
    setValidation('')
    uploader.clearError()
    notebook.clearMessages()
    starter.clearError()
    setTypingQuiet(false)
    setGutterInsertOpen(false)
    setFooterInsertOpen(false)
    setDrawer({ open: true, tab: nextTab })
  }, [uploader, notebook, starter])

  const closeDrawer = useCallback(() => {
    setDrawer((prev) => ({ ...prev, open: false }))
  }, [])

  const openContinuation = useCallback(() => {
    setValidation('')
    starter.clearError()
    setDrawer((prev) => ({ ...prev, open: false }))
    setDialog('continuation')
  }, [starter])

  const startContinuation = useCallback(async () => {
    if (!post?.id || uploadBusy) return
    const nextDraft = await starter.start(post.id)
    if (nextDraft) void navigate(`/studio/${nextDraft.id}`)
  }, [post?.id, uploadBusy, starter, navigate])

  const jumpToHeading = useCallback((item) => {
    if (isNarrow) {
      setProofOpen(false)
      setDrawer((prev) => ({ ...prev, open: false }))
    }
    requestAnimationFrame(() => {
      const textarea = bodyRef.current
      if (!textarea) return
      textarea.focus({ preventScroll: true })
      textarea.setSelectionRange(item.charOffset, item.charOffset)
      const measured = measureTextareaRange(textarea, item.charOffset, item.charOffset)
      if (!measured) return
      const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
      window.scrollTo({
        top: Math.max(0, window.scrollY + measured.top - 110),
        behavior: reduced ? 'instant' : 'smooth',
      })
    })
  }, [isNarrow])

  useEffect(() => {
    if (loading || loadError) return undefined
    function handleKeyDown(event) {
      if (event.isComposing || event.altKey || !(event.metaKey || event.ctrlKey)) return
      const key = event.key.toLowerCase()
      if (key === 's' && !event.shiftKey) {
        event.preventDefault()
        if (event.repeat || dialog || !dirty || !online || saving || conflict || uploadBusy) return
        void saveEdits()
        return
      }
      if (event.repeat || event.shiftKey) return
      if (key === 'k') {
        if (dialog) return
        event.preventDefault()
        setTypingQuiet(false)
        setGutterInsertOpen(false)
        setFooterInsertOpen(false)
        setPaletteOpen((open) => !open)
        return
      }
      if (key === '\\' || event.code === 'Backslash') {
        if (dialog) return
        event.preventDefault()
        setTypingQuiet(false)
        setProofOpen((open) => !open)
        return
      }
      if (key === '.' || event.code === 'Period') {
        if (dialog) return
        event.preventDefault()
        setTypingQuiet(false)
        setDrawer((prev) => ({ ...prev, open: !prev.open }))
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [loading, loadError, dialog, dirty, online, saving, conflict, uploadBusy, saveEdits])

  const pickBodyImages = useCallback(() => {
    bodyFilesInputRef.current?.click()
  }, [])

  const pickNotebook = useCallback(() => {
    notebookInputRef.current?.click()
  }, [])

  const pickCoverImage = useCallback(() => {
    coverInputRef.current?.click()
  }, [])

  const runQuickAction = useCallback((actionId) => {
    if (actionId === 'image') pickBodyImages()
    else if (actionId === 'notebook') pickNotebook()
    else formatBody(actionId)
  }, [pickBodyImages, pickNotebook, formatBody])

  const continuation = post?.continuation
  const source = continuation?.source
  const laterCount = continuation?.later?.length ?? 0

  const commands = useMemo(() => {
    const items = [
      {
        id: 'insert-image',
        group: '内容与插入',
        icon: CoverImageIcon,
        label: '插入正文图片',
        keywords: 'photo upload image tupian charu',
        disabled: plain || uploadBusy,
        run: pickBodyImages,
      },
      {
        id: 'import-notebook',
        group: '内容与插入',
        icon: NotebookIcon,
        label: '导入 Jupyter Notebook (.ipynb)',
        keywords: 'jupyter notebook ipynb',
        disabled: plain || uploadBusy,
        run: pickNotebook,
      },
      {
        id: 'upload-cover',
        group: '内容与插入',
        icon: CoverImageIcon,
        label: cover ? '更换文章题图' : '添加文章题图',
        keywords: 'cover illustration fengmian titu',
        disabled: Boolean(uploader.progress),
        run: pickCoverImage,
      },
      { id: 'fmt-heading', group: '格式', icon: HeadingIcon, label: '二级标题 (##)', keywords: 'h2 heading biaoti', disabled: plain, run: () => formatBody('heading') },
      { id: 'fmt-bold', group: '格式', icon: BoldIcon, label: '加粗', keywords: 'bold jiacu', keys: ['⌘', 'B'], disabled: plain, run: () => formatBody('bold') },
      { id: 'fmt-italic', group: '格式', icon: ItalicIcon, label: '斜体', keywords: 'italic xieti', keys: ['⌘', 'I'], disabled: plain, run: () => formatBody('italic') },
      { id: 'fmt-quote', group: '格式', icon: QuoteIcon, label: '引用段落', keywords: 'quote yinyong', disabled: plain, run: () => formatBody('quote') },
      { id: 'fmt-link', group: '格式', icon: LinkIcon, label: '插入链接', keywords: 'link lianjie url', keys: ['Shift', '⌘', 'K'], disabled: plain, run: () => formatBody('link') },
      { id: 'fmt-code', group: '格式', icon: CodeIcon, label: '代码块', keywords: 'code daima', disabled: plain, run: () => formatBody('code') },
      { id: 'fmt-math', group: '格式', icon: MathIcon, label: '数学公式 ($$)', keywords: 'math latex gongshi', disabled: plain, run: () => formatBody('math') },
      { id: 'fmt-list', group: '格式', icon: BulletListIcon, label: '无序列表', keywords: 'bullet list liebiao', keys: ['Shift', '⌘', '8'], disabled: plain, run: () => formatBody('list') },
      { id: 'fmt-ordered', group: '格式', icon: OrderedListIcon, label: '有序列表', keywords: 'ordered list liebiao', keys: ['Shift', '⌘', '7'], disabled: plain, run: () => formatBody('ordered') },
      {
        id: 'toggle-proof',
        group: '视图与排版',
        icon: ProofBookIcon,
        label: proofOpen ? (isNarrow ? '回到正文写作' : '收起右侧校样') : (isNarrow ? '全屏校样预览' : '展开右侧校样'),
        keywords: 'preview split proof xiaoyang yulan',
        keys: ['⌘', '\\'],
        active: proofOpen,
        run: () => setProofOpen((open) => !open),
      },
      {
        id: 'open-settings',
        group: '视图与排版',
        icon: SlidersIcon,
        label: '文章设置与发布',
        keywords: 'publish settings slug cover drawer shezhi',
        keys: ['⌘', '.'],
        run: () => openDrawer('settings'),
      },
      {
        id: 'open-outline',
        group: '视图与排版',
        icon: OutlineIcon,
        label: '大纲目录与外观',
        keywords: 'outline toc font theme dagang mulu',
        note: outline.length > 0 ? `${outline.length} 节` : undefined,
        run: () => openDrawer('outline'),
      },
      {
        id: 'font-sans',
        group: '视图与排版',
        icon: TypeFontIcon,
        label: '正文字体：无衬线',
        keywords: 'font sans wuchenxian',
        active: writingFont === 'sans',
        run: () => changeWritingFont('sans'),
      },
      {
        id: 'font-serif',
        group: '视图与排版',
        icon: TypeFontIcon,
        label: '正文字体：宋体',
        keywords: 'font serif songti',
        active: writingFont === 'serif',
        run: () => changeWritingFont('serif'),
      },
      {
        id: 'font-mono',
        group: '视图与排版',
        icon: TypeFontIcon,
        label: '正文字体：等宽',
        keywords: 'font mono dengkuan',
        active: writingFont === 'mono',
        run: () => changeWritingFont('mono'),
      },
      {
        id: 'save-edits',
        group: '文章与发布',
        icon: SaveIcon,
        label: draft ? '保存草稿' : '保存修改',
        keywords: 'save draft baocun',
        keys: ['⌘', 'S'],
        disabled: !dirty || !online || saving || conflict || uploadBusy,
        run: () => void saveEdits(),
      },
    ]

    if (post?.id) {
      items.push({
        id: 'continuation',
        group: '文章与发布',
        icon: ChainSeriesIcon,
        label: '管理系列接续',
        keywords: 'continuation series jixu',
        disabled: uploadBusy || !online,
        run: openContinuation,
      })
    }
    if (continuation?.can_continue) {
      items.push({
        id: 'start-continuation',
        group: '文章与发布',
        icon: ChainSeriesIcon,
        label: '接着这篇写下一篇',
        keywords: 'next continuation jiezhexie',
        disabled: uploadBusy || starter.startingId === post?.id || !online,
        run: () => void startContinuation(),
      })
    }
    if (post?.status === 'published' && post.visibility === 'public') {
      items.push({
        id: 'view-post',
        group: '文章与发布',
        icon: ExternalLinkIcon,
        label: '在新窗口查看公开文章',
        keywords: 'open view post',
        run: () => {
          window.open(`/posts/${post.slug}`, '_blank', 'noopener,noreferrer')
        },
      })
    }
    items.push({
      id: 'back-articles',
      group: '文章与发布',
      icon: ArrowLeftIcon,
      label: '回到文章列表',
      keywords: 'back studio articles',
      run: () => { void navigate('/studio') },
    })
    return items
  }, [
    plain,
    uploadBusy,
    pickBodyImages,
    pickNotebook,
    cover,
    uploader.progress,
    pickCoverImage,
    formatBody,
    proofOpen,
    isNarrow,
    openDrawer,
    outline.length,
    writingFont,
    changeWritingFont,
    draft,
    dirty,
    online,
    saving,
    conflict,
    saveEdits,
    post,
    openContinuation,
    continuation?.can_continue,
    starter.startingId,
    startContinuation,
    navigate,
  ])

  if (loading || loadError) return <EditorStatus message={loadError} retry={loadError && retryLoad} />

  const mobilePreviewOnly = isNarrow && proofOpen
  const footerHasInsert = !plain && (proofOpen || isNarrow)

  return (
    <main
      className="canvas-editor"
      id="main"
      tabIndex={-1}
      data-proof={proofOpen ? 'open' : 'closed'}
      data-typing={isTypingFaded || undefined}
      data-narrow-preview={mobilePreviewOnly || undefined}
    >
      <input ref={coverInputRef} type="file" hidden accept={IMAGE_ACCEPT} onChange={uploadCoverFile} />
      <input
        ref={bodyFilesInputRef}
        type="file"
        hidden
        accept={IMAGE_ACCEPT}
        multiple
        onChange={(event) => {
          const chosen = Array.from(event.currentTarget.files || [])
          event.currentTarget.value = ''
          void insertBodyFiles(chosen)
        }}
      />
      <input
        ref={notebookInputRef}
        type="file"
        hidden
        accept={NOTEBOOK_ACCEPT}
        onChange={(event) => {
          const chosen = event.currentTarget.files?.[0]
          event.currentTarget.value = ''
          if (chosen) void notebook.importFile(chosen)
        }}
      />

      <header
        className="canvas-bar settle"
        data-scrolled={scrolled || undefined}
        onMouseEnter={wakeChrome}
        onFocusCapture={wakeChrome}
      >
        <div className="canvas-bar-left">
          <Link className="studio-back" to="/studio">
            <ArrowLeftIcon size={14} className="studio-back-arrow" />
            <span>文章</span>
          </Link>
          <span className="canvas-bar-divider" aria-hidden="true" />
          <p className="studio-save-status" data-tone={saveTone} role="status">
            <StudioInkstone tone={saveTone} activity={form.body} />
            <span>{saveStatusText}</span>
          </p>
        </div>

        <div className="canvas-bar-right">
          <button
            type="button"
            className="canvas-ghost-btn"
            data-qa="toggle-proof"
            aria-pressed={proofOpen}
            title={isNarrow ? '切换校样预览' : '切换右侧校样 (⌘\\)'}
            onClick={() => {
              wakeChrome()
              setProofOpen((open) => !open)
            }}
          >
            <ProofBookIcon size={15} active={proofOpen} />
            <span>{isNarrow ? (proofOpen ? '正文' : '预览') : '校样'}</span>
          </button>

          <button
            type="button"
            className="canvas-ghost-btn canvas-palette-trigger"
            data-qa="open-palette"
            title="打开指令面板 (⌘K)"
            aria-label="打开指令面板 (⌘K)"
            onClick={() => {
              wakeChrome()
              setPaletteOpen(true)
            }}
          >
            <CommandIcon size={12} />
            <span>K</span>
          </button>

          <button
            type="button"
            className="canvas-ghost-btn"
            data-qa="toggle-drawer"
            aria-expanded={drawer.open}
            title="设置与大纲 (⌘.)"
            onClick={() => openDrawer(drawer.open && drawer.tab === 'outline' ? 'outline' : 'settings')}
          >
            <SlidersIcon size={15} active={drawer.open} />
            <span>设置</span>
          </button>

          {draft && dirty && (
            <button
              type="button"
              className="canvas-ghost-btn canvas-save-btn"
              onClick={() => void saveEdits()}
              disabled={!online || saving || conflict || uploadBusy}
            >
              <SaveIcon size={14} />
              <span>保存草稿</span>
            </button>
          )}

          {draft ? (
            <button
              type="button"
              className="ps-pill canvas-primary-pill"
              data-qa="open-publish"
              onClick={() => openDrawer('settings')}
              disabled={uploadBusy}
            >
              <span>发布</span>
              <span className="ps-arrow" aria-hidden="true">
                <ArrowRightIcon size={12} />
              </span>
            </button>
          ) : dirty ? (
            <button
              type="button"
              className="ps-pill canvas-primary-pill"
              onClick={() => void saveEdits()}
              disabled={!online || saving || conflict || uploadBusy}
            >
              <span>保存修改</span>
              <span className="ps-arrow" aria-hidden="true">
                <ArrowRightIcon size={12} />
              </span>
            </button>
          ) : (
            post?.status === 'published' && post.visibility === 'public' && (
              <Link to={`/posts/${post.slug}`} className="canvas-ghost-btn" target="_blank" rel="noopener">
                <span>查看</span>
                <ExternalLinkIcon size={13} />
              </Link>
            )
          )}
        </div>
      </header>

      <div className="canvas-stage" data-proof={proofOpen ? 'open' : 'closed'}>
        <div className="canvas-writing-col" hidden={mobilePreviewOnly}>
          <div className="canvas-alerts">
            {(continuation?.is_continuation || laterCount > 0) && (
              <div className="studio-notebook-bar studio-continuation-banner">
                <p>
                  {continuation.is_continuation ? (
                    source?.state === 'available'
                      ? <>↳ 接着《{continuationLabel(source)}》写{post.published_at ? (() => {
                          const gap = continuationGapLabel(source.published_at, post.published_at)
                          return gap ? ` · ${gap}` : ''
                        })() : ''}</>
                      : '接着写的文章已不在'
                  ) : (
                    `已作为起点，后续接着写了 ${laterCount} 篇`
                  )}
                </p>
                <button type="button" className="ps-chip" disabled={!online || uploadBusy} onClick={openContinuation}>管理接续</button>
              </div>
            )}
            {conflict && (
              <div className="studio-conflict-bar">
                <p role="status">文章已在另一处修改，本机内容仍在。</p>
                <button type="button" className="ps-chip" onClick={() => setDialog('conflict')}>处理冲突</button>
              </div>
            )}
            {(!studio.localAvailable && dirty) && (
              <State kind="error">本机存储暂不可用。离开前请先保存或复制正文。</State>
            )}
            {!drawer.open && (validation || starter.error || studio.saveError) && (
              <State kind="error">{validation || starter.error || studio.saveError.message}</State>
            )}
            {uploader.progress?.target === 'body' && (
              <p className="studio-upload-progress ps-muted" role="status">
                正在上传图片 {uploader.progress.current} / {uploader.progress.total}
              </p>
            )}
            {uploader.progress?.target === 'cover' && (
              <p className="studio-upload-progress ps-muted" role="status">
                正在上传题图…
              </p>
            )}
            {notebook.progress && (
              <div className="studio-notebook-bar">
                <p role="status">
                  {notebook.progress.total
                    ? `${notebook.progress.stage} ${notebook.progress.current} / ${notebook.progress.total}（${notebook.progress.fileName}）`
                    : `${notebook.progress.stage}（${notebook.progress.fileName}）`}
                </p>
                <button type="button" className="ps-chip" onClick={notebook.cancel}>取消</button>
              </div>
            )}
            {!drawer.open && notebook.notice && (
              <div className="studio-notebook-bar">
                <p role="status">{notebook.notice}</p>
                <button type="button" className="ps-chip" onClick={notebook.clearMessages}>知道了</button>
              </div>
            )}
            {!drawer.open && (uploader.error || notebook.error) && (
              <State kind="error">{uploader.error || notebook.error}</State>
            )}
          </div>

          <div className="canvas-sheet">
            <div className="canvas-masthead" data-sealed={published || undefined} aria-label="稿件读数">
              <p className="canvas-masthead-row">
                <span>
                  <b>{post?.id ? `稿号 YM-${String(post.id).padStart(4, '0')}` : '新稿 · 稿号待定'}</b>
                  {post && <> · <span>存稿 {post.edit_version} 次</span></>}
                  {' · '}
                  <span>
                    {published
                      ? `${post.visibility === 'private' ? '仅自己 · ' : ''}已发表 ${ledgerDate(post.published_at)}`
                      : '草稿'}
                  </span>
                </span>
                <span>{stats.count.toLocaleString('zh-CN')} 字{stats.readingMinutes > 0 ? ` · 约 ${stats.readingMinutes} 分钟` : ''}</span>
              </p>
              <p className="canvas-masthead-row">
                <span>
                  <span className="canvas-masthead-tick" data-on={dirty || undefined} aria-hidden="true" />
                  这次改了 <b>{changedChars.toLocaleString('zh-CN')}</b> 字 · {savedAt ? `${savedAt} 落墨` : '尚未落墨'}
                </span>
                <span>起笔 {ledgerDate(post?.created_at)} · {WRITING_FONT_LABEL[writingFont] ?? '无衬线'}书写</span>
              </p>
              {published && <StudioSeal stamping={justPublished} />}
            </div>
            <div className="canvas-cover-zone">
              {cover ? (
                <figure
                  className="canvas-cover-figure"
                  data-illustration={cover.is_illustration || undefined}
                  data-portrait={(!cover.is_illustration && cover.height > cover.width) || undefined}
                >
                  <div className="canvas-cover-frame">
                    <StudioImage media={cover} />
                  </div>
                  <div className="canvas-cover-controls">
                    <button type="button" className="canvas-cover-ctrl" disabled={uploadBusy} onClick={pickCoverImage}>
                      <CoverImageIcon size={13} />
                      <span>更换</span>
                    </button>
                    <button type="button" className="canvas-cover-ctrl is-danger" onClick={() => edit({ cover_media_id: null })}>
                      <TrashIcon size={13} />
                      <span>移除</span>
                    </button>
                  </div>
                </figure>
              ) : (
                <div className="canvas-cover-actions">
                  <button
                    type="button"
                    className="canvas-cover-chip"
                    disabled={uploadBusy}
                    onClick={pickCoverImage}
                  >
                    <CoverImageIcon size={14} />
                    <span>添加题图</span>
                  </button>
                  {!plain && (
                    <button
                      type="button"
                      className="canvas-cover-chip"
                      disabled={uploadBusy}
                      onClick={pickNotebook}
                    >
                      <NotebookIcon size={14} />
                      <span>导入 .ipynb</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            <label className="canvas-title-field">
              <span className="ps-sr-only">文章标题</span>
              <textarea
                ref={titleRef}
                rows={1}
                maxLength={240}
                value={form.title}
                placeholder="无题"
                data-long={form.title.length > 48 || undefined}
                onFocus={() => setTitleFocused(true)}
                onBlur={() => setTitleFocused(false)}
                onChange={(event) => {
                  setValidation('')
                  markTyping()
                  edit({ title: event.target.value.replace(/[\r\n]+/g, ' ') })
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                    event.preventDefault()
                    bodyRef.current?.focus()
                  }
                }}
              />
            </label>

            <div className="canvas-ink-rule-wrap" aria-hidden="true">
              <InkRuleStroke drawn={inkRuleDrawn} active={inkRuleActive} />
            </div>

            <StudioSource
              form={form}
              edit={edit}
              inputRef={bodyRef}
              writingFont={writingFont}
              busy={uploadBusy}
              onFormat={formatBody}
              onInsertFiles={insertBodyFiles}
              onImportNotebook={notebook.importFile}
              onPickImages={pickBodyImages}
              onPickNotebook={pickNotebook}
              onTypingActivity={markTyping}
              onFocusChange={setBodyFocused}
              insertOpen={gutterInsertOpen}
              onInsertOpenChange={setGutterInsertOpen}
            />
          </div>
        </div>

        {proofOpen && (
          <div className="canvas-proof-col">
            <StudioPreview
              form={form}
              post={post}
              media={media}
              cover={cover}
              online={online}
              stats={stats}
            />
          </div>
        )}
      </div>

      <footer
        className="canvas-foot"
        onMouseEnter={wakeChrome}
        onFocusCapture={wakeChrome}
      >
        <div className="canvas-foot-left">
          {footerHasInsert && (
            <div className="canvas-foot-insert">
              <button
                type="button"
                className="canvas-insert-trigger canvas-insert-trigger--foot"
                data-qa="footer-quick-insert"
                aria-label="插入内容或格式"
                aria-expanded={footerInsertOpen}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => setFooterInsertOpen((open) => !open)}
              >
                <PlusIcon size={14} />
              </button>
              <QuickInsertPopover
                open={footerInsertOpen}
                onClose={() => setFooterInsertOpen(false)}
                placement="colophon"
                busy={uploadBusy}
                onAction={runQuickAction}
              />
            </div>
          )}
        </div>
      </footer>

      <StudioPublishSettings
        open={drawer.open}
        tab={drawer.tab}
        onTabChange={(nextTab) => setDrawer((prev) => ({ ...prev, tab: nextTab }))}
        onClose={closeDrawer}
        studio={studio}
        media={media}
        cover={cover}
        uploader={uploader}
        outline={outline}
        onJumpHeading={jumpToHeading}
        writingFont={writingFont}
        onWritingFontChange={changeWritingFont}
        onOpenContinuation={openContinuation}
        onStartContinuation={() => void startContinuation()}
        startingContinuation={starter.startingId === post?.id}
      />

      <StudioCommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        commands={commands}
      />

      {dialog === 'conflict' && <StudioConflict onClose={() => setDialog(null)} studio={studio} />}
      <ContinuationLinkDialog
        open={dialog === 'continuation'}
        post={post}
        onUpdated={(serverPost) => studio.applyContinuation(serverPost)}
        onClose={() => setDialog(null)}
      />
    </main>
  )
}

export default function StudioEditorPage() {
  const { entry } = useParams()
  const { key, state } = useLocation()
  const postId = Number(entry)
  const editorKey = state?.studioEditorKey || key
  if (entry !== 'new' && (!/^\d+$/.test(entry) || !Number.isSafeInteger(postId) || postId < 1)) {
    return <EditorStatus message="找不到这篇文章。" />
  }
  return (
    <StudioEditorSession
      key={editorKey}
      editorKey={editorKey}
      postId={entry === 'new' ? null : postId}
      pendingNotebook={entry === 'new' ? state?.pendingNotebook ?? null : null}
    />
  )
}
