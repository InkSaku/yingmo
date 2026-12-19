import { startTransition, useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { useDraftInput } from '../../ui/useDraftInput.js'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { useReadingListReturn } from '../../app/readingPosition.js'
import { ThemeToggle } from '../../app/Shell.jsx'
import { useAuth } from '../../app/auth/use-auth.js'
import { applyMarkdownFormat, extractMarkdownOutline, insertImagePlaceholders, measureTextareaRange } from '../../content/markdownEditing.js'
import { typingElsewhere, writeTextareaUndoable } from '../../content/textareaUndo.js'
import { continuationGapLabel, continuationLabel } from '../../data/continuations.js'
import { dotDateLabel } from '../../data/feedFormat.js'
import { NOTEBOOK_ACCEPT } from '../../data/notebookFile.js'
import {
  coverWithPendingMark, hasInvalidDraftSlug, studioDraftStats,
} from '../../data/studioDraft.js'
import { studioListPath } from '../../data/studioListReturn.js'
import { articleSaveFeedback, seriesCount } from '../../data/studioPublished.js'
import { useContinuationDraftStarter } from '../../data/useContinuations.js'
import { useNotebookImport } from '../../data/useNotebookImport.js'
import { useStudioPreview } from '../../data/useStudioPreview.js'
import { useStudioLinkPreviews } from '../../data/useStudioLinkPreviews.js'
import { useStudioPost } from '../../data/useStudioPost.js'
import { IMAGE_ACCEPT, isUploadableImage, useStudioUpload } from '../../data/useStudioUpload.js'
import { useStudioFiles } from '../../data/useStudioFiles.js'
import { StudioImage } from '../../media/StudioImage.jsx'
import { ContinuationLinkDialog } from '../../ui/ContinuationLinkDialog.jsx'
import { StudioCommandPalette } from '../../ui/StudioCommandPalette.jsx'
import { StudioConflict } from '../../ui/StudioConflict.jsx'
import { StudioCoverInput, StudioCoverTarget } from '../../ui/StudioCoverTarget.jsx'
import { StudioOutlineRail } from '../../ui/StudioOutline.jsx'
import { useOutlineLocation } from '../../ui/useOutlineLocation.js'
import { useWritingPosition } from '../../ui/useWritingPosition.js'
import { followWritingCaret, isUnzoomed, keyboardInsets, revealWritingCaret } from '../../ui/writingCaret.js'
import { StudioEditorMark } from '../../ui/StudioEditorMark.jsx'
import { StudioEmptyState } from '../../ui/StudioEmptyState.jsx'
import { CanvasWaiting } from '../../ui/StudioWaiting.jsx'
import { StudioNotice } from '../../ui/StudioNotice.jsx'
import { StudioPreview } from '../../ui/StudioPreview.jsx'
import { StudioPublished } from '../../ui/StudioPublished.jsx'
import { StudioPublishSettings, validateArticle } from '../../ui/StudioPublishSettings.jsx'
import { StudioRevisionsDialog } from '../../ui/StudioRevisionsDialog.jsx'
import { StudioLeaveDialog, useEditorLeave } from '../../ui/StudioLeaveDialog.jsx'
import { StudioSaveStatus } from '../../ui/StudioSaveStatus.jsx'
import { QUICK_INSERT_ITEMS, QuickInsertPopover, StudioSource } from '../../ui/StudioSource.jsx'
import '../../styles/studio-article.css'

const NARROW_QUERY = '(max-width: 960px)'
const WRITING_FONT_KEY = 'yingmo-studio-font'
const RAIL_STORAGE_KEY = 'yingmo-studio-rail'

const DOCK_FONTS = [
  { value: 'serif', glyph: '宋', title: '宋体书写' },
  { value: 'sans', glyph: '黑', title: '无衬线书写' },
  { value: 'mono', glyph: '码', title: '等宽书写' },
]
const FONT_MENU_ITEMS = DOCK_FONTS.map(({ value, title, glyph }) => ({ id: value, label: title, glyph }))

const DOCK_MEDIA_TOOLS = [
  { id: 'image', label: '插入图片', tip: '插入图片', media: true },
  { id: 'notebook', label: '导入 .ipynb', tip: '导入 .ipynb', media: true, wide: true },
]

const DOCK_FORMAT_TOOLS = [
  { id: 'heading', label: '二级标题', tip: '二级标题 ##' },
  { id: 'bold', label: '加粗', tip: '加粗 ⌘B' },
  { id: 'italic', label: '斜体', tip: '斜体 ⌘I' },
  { id: 'quote', label: '引用段落', tip: '引用段落', wide: true },
  { id: 'code', label: '代码块', tip: '代码块', wide: true },
  { id: 'math', label: '独立公式', tip: '独立公式 $$', wide: true },
]

const DOCK_INSERT_ITEMS = [...QUICK_INSERT_ITEMS, { id: 'command', label: '指令面板', hint: '⌘K' }]

const isPhotoMedia = (item) => item && (item.kind === 'image' || item.kind === 'live_photo_image' || !item.kind)

function readWritingFont() {
  try {
    const saved = localStorage.getItem(WRITING_FONT_KEY)
    return saved === 'sans' || saved === 'mono' ? saved : 'serif'
  } catch {
    return 'serif'
  }
}

function readRailVisible() {
  try {
    return localStorage.getItem(RAIL_STORAGE_KEY) !== 'hidden'
  } catch {
    return true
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

function mediaDisplayName(item, fallbackIndex) {
  const raw = item?.caption || item?.alt_text || item?.original_filename || ''
  if (raw.trim()) return raw.trim()
  return `图片 ${item?.id ?? fallbackIndex + 1}`
}

const UPLOADING = { body: '正在上传图片', file: '正在上传文件', cover: '正在上传题图' }

function uploadingNotice({ target, current, total, ratio }) {
  return {
    tone: 'busy',
    message: UPLOADING[target] || '正在上传',
    current,
    total,
    ratio,
  }
}

function insertedLabel(images, attachments) {
  if (!images.length && attachments.length === 1) return `「${attachments[0].filename}」已插入正文。`
  if (images.length === 1 && !attachments.length) return '图片已插入正文。'
  const parts = []
  if (images.length) parts.push(`${images.length} 张图片`)
  if (attachments.length) parts.push(`${attachments.length} 个文件`)
  return `${parts.join('、')}已插入正文。`
}

// 点页边的图片时正文已经失焦，用离开时光标前的文字找回位置。那段文字改过就接到文末。
function caretPosition(textarea, before) {
  const body = textarea.value
  if (document.activeElement === textarea) return textarea.selectionEnd
  return before !== null && body.startsWith(before) ? before.length : body.length
}

function EditorStatus({ message, retry, copy }) {
  const [listPath] = useState(() => studioListPath('/studio'))
  const returnToList = useReadingListReturn('/studio')
  return (
    <main className="article-editor editor-loading" id="main" tabIndex={-1}>
      <StudioEmptyState
        tone={copy ? 'empty' : 'error'}
        title={copy ? copy.title || '本机文章' : '文章没加载出来'}
        description={message}
        offlineCopy={copy}
        actions={(
          <>
            <Link className="lp-btn" to={listPath} onClick={returnToList}>
              <StudioEditorMark name="back" />
              <span>返回文章列表</span>
            </Link>
            {retry && <button type="button" className="lp-cta" onClick={retry}>重试</button>}
          </>
        )}
      />
    </main>
  )
}

function StudioEditorSession({ postId, editorKey, pendingNotebook }) {
  const { user } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const [listPath] = useState(() => studioListPath('/studio'))
  const returnToList = useReadingListReturn('/studio')
  const assignPost = useCallback((id) => {
    void navigate(`/studio/${id}`, { replace: true, state: { studioEditorKey: editorKey, readingList: location.state?.readingList } })
  }, [navigate, editorKey, location.state])

  // 本机与服务器都只保留已经选定的字。
  const [composing, setComposing] = useState(false)
  const composingBody = useRef(false)
  const resumeInsert = useRef(null)
  const finishComposition = useCallback(() => {
    composingBody.current = false
    setComposing(false)
    resumeInsert.current?.()
    resumeInsert.current = null
  }, [])
  useEffect(() => () => resumeInsert.current?.(), [])
  const studio = useStudioPost(user.id, postId, assignPost, { pauseAutosave: composing, draftKey: location.state?.draftKey })
  const verifyPublish = Boolean(studio.saveError?.pendingPublication)
  const uploader = useStudioUpload()
  const { post, form, edit, save, flushOfflineDraft, uploads, loading, loadError, retryLoad, saving, dirty, online, conflict } = studio
  const notebook = useNotebookImport({ form, edit })
  const attachment = useStudioFiles()
  const starter = useContinuationDraftStarter()

  const consumedNotebook = useRef(null)
  const backRef = useRef(null)
  const editorRef = useRef(null)
  const settingsTriggerRef = useRef(null)
  const titleRef = useRef(null)
  const bodyRef = useRef(null)
  const coverInputRef = useRef(null)
  const bodyFilesInputRef = useRef(null)
  const attachmentInputRef = useRef(null)
  const notebookInputRef = useRef(null)
  const footerInsertTrigger = useRef(null)
  const fontMenuTrigger = useRef(null)
  const writingScroll = useRef(0)
  const writingAnchor = useRef(null)
  const writingSelection = useRef(null)
  const resumeWriting = useRef(false)
  const locatedFromProof = useRef(null)
  const textBeforeCaret = useRef(null)
  const wasNarrowPreview = useRef(false)

  const isNarrow = useIsNarrow()
  const [proofOpen, setProofOpen] = useState(false)
  const [drawer, setDrawer] = useState({ open: false, tab: 'settings' })
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [gutterInsertOpen, setGutterInsertOpen] = useState(false)
  const [dockMenu, setDockMenu] = useState(null)
  const [dialog, setDialog] = useState(null)
  const [checkSave, setCheckSave] = useState(false)
  const [notice, setNotice] = useState(null)
  const [writingFont, setWritingFont] = useState(readWritingFont)
  const [railVisible, setRailVisible] = useState(readRailVisible)
  const [zenMode, setZenMode] = useState(false)
  const [scrolledPastTitle, setScrolledPastTitle] = useState(false)
  const [cursorOffset, setCursorOffset] = useState(0)
  const [multiline, setMultiline] = useState(false)
  const mobilePreviewOnly = isNarrow && proofOpen

  const deferredBody = useDeferredValue(form.body)
  const preview = useStudioPreview(form, post, online, proofOpen || (drawer.open && drawer.tab === 'settings'))
  const linkPreviews = useStudioLinkPreviews(deferredBody, form.content_format, online)
  const draft = !post || post.status === 'draft'
  const plain = form.content_format === 'plain'
  const media = useMemo(() => {
    const result = new Map([...(post?.bound_media ?? []), ...uploads].map((photo) => [photo.id, photo]))
    if (post?.cover_media) result.set(post.cover_media.id, post.cover_media)
    return [...result.values()].map(photo => {
      const alt = form.image_alt_texts?.[photo.id]
      return alt === undefined ? photo : { ...photo, alt_text: alt }
    })
  }, [post, uploads, form.image_alt_texts])
  const photoMedia = useMemo(() => media.filter(isPhotoMedia), [media])
  // 正文附件（D-179）：保存过的从文章详情来，这次刚传的先记在本页，供校样和源码旁注显示文件名。
  const [uploadedFiles, setUploadedFiles] = useState([])
  const files = useMemo(() => {
    const result = new Map([...(post?.attachments ?? []), ...uploadedFiles].map((file) => [file.id, file]))
    return [...result.values()]
  }, [post?.attachments, uploadedFiles])
  const { cover_media_id, cover_illustration } = form
  const cover = useMemo(() => coverWithPendingMark(
    media.find((photo) => photo.id === cover_media_id) || null, { cover_media_id, cover_illustration },
  ), [media, cover_media_id, cover_illustration])
  const uploadBusy = Boolean(uploader.progress || notebook.progress)
  const uploading = uploader.progress
  const leaveMessage = uploading
    ? `还有 ${uploading.total - uploading.current + 1} 个文件正在上传或等待上传，离开后需要重新选择未完成的文件。`
    : notebook.progress ? '笔记还在导入，离开将中断导入。' : ''
  const { leaving, onBack, stay } = useEditorLeave(studio, returnToList, leaveMessage)
  const stats = useMemo(() => studioDraftStats(deferredBody), [deferredBody])
  const outline = useMemo(() => (plain ? [] : extractMarkdownOutline(deferredBody)), [deferredBody, plain])

  const usedBodyMedia = useMemo(() => {
    if (plain || !deferredBody) return []
    const byId = new Map(photoMedia.map((item) => [Number(item.id), item]))
    const seen = new Set()
    const list = []
    for (const match of deferredBody.matchAll(/\[\[ym-media:(\d+)\]\]/g)) {
      const id = Number(match[1])
      if (seen.has(id)) continue
      const found = byId.get(id)
      if (found) {
        seen.add(id)
        list.push(found)
      }
    }
    return list
  }, [deferredBody, photoMedia, plain])

  const [allHeadings, setAllHeadings] = useState(false)
  const { reading, followCursor } = useOutlineLocation(bodyRef, outline, cursorOffset, mobilePreviewOnly)

  const statusSub = stats.count > 0 ? `${stats.count.toLocaleString('zh-CN')} 字` : ''

  const postStatusTag = draft
    ? '草稿'
    : post?.status === 'archived'
      ? '已归档'
      : post?.visibility === 'private'
        ? '仅自己'
        : '已发布'

  // pointerdown 时正文仍有焦点，等到 click 则已经交给页签了。
  const rememberSelection = useCallback(() => {
    const input = bodyRef.current
    if (input && document.activeElement === input) {
      writingSelection.current = [input.selectionStart, input.selectionEnd, input.selectionDirection]
    } else if (!proofOpen) {
      writingSelection.current = null
    }
  }, [proofOpen])

  const showProof = useCallback((next, resume = false) => {
    if (next === proofOpen) return
    const input = bodyRef.current
    resumeWriting.current = !next && resume
    if (next && input) {
      locatedFromProof.current = null
      setCursorOffset(input.selectionStart)
      if (isNarrow) writingScroll.current = window.scrollY
    }
    if (!isNarrow && input) {
      const caret = measureTextareaRange(input, input.selectionStart)
      if (caret && caret.bottom > 60 && caret.top < window.innerHeight) {
        writingAnchor.current = { offset: input.selectionStart, top: caret.top }
      }
    }
    setGutterInsertOpen(false)
    setDockMenu(null)
    setProofOpen(next)
  }, [isNarrow, proofOpen])

  const changeWritingFont = useCallback((nextFont) => {
    setWritingFont(nextFont)
    try {
      localStorage.setItem(WRITING_FONT_KEY, nextFont)
    } catch { /* 本地偏好不可写时仅在当前会话生效 */ }
  }, [])

  const toggleRailVisible = useCallback((next) => {
    setRailVisible(next)
    try {
      localStorage.setItem(RAIL_STORAGE_KEY, next ? 'shown' : 'hidden')
    } catch { /* ignore */ }
  }, [])

  const titleInput = useDraftInput(form.title, value => {
    setCheckSave(false)
    edit({ title: value.replace(/[\r\n]+/g, ' ') })
  })

  const resizeTitle = useCallback(() => {
    const element = titleRef.current
    if (!element) return
    // 量高度时先撑住外框。页面若短一截，WebKit 会夹住文末的滚动位置，正文就往下跳。
    const field = element.parentElement
    field.style.minHeight = `${field.offsetHeight}px`
    element.style.height = 'auto'
    element.style.height = `${element.scrollHeight}px`
    field.style.minHeight = ''
  }, [])

  useLayoutEffect(() => {
    if (loading || loadError) return
    resizeTitle()
  }, [loading, loadError, titleInput.value, proofOpen, isNarrow, writingFont, railVisible, resizeTitle])

  const { suggestion, dismiss } = useWritingPosition({
    ownerId: user.id, studio, outline, bodyRef, setCursorOffset,
  })

  // 新稿打开就能写：标题空着先落在标题上，否则接在正文末尾。作者已经点进别处时不抢。
  const focusedNew = useRef(false)
  useEffect(() => {
    if (postId || loading || loadError || focusedNew.current) return
    focusedNew.current = true
    if (document.activeElement && document.activeElement !== document.body) return
    if (!form.title.trim()) {
      titleRef.current?.focus({ preventScroll: true })
      return
    }
    const body = bodyRef.current
    body?.focus({ preventScroll: true })
    body?.setSelectionRange(body.value.length, body.value.length)
  }, [postId, loading, loadError, form.title])

  useLayoutEffect(() => {
    const previous = wasNarrowPreview.current
    wasNarrowPreview.current = mobilePreviewOnly
    if (isNarrow && previous && !mobilePreviewOnly) {
      window.scrollTo({ top: writingScroll.current, behavior: 'instant' })
    }
    const anchor = writingAnchor.current
    writingAnchor.current = null
    const input = bodyRef.current
    if (anchor && !isNarrow && input) {
      const caret = measureTextareaRange(input, anchor.offset)
      if (caret) window.scrollBy({ top: caret.top - anchor.top, behavior: 'instant' })
    }
    if (!proofOpen && input && resumeWriting.current && writingSelection.current) {
      // 双栏里可能已改过左栏或从校样定位到另一句，优先使用最新选区。
      const range = previous ? writingSelection.current : [input.selectionStart, input.selectionEnd, input.selectionDirection]
      input.focus({ preventScroll: true })
      input.setSelectionRange(...range)
    }
    resumeWriting.current = false
    if (!proofOpen) writingSelection.current = null
  }, [isNarrow, mobilePreviewOnly, proofOpen])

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
    if (loading || loadError) return undefined
    function handleScroll() {
      setScrolledPastTitle(window.scrollY > 118)
    }
    handleScroll()
    window.addEventListener('scroll', handleScroll, { passive: true })
    return () => window.removeEventListener('scroll', handleScroll)
  }, [loading, loadError])

  useLayoutEffect(() => {
    const editor = editorRef.current
    const viewport = window.visualViewport
    if (!editor || !viewport || !isNarrow) return undefined
    const bar = editor.querySelector('.canvas-bar')
    const dock = editor.querySelector('.studio-dock')
    let previous
    function alignDock() {
      const { keyboard, inset } = keyboardInsets(viewport, window.innerHeight)
      const { height, scale } = viewport
      const unzoomed = isUnzoomed(scale)
      const top = unzoomed ? Math.max(0, viewport.offsetTop) : 0
      const last = previous
      previous = { top, height, scale }
      editor.style.setProperty('--editor-keyboard', keyboard + 'px')
      editor.style.setProperty('--editor-keyboard-inset', inset + 'px')
      editor.style.setProperty('--editor-visible-top', top + 'px')
      editor.style.setProperty('--editor-visible-height', unzoomed ? height + 'px' : '100%')
      editor.toggleAttribute('data-short-viewport', unzoomed && height < 270)

      const input = bodyRef.current
      if (last && height < last.height && input && input === document.activeElement) {
        const caret = measureTextareaRange(input, input.selectionStart)
        const bottom = Math.min(top + height, dock?.getBoundingClientRect().top ?? Infinity)
        const reserve = top + height - bottom
        if (followWritingCaret(caret, last, previous, bar.offsetHeight, reserve)) revealWritingCaret(input, caret)
      }
    }
    alignDock()
    viewport.addEventListener('resize', alignDock)
    viewport.addEventListener('scroll', alignDock)
    window.addEventListener('pageshow', alignDock)
    return () => {
      viewport.removeEventListener('resize', alignDock)
      viewport.removeEventListener('scroll', alignDock)
      window.removeEventListener('pageshow', alignDock)
      editor.removeAttribute('data-short-viewport')
      for (const key of ['keyboard', 'keyboard-inset', 'visible-top', 'visible-height']) {
        editor.style.removeProperty('--editor-' + key)
      }
    }
  }, [isNarrow, loading, loadError])

  useEffect(() => {
    if (loading || loadError || !pendingNotebook || consumedNotebook.current === pendingNotebook) return
    consumedNotebook.current = pendingNotebook
    void navigate(location.pathname, { replace: true, state: { studioEditorKey: editorKey, draftKey: location.state?.draftKey, readingList: location.state?.readingList } })
    void notebook.importFile(pendingNotebook)
  }, [loading, loadError, pendingNotebook, location.pathname, location.state, navigate, editorKey, notebook])

  const selectBodyRange = useCallback(({ start, end }, previousFocus) => {
    requestAnimationFrame(() => {
      const textarea = bodyRef.current
      if (!textarea || (previousFocus && document.activeElement !== previousFocus)) return
      textarea.focus({ preventScroll: true })
      textarea.setSelectionRange(start, end)
      setCursorOffset(start)
    })
  }, [])

  // 格式与插入都经浏览器的编辑命令写进正文，⌘Z 能一步撤回；做不到时才直接改状态。
  const writeBody = useCallback((next) => {
    const textarea = bodyRef.current
    if (textarea && writeTextareaUndoable(textarea, next)) return
    if (!textarea || !document.activeElement?.closest('dialog[open]')) {
      edit({ body: next })
      return
    }
    // 指令面板这类模态框还开着，焦点进不了正文：等它关上的下一帧再写，仍进撤销记录。
    const base = textarea.value
    requestAnimationFrame(() => {
      const current = bodyRef.current
      if (!current || current.value !== base) return
      if (!writeTextareaUndoable(current, next)) edit({ body: next })
    })
  }, [edit])

  // 回车续写、粘贴转换：在按键当下改写正文并放好光标，紧接着打的字不会被挪走。
  const rewriteBody = useCallback((transform) => {
    const textarea = bodyRef.current
    if (plain || !textarea) return false
    const result = transform(textarea.value, textarea.selectionStart, textarea.selectionEnd)
    if (!result) return false
    if (writeTextareaUndoable(textarea, result.body)) {
      textarea.setSelectionRange(result.start, result.end)
      setCursorOffset(result.start)
    } else {
      edit({ body: result.body })
      selectBodyRange(result)
    }
    return true
  }, [plain, edit, selectBodyRange])

  const formatBody = useCallback((action) => {
    if (plain) return
    if (mobilePreviewOnly) showProof(false)
    const textarea = bodyRef.current
    if (!textarea) return
    const { value, selectionStart, selectionEnd } = textarea
    const result = applyMarkdownFormat(value, selectionStart, selectionEnd, action)
    if (!result) return
    writeBody(result.body)
    selectBodyRange(result)
  }, [plain, mobilePreviewOnly, showProof, writeBody, selectBodyRange])

  const insertExistingMedia = useCallback((photo) => {
    if (plain || !photo) return
    if (mobilePreviewOnly) showProof(false)
    const textarea = bodyRef.current
    if (textarea) {
      const body = textarea.value
      const result = insertImagePlaceholders(body, caretPosition(textarea, textBeforeCaret.current), [photo])
      writeBody(result.body)
      selectBodyRange(result)
      return
    }
    let result
    edit(({ body }) => {
      result = insertImagePlaceholders(body, body.length, [photo])
      return { body: result.body }
    })
    if (result) selectBodyRange(result)
  }, [plain, mobilePreviewOnly, showProof, edit, writeBody, selectBodyRange])

  const insertBodyFiles = useCallback(async (chosen) => {
    const textarea = bodyRef.current
    if (!textarea || !chosen.length) return
    setNotice(null)
    let source = textarea.value
    let offset = textarea.selectionEnd
    // 一张完成就插入并写入本机。前一张后面的空行是下一张的位置。
    async function insert(images, attachments) {
      // 上传队列串行。等当前选词提交，再把图片写进撤销记录，避免一并存入拼音。
      if (composingBody.current) await new Promise(resolve => { resumeInsert.current = resolve })
      const input = bodyRef.current
      if (!input) return
      if (attachments.length) setUploadedFiles(current => [...current, ...attachments])
      const focused = document.activeElement === input
      const body = input.value
      const position = body === source ? offset : focused ? input.selectionEnd : body.length
      const result = insertImagePlaceholders(body, position, images, attachments)
      source = result.body
      offset = result.start
      // 不抢走标题、设置和离开确认框的焦点。
      if (typingElsewhere(input) || document.querySelector('dialog[open]')) {
        edit({ body: result.body }, images)
      } else {
        edit({}, images)
        writeBody(result.body)
        if (focused) selectBodyRange(result, input)
      }
      flushOfflineDraft()
    }
    const [images, attachments] = await Promise.all([
      uploader.upload(chosen.filter(isUploadableImage), 'body', photo => insert([photo], [])),
      uploader.upload(chosen.filter(file => !isUploadableImage(file)), 'file', file => insert([], [file])),
    ])
    if (images.length || attachments.length) setNotice({ message: insertedLabel(images, attachments) })
  }, [uploader, edit, writeBody, selectBodyRange, flushOfflineDraft])

  const uploadCoverFiles = useCallback(async (chosen) => {
    if (uploadBusy) return
    setNotice(null)
    const [photo] = await uploader.upload(chosen, 'cover')
    if (!photo) return
    edit({ cover_media_id: photo.id }, [photo])
    setNotice({ message: cover ? '题图已换好。' : '题图已添加。' })
  }, [uploadBusy, uploader, edit, cover])

  const saveProblem = draft
    ? (hasInvalidDraftSlug(form) ? '文章网址需使用小写字母、数字和连字符。' : '')
    : validateArticle(form, form.slug)
  const validation = checkSave && dirty ? saveProblem : ''

  const closeDrawer = useCallback(() => {
    setDrawer((prev) => ({ ...prev, open: false }))
    requestAnimationFrame(() => {
      if (document.activeElement === document.body) settingsTriggerRef.current?.focus({ preventScroll: true })
    })
  }, [])

  // 顶栏、快捷键和发布设置都等服务器确认后再翻书。
  const saveArticle = useCallback(async (mode, slug, options) => {
    if (!await save(mode, slug, options)) return
    if (drawer.open && (mode === 'publish' || mode === 'verify' || !draft)) closeDrawer()
    const result = articleSaveFeedback(post, form.visibility, { mode, dirty })
    if (!result) return
    setPaletteOpen(false)
    if (result === 'closed') {
      const series = seriesCount(post)
      setNotice({ message: `${series ? `同系列 ${series} 篇都` : ''}已改为仅自己，读者看不到了。` })
    } else {
      // 原生弹窗关闭时会还焦点。手机上先移出输入框，免得合上书又唤起键盘。
      if (isNarrow && document.activeElement instanceof HTMLTextAreaElement) {
        settingsTriggerRef.current?.focus({ preventScroll: true })
      }
      setNotice(null)
      setDialog(result)
    }
  }, [save, drawer.open, draft, closeDrawer, post, form.visibility, dirty, isNarrow])

  const saveEdits = useCallback(async () => {
    setCheckSave(Boolean(saveProblem))
    if (saveProblem) {
      flushOfflineDraft()
      return
    }
    await saveArticle('manual')
  }, [saveProblem, flushOfflineDraft, saveArticle])

  const openDrawer = useCallback((nextTab = 'settings', section = null) => {
    setCheckSave(false)
    uploader.clearError()
    notebook.clearMessages()
    starter.clearError()
    setGutterInsertOpen(false)
    setDockMenu(null)
    setDrawer({ open: true, tab: nextTab, section })
  }, [uploader, notebook, starter])

  const openContinuation = useCallback(() => {
    setCheckSave(false)
    setNotice(null)
    starter.clearError()
    setDrawer((prev) => ({ ...prev, open: false }))
    setDialog('continuation')
  }, [starter])

  const startContinuation = useCallback(async () => {
    if (!post?.id || uploadBusy) return
    if (!flushOfflineDraft() || !studio.localAvailable) {
      setNotice({ tone: 'error', message: '本机无法存稿，请先保存修改再写续篇。' })
      return
    }
    const nextDraft = await starter.start(post.id)
    if (nextDraft) {
      flushOfflineDraft()
      void navigate(`/studio/${nextDraft.id}`)
    }
  }, [post?.id, uploadBusy, starter, navigate, flushOfflineDraft, studio.localAvailable])

  const jumpToBodyRange = useCallback(({ start, end }, { closeSide = false, source } = {}) => {
    if (mobilePreviewOnly) showProof(false)
    if (closeSide) closeDrawer()
    requestAnimationFrame(() => {
      const textarea = bodyRef.current
      if (!textarea || (source !== undefined && textarea.value !== source)) return
      textarea.focus({ preventScroll: true })
      textarea.setSelectionRange(start, end)
      locatedFromProof.current = source !== undefined ? start : null
      setCursorOffset(start)
      followCursor()
      const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
      const behavior = source !== undefined || reduced ? 'instant' : 'smooth'
      if (start === 0 && source === undefined) {
        window.scrollTo({ top: 0, behavior })
        return
      }
      const measured = measureTextareaRange(textarea, start)
      if (!measured) return
      window.scrollTo({ top: Math.max(0, window.scrollY + measured.top - 110), behavior })
    })
  }, [closeDrawer, mobilePreviewOnly, showProof, followCursor])

  const jumpFromPreview = useCallback((range, source) => {
    jumpToBodyRange(range, { source })
  }, [jumpToBodyRange])

  const jumpToHeading = useCallback((item) => {
    jumpToBodyRange({ start: item.charOffset, end: item.charOffset }, { closeSide: drawer.open })
  }, [jumpToBodyRange, drawer.open])

  const toggleZen = useCallback(() => {
    const input = bodyRef.current
    const range = input && [input.selectionStart, input.selectionEnd, input.selectionDirection]
    setGutterInsertOpen(false)
    setDockMenu(null)
    setZenMode(value => !value)
    // 键盘启动或从指令面板切换时，原按钮会隐藏。保留正在写的标题与正文选区。
    requestAnimationFrame(() => {
      if (document.activeElement === titleRef.current || document.querySelector('dialog[open]')) return
      if (mobilePreviewOnly) {
        editorRef.current?.querySelector('.canvas-proof-col')?.focus({ preventScroll: true })
      } else if (input && input === bodyRef.current) {
        input.focus({ preventScroll: true })
        // 移动 Chrome 关闭指令面板、回焦时可能把选区重置到篇首。
        if (input.selectionStart !== range[0] || input.selectionEnd !== range[1]) input.setSelectionRange(...range)
      }
    })
  }, [mobilePreviewOnly])

  useEffect(() => {
    if (loading || loadError) return undefined
    function handleKeyDown(event) {
      if (event.key === 'Escape' && zenMode && !event.defaultPrevented && !event.isComposing &&
          !event.repeat && !document.querySelector('dialog[open]')) {
        event.preventDefault()
        toggleZen()
        return
      }
      if (leaving || event.isComposing || event.altKey || !(event.metaKey || event.ctrlKey)) return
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
        setGutterInsertOpen(false)
        setDockMenu(null)
        setPaletteOpen((open) => !open)
        return
      }
      if (key === '\\' || event.code === 'Backslash') {
        if (dialog) return
        event.preventDefault()
        rememberSelection()
        showProof(!proofOpen, true)
        return
      }
      if (key === '.' || event.code === 'Period') {
        if (dialog) return
        event.preventDefault()
        if (drawer.open) closeDrawer()
        else openDrawer()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [loading, loadError, leaving, dialog, dirty, online, saving, conflict, uploadBusy, saveEdits, proofOpen, showProof, rememberSelection, drawer.open, closeDrawer, openDrawer, zenMode, toggleZen])

  const pickBodyImages = useCallback(() => {
    bodyFilesInputRef.current?.click()
  }, [])

  const pickAttachments = useCallback(() => {
    attachmentInputRef.current?.click()
  }, [])

  const pickNotebook = useCallback(() => {
    notebookInputRef.current?.click()
  }, [])

  const pickCoverImage = useCallback(() => {
    coverInputRef.current?.click()
  }, [])

  const runQuickAction = useCallback((actionId) => {
    if (actionId === 'image') pickBodyImages()
    else if (actionId === 'file') pickAttachments()
    else if (actionId === 'notebook') pickNotebook()
    else if (actionId === 'command') setPaletteOpen(true)
    else formatBody(actionId)
  }, [pickBodyImages, pickAttachments, pickNotebook, formatBody])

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
        id: 'insert-file',
        group: '内容与插入',
        mark: 'file',
        label: '插入文件（PDF 等，读者可下载）',
        keywords: 'file pdf attachment fujian wenjian xiazai',
        disabled: plain || uploadBusy,
        run: pickAttachments,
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
        disabled: uploadBusy,
        run: pickCoverImage,
      },
      { id: 'fmt-heading', group: '格式', mark: 'heading', label: '二级标题 (##)', keywords: 'h2 heading biaoti', disabled: plain, run: () => formatBody('heading') },
      { id: 'fmt-bold', group: '格式', mark: 'bold', label: '加粗', keywords: 'bold jiacu', keys: ['⌘', 'B'], disabled: plain, run: () => formatBody('bold') },
      { id: 'fmt-italic', group: '格式', mark: 'italic', label: '斜体', keywords: 'italic xieti', keys: ['⌘', 'I'], disabled: plain, run: () => formatBody('italic') },
      { id: 'fmt-quote', group: '格式', mark: 'quote', label: '引用段落', keywords: 'quote yinyong', disabled: plain, run: () => formatBody('quote') },
      { id: 'fmt-link', group: '格式', mark: 'link', label: '插入链接', keywords: 'link lianjie url', keys: ['Shift', '⌘', 'K'], disabled: plain, run: () => formatBody('link') },
      { id: 'fmt-inline-code', group: '格式', glyph: '<>', label: '行内代码', keywords: 'inline code daima 句内代码', disabled: plain || multiline, run: () => formatBody('inlineCode') },
      { id: 'fmt-code', group: '格式', mark: 'code', label: '代码块', keywords: 'code daima', disabled: plain, run: () => formatBody('code') },
      { id: 'fmt-inline-math', group: '格式', glyph: 'ƒ', label: '行内公式', keywords: 'inline math latex gongshi 数学公式', disabled: plain || multiline, run: () => formatBody('inlineMath') },
      { id: 'fmt-math', group: '格式', mark: 'math', label: '独立公式 ($$)', keywords: 'math latex gongshi 数学公式', disabled: plain, run: () => formatBody('math') },
      { id: 'fmt-list', group: '格式', mark: 'list', label: '无序列表', keywords: 'bullet list liebiao', keys: ['Shift', '⌘', '8'], disabled: plain, run: () => formatBody('list') },
      { id: 'fmt-ordered', group: '格式', mark: 'ordered', label: '有序列表', keywords: 'ordered list liebiao', keys: ['Shift', '⌘', '7'], disabled: plain, run: () => formatBody('ordered') },
      {
        id: 'toggle-proof',
        group: '视图与排版',
        mark: 'viewfinder',
        label: proofOpen ? (isNarrow ? '回到正文' : '收起预览') : (isNarrow ? '预览' : '打开预览'),
        keywords: 'preview split proof xiaoyang yulan',
        keys: ['⌘', '\\'],
        active: proofOpen,
        run: () => showProof(!proofOpen),
      },
      {
        id: 'toggle-zen',
        group: '视图与排版',
        mark: 'focus',
        label: zenMode ? '退出专注打字模式' : '开启专注打字模式',
        keywords: 'focus zen zhuanzhu',
        active: zenMode,
        run: toggleZen,
      },
      {
        id: 'toggle-rail',
        group: '视图与排版',
        mark: 'rail',
        label: railVisible ? '收起页边栏' : '显示页边栏',
        keywords: 'rail outline sidebar jianpian',
        active: railVisible,
        run: () => toggleRailVisible(!railVisible),
      },
      {
        id: 'open-settings',
        group: '视图与排版',
        mark: 'settings',
        label: '文章设置与发布',
        keywords: 'publish settings slug cover drawer shezhi',
        keys: ['⌘', '.'],
        run: () => openDrawer('settings'),
      },
      {
        id: 'open-outline',
        group: '视图与排版',
        mark: 'list',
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
        mark: 'check',
        label: draft ? '保存草稿' : '保存修改',
        keywords: 'save draft baocun',
        keys: ['⌘', 'S'],
        disabled: !dirty || !online || saving || conflict || uploadBusy,
        run: () => void saveEdits(),
      },
    ]

    if (post?.id) {
      items.push({
        id: 'open-revisions',
        group: '文章与发布',
        mark: 'archive',
        label: '查看修订历史',
        keywords: 'revisions history xiuding',
        disabled: uploadBusy || !online,
        run: () => setDialog('revisions'),
      })
    }
    if (post?.id) {
      items.push({
        id: 'continuation',
        group: '文章与发布',
        mark: 'link',
        label: '串前后篇',
        keywords: 'continuation series jixu chuan qianhou 系列接续',
        disabled: uploadBusy || !online,
        run: openContinuation,
      })
    }
    if (continuation?.can_continue) {
      items.push({
        id: 'start-continuation',
        group: '文章与发布',
        mark: 'continue',
        label: '写续篇',
        keywords: 'next continuation jiezhexie xupian 接着写',
        disabled: uploadBusy || starter.startingId === post?.id || !online,
        run: () => void startContinuation(),
      })
    }
    if (post?.status === 'published' && post.visibility === 'public') {
      items.push({
        id: 'view-post',
        group: '文章与发布',
        mark: 'article',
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
      mark: 'back',
      label: '回到文章列表',
      keywords: 'back studio articles',
      run: () => backRef.current?.click(),
    })
    return items
  }, [
    plain,
    multiline,
    uploadBusy,
    pickBodyImages,
    pickAttachments,
    pickNotebook,
    cover,
    pickCoverImage,
    formatBody,
    proofOpen,
    showProof,
    isNarrow,
    zenMode,
    toggleZen,
    railVisible,
    toggleRailVisible,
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
  ])

  if (loadError) return <EditorStatus message={loadError} retry={retryLoad} copy={studio.offlineCopy} />
  if (loading) return <CanvasWaiting creating={!postId} />

  const hasContinuationInfo = Boolean(continuation?.is_continuation || laterCount > 0)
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
  const categoryLabel = post?.category?.id === form.category_id ? post?.category?.name : null
  const railPhotos = photoMedia.slice(0, 4)
  const showMargins = !isNarrow && !proofOpen && railVisible
  const canView = post?.status === 'published' && post.visibility === 'public'
  const openCover = () => openDrawer('settings', 'cover')

  return (
    <main
      ref={editorRef}
      className="canvas-editor article-editor"
      id="main"
      tabIndex={-1}
      data-proof={proofOpen ? 'open' : 'closed'}
      data-rail={railVisible ? 'shown' : 'hidden'}
      data-zen={zenMode || undefined}
      data-narrow-preview={mobilePreviewOnly || undefined}
      onCompositionStart={event => {
        composingBody.current = event.target === bodyRef.current
        setComposing(true)
      }}
      onCompositionEnd={finishComposition}
      onBlur={finishComposition}
      onInput={event => {
        if (composing && event.nativeEvent?.isComposing === false) finishComposition()
      }}
    >
      <h1 className="ps-sr-only">{draft ? '写文章' : '编辑文章'}</h1>
      <StudioCoverInput ref={coverInputRef} onFiles={uploadCoverFiles} />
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
        ref={attachmentInputRef}
        type="file"
        hidden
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

      <header className="canvas-bar">
        <div className="canvas-bar-inner">
          <div className="canvas-bar-left">
            <Link ref={backRef} className="lp-btn editor-back-btn" to={listPath} onClick={onBack} aria-label="返回文章列表" title="返回文章列表">
              <StudioEditorMark name="left" size={18} /><span>文章</span>
            </Link>
            <StudioSaveStatus
              studio={studio}
              validation={validation}
              busy={uploadBusy}
              onSave={saveEdits}
              onDialog={setDialog}
              onSettings={() => openDrawer()}
            />
            {!showMargins && scrolledPastTitle && !mobilePreviewOnly && (
              <button type="button" className="lp-btn editor-quick-outline" aria-label="打开文章大纲"
                title="文章大纲" aria-haspopup="dialog" onClick={() => openDrawer('outline')}>
                <StudioEditorMark name="list" size={18} />
              </button>
            )}
            <span className={`editor-scroll-title${scrolledPastTitle ? ' is-shown' : ''}`} aria-hidden={!scrolledPastTitle}>
              {form.title.trim() || (draft ? '无标题草稿' : '未命名文章')}
            </span>
          </div>

          <div className="canvas-bar-center">
            <div className="lp-seg editor-tabs" role="group" aria-label="写作与校样" onPointerDown={rememberSelection}>
              <button
                type="button"
                className="lp-seg-btn"
                aria-pressed={!proofOpen}
                onClick={(event) => showProof(false, event.detail > 0)}
              >
                写作
              </button>
              <button
                type="button"
                className="lp-seg-btn"
                data-qa="toggle-proof"
                aria-pressed={proofOpen}
                title={isNarrow ? '预览' : '预览 (⌘\\)'}
                onClick={(event) => showProof(!proofOpen, event.detail > 0)}
              >
                预览
              </button>
            </div>
          </div>

          <div className="canvas-bar-right">
            {zenMode && (
              <button type="button" className="lp-btn editor-exit-zen" aria-keyshortcuts="Escape"
                onMouseDown={event => event.preventDefault()} onClick={toggleZen}>
                <StudioEditorMark name="focus" size={15} />
                退出专注 <kbd aria-hidden="true">Esc</kbd>
              </button>
            )}
            <div className="canvas-bar-actions">
              {canView && (
                <Link className="lp-btn editor-view" to={`/posts/${post.slug}`} target="_blank" rel="noopener">
                  查看 <StudioEditorMark name="upRight" size={13} />
                </Link>
              )}
              <ThemeToggle className="lp-btn is-square editor-theme-btn" iconVariant="editorial" />
              <button
                type="button"
                className="lp-btn editor-palette-trigger"
                data-qa="open-palette"
                title="打开指令面板 (⌘K)"
                aria-label="稿件工具 (⌘K)"
                onClick={() => setPaletteOpen(true)}
              >
                <StudioEditorMark name="settings" />
                <span>工具</span>
              </button>
              {draft && dirty && !verifyPublish && (
                <button
                  type="button"
                  className="lp-btn editor-save-draft"
                  onMouseDown={event => event.preventDefault()}
                  onClick={() => void saveEdits()}
                  disabled={!online || saving || conflict || uploadBusy}
                >
                  保存草稿
                </button>
              )}

              <button
                ref={settingsTriggerRef}
                type="button"
                className={!draft && dirty ? 'lp-btn editor-settings-btn' : 'lp-cta editor-primary'}
                data-qa="toggle-drawer"
                aria-expanded={drawer.open}
                aria-haspopup="dialog"
                aria-label={verifyPublish ? '核对发布结果' : '发布设置与大纲'}
                title="发布设置与大纲 (⌘.)"
                onClick={() => openDrawer('settings')}
              >
                <span data-qa={draft ? 'open-publish' : undefined}>
                  {verifyPublish ? '核对结果' : draft ? '发布…' : dirty ? '设置' : '发布设置'}
                </span>
              </button>
              {!draft && dirty && (
                <button type="button" className="lp-cta editor-primary"
                  onMouseDown={event => event.preventDefault()} onClick={() => void saveEdits()}
                  disabled={!online || saving || conflict || uploadBusy}>
                  保存修改
                </button>
              )}
            </div>
          </div>
        </div>
      </header>

      <div className="canvas-stage" data-proof={proofOpen ? 'open' : 'closed'} data-rail={railVisible ? 'shown' : 'hidden'}>
        {showMargins && (
          <StudioOutlineRail
            inert={zenMode}
            outline={outline}
            cursorOffset={cursorOffset}
            reading={reading}
            all={allHeadings}
            onToggle={() => setAllHeadings(value => !value)}
            onHide={() => toggleRailVisible(false)}
            onJump={jumpToHeading}
          />
        )}

        <div
          className="canvas-writing-col"
          hidden={mobilePreviewOnly}
          onBlur={({ target }) => {
            if (target === bodyRef.current) textBeforeCaret.current = target.value.slice(0, target.selectionEnd)
          }}
        >
          <div className="canvas-alerts">
            {suggestion && (
              <div className="editor-resume">
                <span>文章已更新</span>
                <button className="lp-btn" type="button" title={suggestion.text} onClick={() => {
                  dismiss()
                  jumpToHeading(suggestion)
                }}>
                  <span>继续写 {suggestion.text}</span>
                </button>
                <button className="lp-btn is-square" type="button" aria-label="关闭续写提示" onClick={dismiss}>
                  <StudioEditorMark name="close" />
                </button>
              </div>
            )}
            {conflict && (
              <div className="studio-conflict-bar">
                <p role="status">文章已在另一处修改，本机内容仍在。</p>
                <button type="button" className="lp-btn is-sm is-danger" onClick={() => setDialog('conflict')}>处理冲突</button>
              </div>
            )}
          </div>

          <div className="canvas-editorial">
            <div className="editor-kicker" inert={zenMode}>
              {!showMargins && (
                <button className="lp-btn editor-outline-trigger" type="button"
                  onClick={() => isNarrow || proofOpen ? openDrawer('outline') : toggleRailVisible(true)}>
                  <StudioEditorMark name="list" />大纲
                </button>
              )}
              <span>{postStatusTag}</span>
              {showMargins && post?.updated_at && (
                <span className="editor-modified">最后修改 <time dateTime={post.updated_at}>{dotDateLabel(post.updated_at)}</time></span>
              )}
              {!showMargins && statusSub && <span className="editor-quick-count">{statusSub}</span>}
              {!showMargins && (
                <button type="button" className="lp-btn editor-cover-trigger" aria-haspopup="dialog" onClick={openCover}>
                  {cover && <StudioImage media={cover} alt="" thumbnail={Boolean(cover.manage_thumbnail_path)} />}
                  题图
                </button>
              )}
            </div>

            <label className="canvas-title-field">
              <span className="ps-sr-only">文章标题</span>
              <textarea
                ref={titleRef}
                rows={1}
                maxLength={240}
                {...titleInput}
                placeholder="写下标题"
                data-long={titleInput.value.length > 26 || undefined}
                onKeyDown={(event) => {
                  // Safari 选词的回车在选词结束后才到，只能靠 229 认出来。
                  if (event.key === 'Enter' && !event.nativeEvent.isComposing && event.nativeEvent.keyCode !== 229) {
                    event.preventDefault()
                    bodyRef.current?.focus()
                  }
                }}
              />
            </label>

            <StudioSource
              form={form}
              edit={edit}
              media={media}
              files={files}
              inputRef={bodyRef}
              writingFont={writingFont}
              busy={uploadBusy}
              onFormat={formatBody}
              onRewrite={rewriteBody}
              onInsertFiles={insertBodyFiles}
              onImportNotebook={notebook.importFile}
              onPickImages={pickBodyImages}
              onPickAttachments={pickAttachments}
              onPickNotebook={pickNotebook}
              multiline={multiline}
              onMultilineChange={setMultiline}
              onCursorChange={(offset) => {
                locatedFromProof.current = null
                followCursor()
                startTransition(() => setCursorOffset(offset))
              }}
              insertOpen={gutterInsertOpen}
              onInsertOpenChange={setGutterInsertOpen}
            />

            {usedBodyMedia.length > 0 && (
              <section className="editor-used-media" aria-label="正文已引用图版" inert={zenMode}>
                <div className="editor-used-media-head">
                  <span>正文里用到的图片（{usedBodyMedia.length}）</span>
                  <code>[[ym-media:ID]]</code>
                </div>
                <div className="editor-used-media-row">
                  {usedBodyMedia.map((item, idx) => {
                    const isCurrentCover = form.cover_media_id === item.id
                    return (
                      <div key={item.id} className="editor-used-media-chip">
                        <StudioImage media={item} thumbnail={Boolean(item.manage_thumbnail_path)} alt="" />
                        <span className="editor-used-media-name">{mediaDisplayName(item, idx)}</span>
                        <code>#{item.id}</code>
                        {isCurrentCover ? (
                          <span className="lp-stamp">题图</span>
                        ) : (
                          <button
                            type="button"
                            className="editor-used-media-set"
                            disabled={uploader.progress?.target === 'cover'}
                            onClick={() => edit({ cover_media_id: item.id })}
                          >
                            设为题图
                          </button>
                        )}
                      </div>
                    )
                  })}
                </div>
              </section>
            )}
          </div>
        </div>

        {proofOpen && (
          <section className="canvas-proof-col" tabIndex={isNarrow ? -1 : 0} aria-labelledby="studio-preview-label">
            <StudioPreview
              edit={edit}
              form={form}
              post={post}
              media={media}
              files={files}
              onOpenFile={attachment.openFile}
              linkPreviews={linkPreviews}
              cover={cover}
              preview={preview}
              outline={outline}
              cursorOffset={cursorOffset}
              locatedFromProof={locatedFromProof}
              stats={stats}
              isNarrow={isNarrow}
              onLocate={jumpFromPreview}
            />
          </section>
        )}

        {showMargins && (
          <aside className="editor-margin-rail editor-details" aria-label="稿件信息" inert={zenMode}>
            <section className="rail-section">
              <div className="rail-section-head">
                <span className="rail-section-title">文章题图</span>
                {cover && (
                  <button type="button" className="rail-mini-action" aria-label="管理题图" aria-haspopup="dialog" onClick={openCover}>
                    管理
                  </button>
                )}
                <button type="button" className="rail-mini-action" disabled={uploadBusy} onClick={pickCoverImage}>
                  {cover ? '更换' : '上传'}
                </button>
              </div>
              <StudioCoverTarget cover={cover} onFiles={uploadCoverFiles} busy={uploadBusy} uploader={uploader} />
            </section>
            <dl className="rail-spec-list">
              <div><dt>字数</dt><dd>{stats.count.toLocaleString('zh-CN')} 字</dd></div>
              {stats.readingMinutes > 0 && <div><dt>阅读</dt><dd>约 {stats.readingMinutes} 分钟</dd></div>}
              {categoryLabel && <div><dt>分类</dt><dd>{categoryLabel}</dd></div>}
            </dl>
            <div className="rail-links">
              {post && (
                <button type="button" onClick={() => setDialog('revisions')}>
                  修订历史 <StudioEditorMark name="right" size={14} />
                </button>
              )}
              {hasContinuationInfo && (
                <button
                  type="button"
                  className="lp-stamp editor-chain-stamp"
                  disabled={!online || uploadBusy}
                  onClick={openContinuation}
                  title="串前后篇"
                >
                  {continuationText}
                </button>
              )}
              {!plain && (
                <button type="button" disabled={uploadBusy} onClick={pickNotebook}>
                  导入 .ipynb <StudioEditorMark name="notebook" size={14} />
                </button>
              )}
            </div>
            {!plain && (
              <details className="rail-media">
                <summary>稿件图片 · {photoMedia.length}</summary>
                <div className="rail-section-head">
                  <span className="rail-section-title">
                    图片{photoMedia.length > 0 ? ` · ${photoMedia.length}` : ''}
                  </span>
                  <button type="button" className="rail-mini-action" disabled={uploadBusy} onClick={pickBodyImages}>
                    上传
                  </button>
                </div>
                {railPhotos.length > 0 ? (
                  <div className="rail-contact-grid">
                    {railPhotos.map((item, idx) => (
                      <button
                        key={item.id}
                        type="button"
                        className="rail-contact-frame"
                        title={`在光标处插入「${mediaDisplayName(item, idx)}」`}
                        onClick={() => insertExistingMedia(item)}
                      >
                        <StudioImage media={item} thumbnail={Boolean(item.manage_thumbnail_path)} alt="" />
                        <span className="rail-contact-cap">
                          #{String(item.id).padStart(2, '0')} {mediaDisplayName(item, idx)}
                        </span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <button
                    type="button"
                    className="rail-contact-empty"
                    disabled={uploadBusy}
                    onClick={pickBodyImages}
                  >
                    <StudioEditorMark name="image" size={16} />
                    <span>上传图片</span>
                  </button>
                )}
              </details>
            )}
          </aside>
        )}
      </div>

      {!plain && !mobilePreviewOnly && (
        <nav className="studio-dock" data-proof={proofOpen ? 'open' : 'closed'} aria-label="写作工具" inert={zenMode}>
          {DOCK_MEDIA_TOOLS.map((tool) => (
            <button
              key={tool.id}
              type="button"
              className="studio-dock-btn"
              data-wide={tool.wide || undefined}
              aria-label={tool.label}
              data-tip={tool.tip}
              disabled={tool.media && uploadBusy}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => runQuickAction(tool.id)}
            >
              <StudioEditorMark name={tool.id} />
            </button>
          ))}
          <span className="studio-dock-sep" aria-hidden="true" />
          {DOCK_FORMAT_TOOLS.map((tool) => (
            <button
              key={tool.id}
              type="button"
              className="studio-dock-btn"
              data-wide={tool.wide || undefined}
              aria-label={tool.label}
              data-tip={tool.tip}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => runQuickAction(tool.id)}
            >
              <StudioEditorMark name={tool.id} />
            </button>
          ))}
          <div className="studio-dock-insert">
            <button
              ref={footerInsertTrigger}
              type="button"
              className="studio-dock-btn"
              data-qa="footer-quick-insert"
              aria-label="插入内容或区块"
              aria-expanded={dockMenu === 'insert'}
              data-tip="更多插入区块"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => setDockMenu((menu) => (menu === 'insert' ? null : 'insert'))}
            >
              <StudioEditorMark name="plus" />
            </button>
            <QuickInsertPopover
              open={dockMenu === 'insert'}
              onClose={() => setDockMenu(null)}
              triggerRef={footerInsertTrigger}
              placement="colophon"
              items={DOCK_INSERT_ITEMS}
              multiline={multiline}
              busy={uploadBusy}
              onAction={runQuickAction}
            />
          </div>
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
          <span className="studio-dock-sep editor-zen-sep" aria-hidden="true" />
          <button
            type="button"
            className="studio-dock-btn studio-dock-zen"
            aria-pressed={zenMode}
            data-tip="专注写作，按 Esc 退出"
            onMouseDown={(event) => event.preventDefault()}
            onClick={toggleZen}
          >
            <StudioEditorMark name="focus" size={14} />
            <span>专注</span>
          </button>
          <div className="studio-dock-insert editor-mobile-font">
            <button
              ref={fontMenuTrigger}
              type="button"
              className="studio-dock-btn"
              aria-label="正文字体"
              aria-expanded={dockMenu === 'font'}
              data-tip="正文字体"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => setDockMenu((menu) => (menu === 'font' ? null : 'font'))}
            >
              <i aria-hidden="true">Aa</i>
            </button>
            <QuickInsertPopover
              open={dockMenu === 'font'}
              onClose={() => setDockMenu(null)}
              triggerRef={fontMenuTrigger}
              placement="colophon"
              label="正文字体"
              items={FONT_MENU_ITEMS}
              activeId={writingFont}
              onAction={changeWritingFont}
            />
          </div>
        </nav>
      )}

      <div className="studio-undo" aria-live="polite">
        {uploader.progress && <StudioNotice notice={uploadingNotice(uploader.progress)} />}
        {notebook.progress && (
          <StudioNotice
            notice={{
              tone: 'busy',
              message: `${notebook.progress.stage.replace(/…$/, '')}（${notebook.progress.fileName}）`,
              current: notebook.progress.current,
              total: notebook.progress.total,
            }}
            action="取消"
            onClose={notebook.cancel}
          />
        )}
        {attachment.notice && (
          <StudioNotice notice={attachment.notice} onClose={attachment.notice.tone === 'error' ? attachment.dismiss : undefined} />
        )}
        {!drawer.open && uploader.error && (
          <StudioNotice notice={{ tone: 'error', message: `没传上去：${uploader.error}` }} onClose={uploader.clearError} />
        )}
        {!drawer.open && notebook.error && (
          <StudioNotice notice={{ tone: 'error', message: notebook.error }} onClose={notebook.clearMessages} />
        )}
        {!drawer.open && notebook.notice && (
          <StudioNotice notice={{ tone: 'note', message: notebook.notice }} action="知道了" onClose={notebook.clearMessages} onRetry={notebook.retry} />
        )}
        {!drawer.open && starter.startingId !== null && <StudioNotice notice={{ tone: 'busy', message: '正在新建续篇' }} />}
        {!drawer.open && starter.error && (
          <StudioNotice notice={{ tone: 'error', message: starter.error }} onClose={starter.clearError} />
        )}
        {notice && <StudioNotice notice={notice} onClose={() => setNotice(null)} />}
      </div>

      {leaving && <StudioLeaveDialog studio={studio} leaving={leaving} path={listPath} onStay={stay} />}
      <StudioPublishSettings
        open={drawer.open}
        tab={drawer.tab}
        initialSection={drawer.section}
        onTabChange={(nextTab) => setDrawer((prev) => ({ ...prev, tab: nextTab, section: null }))}
        onClose={closeDrawer}
        onSubmit={saveArticle}
        studio={studio}
        preview={preview}
        media={media}
        cover={cover}
        onCoverFiles={uploadCoverFiles}
        uploadBusy={uploadBusy}
        uploader={uploader}
        outline={outline}
        outlineOffset={reading ?? cursorOffset}
        onJumpHeading={jumpToHeading}
        writingFont={writingFont}
        onWritingFontChange={changeWritingFont}
        onSaveDraft={draft && dirty && !verifyPublish ? saveEdits : undefined}
        canSaveDraft={online && !saving && !conflict && !uploadBusy}
        saveValidation={validation}
        onOpenContinuation={openContinuation}
        onStartContinuation={() => void startContinuation()}
        startingContinuation={starter.startingId === post?.id}
        continuationError={starter.error}
        onOpenRevisions={() => {
          closeDrawer()
          setDialog('revisions')
        }}
      />

      <StudioCommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        commands={commands}
        outline={outline}
        onJumpHeading={jumpToHeading}
      />

      {(dialog === 'published' || dialog === 'opened' || dialog === 'updated') && (
        <StudioPublished
          post={post}
          result={dialog}
          dirty={dirty}
          onClose={() => setDialog(null)}
          onEdit={() => {
            setDialog(null)
            if (mobilePreviewOnly) showProof(false)
            // 手机不抢焦点，免得键盘盖住刚发布的稿子。
            if (!isNarrow) requestAnimationFrame(() => bodyRef.current?.focus({ preventScroll: true }))
          }}
          onRead={() => {
            setDialog(null)
            showProof(true)
          }}
        />
      )}
      {dialog === 'conflict' && (
        <StudioConflict studio={studio} onClose={() => setDialog(null)}
          onResolved={(_, message) => setNotice({ message })} />
      )}
      <ContinuationLinkDialog
        open={dialog === 'continuation'}
        post={post}
        onUpdated={(serverPost, message) => {
          studio.applyContinuation(serverPost)
          if (message) setNotice({ message })
        }}
        onClose={() => setDialog(null)}
      />
      <StudioRevisionsDialog
        open={dialog === 'revisions'}
        post={post}
        dirty={dirty}
        saving={saving || conflict}
        online={online}
        onRestored={(restoredPost, restored) => {
          studio.replacePostFromServer(restoredPost)
          setNotice(restored)
        }}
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
