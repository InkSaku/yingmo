import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../../app/auth/use-auth.js'
import { applyMarkdownFormat, extractMarkdownOutline, insertImagePlaceholders, measureTextareaRange } from '../../content/markdownEditing.js'
import { continuationGapLabel, continuationLabel } from '../../data/continuations.js'
import { clockTime } from '../../data/feedFormat.js'
import { NOTEBOOK_ACCEPT } from '../../data/notebookFile.js'
import { hasInvalidDraftSlug, studioDraftStats, studioSaveLabel, studioSaveTone } from '../../data/studioDraft.js'
import { useContinuationDraftStarter } from '../../data/useContinuations.js'
import { useNotebookImport } from '../../data/useNotebookImport.js'
import { useStudioPost } from '../../data/useStudioPost.js'
import { IMAGE_ACCEPT, useStudioUpload } from '../../data/useStudioUpload.js'
import { StudioImage } from '../../media/StudioImage.jsx'
import { ContinuationLinkDialog } from '../../ui/ContinuationLinkDialog.jsx'
import { InkArrow } from '../../ui/InkArrow.jsx'
import { InkDropSticker, NibSticker, State } from '../../ui/Primitives.jsx'
import { StudioCommandPalette } from '../../ui/StudioCommandPalette.jsx'
import { StudioConflict } from '../../ui/StudioConflict.jsx'
import { StudioInkMark } from '../../ui/StudioInkMarks.jsx'
import { StudioPreview } from '../../ui/StudioPreview.jsx'
import { StudioPublishSettings, validateArticle } from '../../ui/StudioPublishSettings.jsx'
import { StudioRevisionsDialog } from '../../ui/StudioRevisionsDialog.jsx'
import { QuickInsertPopover, StudioSource } from '../../ui/StudioSource.jsx'

const NARROW_QUERY = '(max-width: 960px)'
const WRITING_FONT_KEY = 'yingmo-studio-font'

const DOCK_FONTS = [
  { value: 'serif', glyph: '宋', title: '宋体书写' },
  { value: 'sans', glyph: '黑', title: '无衬线书写' },
  { value: 'mono', glyph: '码', title: '等宽书写' },
]

const DOCK_TOOLS = [
  { id: 'image', label: '插入图片', tip: '插入图片', media: true },
  { id: 'heading', label: '二级标题', tip: '二级标题 ##' },
  { id: 'bold', label: '加粗', tip: '加粗 ⌘B' },
  { id: 'italic', label: '斜体', tip: '斜体 ⌘I' },
  { id: 'quote', label: '引用段落', tip: '引用段落' },
  { id: 'code', label: '代码块', tip: '代码块' },
  { id: 'math', label: '数学公式', tip: '数学公式 $$' },
  { id: 'notebook', label: '导入 .ipynb', tip: '导入 .ipynb', media: true },
]

function readWritingFont() {
  try {
    const saved = localStorage.getItem(WRITING_FONT_KEY)
    // 默认用宋体书写，和文章阅读页一致（D-021、D-046）
    return saved === 'sans' || saved === 'mono' ? saved : 'serif'
  } catch {
    return 'serif'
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
      {retry && <button type="button" className="wood-tool-btn wood-save-btn" onClick={retry}>重试</button>}
      <Link className="studio-home-return" to="/studio" aria-label="返回文章列表">
        <span className="studio-return-stamp" aria-hidden="true">
          <StudioInkMark name="back" size={22} />
        </span>
        <span className="ps-logo">
          <span>映墨</span>
          <span lang="en">yingmo</span>
          <span>返回文章</span>
        </span>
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

  // 顶栏中央去壳墨滴状态款识：只报诚实的保存状态 + 字数（D-046）
  const isErrorTone = saveTone === 'error' || (saveTone === 'dirty' && !online)
  const statusTone = isErrorTone ? 'error' : saveTone
  const statusDotColor = isErrorTone
    ? '#DF3E2D'
    : saveTone === 'ok'
      ? '#23884C'
      : '#EAB916'

  let statusMain
  if (conflict) statusMain = '版本冲突待处理'
  else if (saveTone === 'saving') statusMain = '正在保存…'
  else if (saveTone === 'dirty') {
    if (!studio.localAvailable) statusMain = '尚未保存'
    else if (!online) statusMain = '离线 · 已存本机'
    else if (studio.saveError) statusMain = '已存本机'
    else if (studio.recovered) statusMain = '已恢复本机草稿'
    else statusMain = draft ? '草稿有改动' : '有待保存的修改'
  } else if (!post) {
    statusMain = '新草稿'
  } else if (savedAt) {
    statusMain = `已保存 ${savedAt}`
  } else {
    statusMain = studioSaveLabel(studio)
  }

  const statusSub = stats.count > 0
    ? `${stats.count.toLocaleString('zh-CN')} 字`
    : (!post ? '停笔自动存稿' : '')

  const postStatusTag = draft
    ? '草稿'
    : post?.status === 'archived'
      ? '已归档'
      : post?.visibility === 'private'
        ? '仅自己'
        : '已发布'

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
        mark: 'image',
        label: '插入正文图片',
        keywords: 'photo upload image tupian charu',
        disabled: plain || uploadBusy,
        run: pickBodyImages,
      },
      {
        id: 'import-notebook',
        group: '内容与插入',
        mark: 'notebook',
        label: '导入 Jupyter Notebook (.ipynb)',
        keywords: 'jupyter notebook ipynb',
        disabled: plain || uploadBusy,
        run: pickNotebook,
      },
      {
        id: 'upload-cover',
        group: '内容与插入',
        mark: 'image',
        label: cover ? '更换文章题图' : '添加文章题图',
        keywords: 'cover illustration fengmian titu',
        disabled: Boolean(uploader.progress),
        run: pickCoverImage,
      },
      { id: 'fmt-heading', group: '格式', mark: 'heading', label: '二级标题 (##)', keywords: 'h2 heading biaoti', disabled: plain, run: () => formatBody('heading') },
      { id: 'fmt-bold', group: '格式', mark: 'bold', label: '加粗', keywords: 'bold jiacu', keys: ['⌘', 'B'], disabled: plain, run: () => formatBody('bold') },
      { id: 'fmt-italic', group: '格式', mark: 'italic', label: '斜体', keywords: 'italic xieti', keys: ['⌘', 'I'], disabled: plain, run: () => formatBody('italic') },
      { id: 'fmt-quote', group: '格式', mark: 'quote', label: '引用段落', keywords: 'quote yinyong', disabled: plain, run: () => formatBody('quote') },
      { id: 'fmt-link', group: '格式', mark: 'link', label: '插入链接', keywords: 'link lianjie url', keys: ['Shift', '⌘', 'K'], disabled: plain, run: () => formatBody('link') },
      { id: 'fmt-code', group: '格式', mark: 'code', label: '代码块', keywords: 'code daima', disabled: plain, run: () => formatBody('code') },
      { id: 'fmt-math', group: '格式', mark: 'math', label: '数学公式 ($$)', keywords: 'math latex gongshi', disabled: plain, run: () => formatBody('math') },
      { id: 'fmt-list', group: '格式', mark: 'list', label: '无序列表', keywords: 'bullet list liebiao', keys: ['Shift', '⌘', '8'], disabled: plain, run: () => formatBody('list') },
      { id: 'fmt-ordered', group: '格式', mark: 'ordered', label: '有序列表', keywords: 'ordered list liebiao', keys: ['Shift', '⌘', '7'], disabled: plain, run: () => formatBody('ordered') },
      {
        id: 'toggle-proof',
        group: '视图与排版',
        glyph: '校',
        glyphVariant: 'serif',
        label: proofOpen ? (isNarrow ? '回到正文写作' : '收起右侧校样') : (isNarrow ? '全屏校样预览' : '展开右侧校样'),
        keywords: 'preview split proof xiaoyang yulan',
        keys: ['⌘', '\\'],
        active: proofOpen,
        run: () => setProofOpen((open) => !open),
      },
      {
        id: 'open-settings',
        group: '视图与排版',
        glyph: '设',
        label: '文章设置与发布',
        keywords: 'publish settings slug cover drawer shezhi',
        keys: ['⌘', '.'],
        run: () => openDrawer('settings'),
      },
      {
        id: 'open-outline',
        group: '视图与排版',
        glyph: '纲',
        label: '大纲目录与外观',
        keywords: 'outline toc font theme dagang mulu',
        note: outline.length > 0 ? `${outline.length} 节` : undefined,
        run: () => openDrawer('outline'),
      },
      {
        id: 'font-serif',
        group: '视图与排版',
        glyph: '宋',
        glyphVariant: 'serif',
        label: '正文字体：宋体',
        keywords: 'font serif songti',
        active: writingFont === 'serif',
        run: () => changeWritingFont('serif'),
      },
      {
        id: 'font-sans',
        group: '视图与排版',
        glyph: '黑',
        label: '正文字体：无衬线',
        keywords: 'font sans wuchenxian',
        active: writingFont === 'sans',
        run: () => changeWritingFont('sans'),
      },
      {
        id: 'font-mono',
        group: '视图与排版',
        glyph: '码',
        glyphVariant: 'mono',
        label: '正文字体：等宽',
        keywords: 'font mono dengkuan',
        active: writingFont === 'mono',
        run: () => changeWritingFont('mono'),
      },
      {
        id: 'save-edits',
        group: '文章与发布',
        glyph: '存',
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
        glyph: '续',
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
        glyph: '↳',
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
        glyph: '↗',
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
      glyph: '←',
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
  const footerHasInsert = !plain && proofOpen && !isNarrow
  const hasContinuationInfo = Boolean(continuation?.is_continuation || laterCount > 0)
  const hasSpecialStatus = !draft && (post?.visibility === 'private' || post?.status === 'archived')
  const showKicker = !cover || hasContinuationInfo || hasSpecialStatus
  const continuationText = hasContinuationInfo
    ? (continuation.is_continuation
      ? (source?.state === 'available'
        ? `↳ 接着《${continuationLabel(source)}》写${post.published_at ? (() => {
            const gap = continuationGapLabel(source.published_at, post.published_at)
            return gap ? ` · ${gap}` : ''
          })() : ''}`
        : '接着写的文章已不在')
      : `↳ 后续接着写了 ${laterCount} 篇`)
    : ''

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
        <div className="canvas-bar-inner">
          <div className="canvas-bar-left">
            <Link className="studio-home-return" to="/studio" aria-label="返回文章列表">
              <span className="studio-return-stamp" aria-hidden="true">
                <StudioInkMark name="back" size={22} />
              </span>
              <span className="ps-logo">
                <span>映墨</span>
                <span lang="en">yingmo</span>
                <span>返回文章</span>
              </span>
            </Link>
          </div>

          <p className="studio-status-colophon canvas-bar-center" data-tone={statusTone} role="status">
            <InkDropSticker
              className="studio-status-drop"
              tilt="7deg"
              dotColor={statusDotColor}
              dotRadius={7}
            />
            <span className="studio-status-main">{statusMain}</span>
            {statusSub && (
              <>
                <span className="studio-status-sep" aria-hidden="true">·</span>
                <span className="studio-status-sub">{statusSub}</span>
              </>
            )}
          </p>

          <div className="canvas-bar-right">
            <div className="wood-seg" role="group" aria-label="写作与校样">
              <button
                type="button"
                className="wood-seg-btn"
                aria-pressed={!proofOpen}
                onClick={() => {
                  wakeChrome()
                  setProofOpen(false)
                }}
              >
                写作
              </button>
              <button
                type="button"
                className="wood-seg-btn"
                data-qa="toggle-proof"
                aria-pressed={proofOpen}
                title={isNarrow ? '切换校样预览' : '切换右侧校样 (⌘\\)'}
                onClick={() => {
                  wakeChrome()
                  setProofOpen((open) => !open)
                }}
              >
                校样
              </button>
            </div>

            <div className="canvas-bar-actions">
              <button
                type="button"
                className="wood-tool-btn"
                data-qa="toggle-drawer"
                aria-expanded={drawer.open}
                title="设置与大纲 (⌘.)"
                onClick={() => openDrawer(drawer.open && drawer.tab === 'outline' ? 'outline' : 'settings')}
              >
                <StudioInkMark name="settings" size={21} />
                <span>设置</span>
              </button>

              <button
                type="button"
                className="wood-keycap canvas-palette-trigger"
                data-qa="open-palette"
                title="打开指令面板 (⌘K)"
                aria-label="打开指令面板 (⌘K)"
                onClick={() => {
                  wakeChrome()
                  setPaletteOpen(true)
                }}
              >
                ⌘K
              </button>

              {draft && dirty && (
                <button
                  type="button"
                  className="wood-tool-btn wood-save-btn"
                  onClick={() => void saveEdits()}
                  disabled={!online || saving || conflict || uploadBusy}
                >
                  保存草稿
                </button>
              )}

              {draft ? (
                <button
                  type="button"
                  className="wood-cta"
                  data-qa="open-publish"
                  onClick={() => openDrawer('settings')}
                  disabled={uploadBusy}
                >
                  <span>发布</span>
                  <span className="wood-cta-arrow" aria-hidden="true"><InkArrow size={16} /></span>
                </button>
              ) : dirty ? (
                <button
                  type="button"
                  className="wood-cta"
                  onClick={() => void saveEdits()}
                  disabled={!online || saving || conflict || uploadBusy}
                >
                  <span>保存修改</span>
                  <span className="wood-cta-arrow" aria-hidden="true"><InkArrow size={16} /></span>
                </button>
              ) : (
                post?.status === 'published' && post.visibility === 'public' && (
                  <Link
                    to={`/posts/${post.slug}`}
                    className="wood-cta"
                    target="_blank"
                    rel="noopener"
                  >
                    <span>查看</span>
                    <span className="wood-cta-arrow" aria-hidden="true"><InkArrow direction="up-right" size={15} /></span>
                  </Link>
                )
              )}
            </div>
          </div>
        </div>
      </header>

      <div className="canvas-stage" data-proof={proofOpen ? 'open' : 'closed'}>
        <div className="canvas-writing-col" hidden={mobilePreviewOnly}>
          <div className="canvas-alerts">
            {conflict && (
              <div className="studio-conflict-bar">
                <p role="status">文章已在另一处修改，本机内容仍在。</p>
                <button type="button" className="wood-mini-btn" onClick={() => setDialog('conflict')}>处理冲突</button>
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
                <button type="button" className="wood-mini-btn" onClick={notebook.cancel}>取消</button>
              </div>
            )}
            {!drawer.open && notebook.notice && (
              <div className="studio-notebook-bar">
                <p role="status">{notebook.notice}</p>
                <button type="button" className="wood-mini-btn" onClick={notebook.clearMessages}>知道了</button>
              </div>
            )}
            {!drawer.open && (uploader.error || notebook.error) && (
              <State kind="error">{uploader.error || notebook.error}</State>
            )}
          </div>

          <div className="canvas-editorial">
            {showKicker && (
              <div className="canvas-kicker-row">
                {!cover ? (
                  <>
                    <div className="canvas-cover-actions">
                      <button
                        type="button"
                        className="wood-bookmark-link"
                        disabled={uploadBusy}
                        onClick={pickCoverImage}
                      >
                        <span className="wood-bookmark-plate" aria-hidden="true">
                          <StudioInkMark name="image" size={20} />
                        </span>
                        <span>添加题图</span>
                      </button>
                      {!plain && (
                        <button
                          type="button"
                          className="wood-bookmark-link"
                          disabled={uploadBusy}
                          onClick={pickNotebook}
                        >
                          <span className="wood-bookmark-plate" aria-hidden="true">
                            <StudioInkMark name="notebook" size={20} />
                          </span>
                          <span>导入 .ipynb</span>
                        </button>
                      )}
                    </div>
                    {(hasContinuationInfo || hasSpecialStatus) && (
                      <div className="canvas-kicker-right">
                        <span className="canvas-kicker-meta">
                          {hasSpecialStatus && hasContinuationInfo
                            ? `${postStatusTag} · ${continuationText}`
                            : (hasContinuationInfo ? continuationText : postStatusTag)}
                        </span>
                        {hasContinuationInfo && (
                          <button
                            type="button"
                            className="canvas-kicker-link"
                            disabled={!online || uploadBusy}
                            onClick={openContinuation}
                          >
                            管理接续
                          </button>
                        )}
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    <span className="canvas-kicker-meta">
                      {hasContinuationInfo ? `${postStatusTag} · ${continuationText}` : postStatusTag}
                    </span>
                    {hasContinuationInfo && (
                      <button
                        type="button"
                        className="canvas-kicker-link"
                        disabled={!online || uploadBusy}
                        onClick={openContinuation}
                      >
                        管理接续
                      </button>
                    )}
                  </>
                )}
              </div>
            )}

            <label className="canvas-title-field">
              <span className="ps-sr-only">文章标题</span>
              <textarea
                ref={titleRef}
                rows={1}
                maxLength={240}
                value={form.title}
                placeholder="写下标题"
                data-long={form.title.length > 48 || undefined}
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

            {cover && (
              <div className="canvas-cover-zone">
                <figure
                  className="canvas-cover-figure"
                  data-illustration={cover.is_illustration || undefined}
                  data-portrait={(!cover.is_illustration && cover.height > cover.width) || undefined}
                >
                  <div className="canvas-cover-frame">
                    <StudioImage media={cover} />
                  </div>
                  <div className="canvas-cover-controls">
                    <button
                      type="button"
                      className="canvas-cover-tag"
                      disabled={uploadBusy}
                      onClick={pickCoverImage}
                    >
                      更换题图
                    </button>
                    <button
                      type="button"
                      className="canvas-cover-tag is-danger"
                      onClick={() => edit({ cover_media_id: null })}
                    >
                      移除
                    </button>
                  </div>
                </figure>
              </div>
            )}

            <StudioSource
              form={form}
              edit={edit}
              inputRef={bodyRef}
              writingFont={writingFont}
              busy={uploadBusy}
              placeholderHint={isNarrow ? 'mobile' : (proofOpen ? 'split' : 'gutter')}
              onFormat={formatBody}
              onInsertFiles={insertBodyFiles}
              onImportNotebook={notebook.importFile}
              onPickImages={pickBodyImages}
              onPickNotebook={pickNotebook}
              onTypingActivity={markTyping}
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

      {!plain && !mobilePreviewOnly && (
        <nav
          className="studio-dock"
          aria-label="快捷写作工具坞"
          onMouseEnter={wakeChrome}
          onFocusCapture={wakeChrome}
        >
          {footerHasInsert && (
            <div className="studio-dock-insert">
              <button
                type="button"
                className="studio-dock-nib-btn"
                data-qa="footer-quick-insert"
                aria-label="插入内容或区块"
                aria-expanded={footerInsertOpen}
                title="插入区块"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => setFooterInsertOpen((open) => !open)}
              >
                <NibSticker className="studio-dock-nib" tilt="-7deg" dotRadius={4.2} />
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
          {DOCK_TOOLS.map((tool) => (
            <button
              key={tool.id}
              type="button"
              className="studio-dock-btn"
              aria-label={tool.label}
              data-tip={tool.tip}
              disabled={tool.media && uploadBusy}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => runQuickAction(tool.id)}
            >
              <StudioInkMark name={tool.id} size={30} />
            </button>
          ))}
          <span className="studio-dock-sep" aria-hidden="true" />
          <div className="studio-dock-fonts" role="group" aria-label="正文字体">
            {DOCK_FONTS.map((item) => (
              <button
                key={item.value}
                type="button"
                className="studio-dock-font"
                data-font={item.value}
                aria-pressed={writingFont === item.value}
                aria-label={item.title}
                data-tip={item.title}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => changeWritingFont(item.value)}
              >
                {item.glyph}
              </button>
            ))}
          </div>
        </nav>
      )}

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
        onOpenRevisions={() => {
          closeDrawer()
          setDialog('revisions')
        }}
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
      <StudioRevisionsDialog
        open={dialog === 'revisions'}
        post={post}
        dirty={dirty}
        online={online}
        onRestored={(restoredPost) => studio.replacePostFromServer(restoredPost)}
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
