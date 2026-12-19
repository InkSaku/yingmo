import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createRequestId } from './requestId.js'
import {
  createStudioDraft,
  getStudioPost,
  publishStudioPost,
  saveStudioPost,
} from '../api/studio.js'
import {
  AUTOSAVE_DELAY, acknowledgedForm, hasInvalidDraftSlug, hasStudioPostChanges, isTransientSaveError, notePhotos, pendingImages, studioPostChanges, studioPostForm,
  studioSaveFailure,
} from './studioDraft.js'
import { createArticleDraftQueue, readOfflineDraft, removeOfflineDraft, writeOfflineDraft } from './offlineStudioDraft.js'
import { savedGroup } from './studioListDrafts.js'
import { scheduleNoteAutosave } from './noteAutosave.js'
import { insertPhoto, keepNotePhotos } from './notePhotos.js'
import { confirmWritingPosition, newNotePosition } from './writingPosition.js'

function newSession(ownerId, postId, postType, draftKey) {
  const storageId = postId ?? (postType === 'note' ? 'new-note' : null)
  const offline = readOfflineDraft(ownerId, storageId, postId ? null : draftKey)
  const writer = createRequestId()
  const key = offline?.data.draftKey || draftKey || writer
  const initialPosition = !postId && postType === 'note' ? newNotePosition(key) : null
  return { ownerId, postId, postType, storageId, offline, writer, draftKey: key, initialPosition }
}

// 本机只需记录列表首图的展示信息，无需复制整组已绑定的媒体。
function notePreview(model) {
  const photos = notePhotos(model.post, model.form, model.uploads)
  if (!photos.length) return { visual_count: 0, thumbnail_media: null }
  const { id, width, height, manage_thumbnail_path, manage_display_path } = photos[0]
  return {
    visual_count: photos.length,
    thumbnail_media: { id, width, height, manage_thumbnail_path, manage_display_path },
  }
}

function readyPost(post, offline, postType) {
  const local = offline?.data
  const baseline = studioPostForm(post, postType)
  const localForm = local ? { ...baseline, ...local.form } : null
  const recovered = Boolean(localForm && hasStudioPostChanges(post, localForm, local.uploads))
  const conflict = Boolean(recovered && post && (local.baseVersion !== post.edit_version || local.createdAt !== post.created_at))
  return {
    post,
    form: recovered ? localForm : baseline,
    uploads: recovered ? pendingImages(post, local.uploads) : [],
    recovered,
    conflict,
    conflictServer: conflict ? post : null,
    localSavedAt: recovered ? (local?.savedAt ?? null) : null,
  }
}

function errorAfterEdit(error, next) {
  // 发布结果未确认时继续写也要保留核对入口。已发布稿件不会自动重试保存。
  if (error?.pendingPublication) return error
  if (next.post?.status === 'published' && isTransientSaveError(error)
    && hasStudioPostChanges(next.post, next.form, next.uploads)) return error
  return null
}

export function useStudioPost(ownerId, postId, onPostAssigned, { postType = 'article', pauseAutosave = false, draftKey } = {}) {
  // A newly assigned ID updates the URL without remounting the author’s editor.
  const [session] = useState(() => newSession(ownerId, postId, postType, draftKey))
  const [model, setModel] = useState(() => readyPost(null, postId ? null : session.offline, postType))
  const current = useRef(model)
  const record = useRef(session.offline)
  const [localDraft] = useState(createArticleDraftQueue)
  const mounted = useRef(false)
  const flight = useRef(null)
  const readingConflict = useRef(false)
  const retries = useRef(0)
  const [loadError, setLoadError] = useState(null)
  const [retryableLoad, setRetryableLoad] = useState(false)
  const [loading, setLoading] = useState(Boolean(postId))
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [online, setOnline] = useState(navigator.onLine)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState(null)
  const pendingPublication = saveError?.pendingPublication
  const [localAvailable, setLocalAvailable] = useState(true)
  const dirty = useMemo(
    () => hasStudioPostChanges(model.post, model.form, model.uploads),
    [model.post, model.form, model.uploads],
  )
  const autoSaveable = useMemo(
    () => (hasInvalidDraftSlug(model.form)
      ? hasStudioPostChanges(model.post, model.form, model.uploads, { skipInvalidSlug: true })
      : dirty),
    [model.post, model.form, model.uploads, dirty],
  )

  const show = useCallback((next) => {
    current.current = next
    if (mounted.current) setModel(next)
  }, [])

  const remember = useCallback((next, { settled = false } = {}) => {
    // 回执已合并保存途中新增的改动，撤销、恢复版本和解决冲突也以这次写入为准。
    localDraft.cancel()
    if ((settled || !flight.current) && !hasStudioPostChanges(next.post, next.form, next.uploads)) {
      removeOfflineDraft(record.current)
      record.current = null
      if (mounted.current) setLocalAvailable(true)
      return null
    }
    // Preserve the original base of a conflict until the author chooses a version.
    const base = next.conflict ? record.current?.data : null
    const previous = record.current
    const stored = writeOfflineDraft(session.ownerId, next.post?.id ?? session.storageId, session.writer, {
      draftKey: session.draftKey,
      group: base?.group ?? savedGroup(next.post),
      preview: session.postType === 'note' ? notePreview(next) : undefined,
      baseVersion: base ? base.baseVersion : next.post?.edit_version ?? null,
      createdAt: base ? base.createdAt : next.post?.created_at ?? null,
      form: next.form,
      uploads: next.uploads,
    })
    if (stored) {
      if (stored.key !== previous?.key) removeOfflineDraft(previous)
      record.current = stored
    }
    if (mounted.current) setLocalAvailable(Boolean(stored))
    // null 表示已清除副本，undefined 表示写入失败。
    return stored?.data.savedAt
  }, [localDraft, session])

  const writeCurrent = useCallback(() => {
    const next = current.current
    const savedAt = remember(next)
    if (savedAt !== undefined) show({ ...next, localSavedAt: savedAt })
    return savedAt !== undefined
  }, [remember, show])

  useLayoutEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      localDraft.flush()
    }
  }, [localDraft])

  useEffect(() => {
    if (!session.postId) return
    const controller = new AbortController()
    const missing = session.postType === 'note' ? '找不到这条随记。' : '找不到这篇文章。'
    getStudioPost(session.postId, controller.signal).then(({ data }) => {
      if (controller.signal.aborted) return
      if (data.post_type !== session.postType) {
        setLoadError(missing)
        return
      }
      const next = readyPost(data, record.current, session.postType)
      if (!next.recovered) remember(next)
      show(next)
    }).catch((error) => {
      if (controller.signal.aborted) return
      setRetryableLoad(isTransientSaveError(error))
      setLoadError(error.status === 404 ? missing : error.message)
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false)
    })
    return () => controller.abort()
  }, [session, loadAttempt, remember, show])

  useEffect(() => {
    const disconnected = () => setOnline(false)
    const connected = () => {
      setOnline(true)
      if (retryableLoad) retryLoad()
      setSaveError((error) => error?.code === 'NETWORK_ERROR' && error.retry ? null : error)
    }
    // 从系统相册或锁屏回来时，页面可能错过了联网事件。
    const resume = () => {
      if (document.visibilityState !== 'visible') return
      if (navigator.onLine) connected()
      else disconnected()
    }
    window.addEventListener('offline', disconnected)
    window.addEventListener('online', connected)
    document.addEventListener('visibilitychange', resume)
    window.addEventListener('pageshow', resume)
    return () => {
      window.removeEventListener('offline', disconnected)
      window.removeEventListener('online', connected)
      document.removeEventListener('visibilitychange', resume)
      window.removeEventListener('pageshow', resume)
    }
  }, [retryableLoad])

  const edit = useCallback((fields, images = []) => {
    const previous = current.current
    const partial = typeof fields === 'function' ? fields(previous.form) : fields
    // 纯文字修改不改变媒体列表，否则会让分栏校样逐键重排。
    const uploads = images.length ? [...previous.uploads, ...images] : previous.uploads
    const next = { ...previous, form: { ...previous.form, ...partial }, uploads }
    if (session.postType === 'article' && !images.length && mounted.current) {
      show(next)
      localDraft.schedule(writeCurrent)
    } else {
      // 随记和新上传的媒体沿用即时保存。
      const savedAt = remember(next)
      show({ ...next, localSavedAt: savedAt ?? previous.localSavedAt })
    }
    if (!previous.conflict) setSaveError(error => errorAfterEdit(error, next))
  }, [localDraft, remember, session.postType, show, writeCurrent])

  function addNoteImage(image, beforeId, restoredBody) {
    const fields = insertPhoto(current.current, image, beforeId)
    if (restoredBody !== undefined) fields.body = restoredBody
    const bound = current.current.post?.bound_media?.some(item => item.id === image.id)
    edit(fields, bound ? [] : [image])
  }

  function removeNoteImage(id) {
    const previous = current.current
    const form = {
      ...previous.form,
      body: previous.form.body.replaceAll(`[[ym-media:${id}]]`, ''),
      removedImageIds: [...previous.form.removedImageIds, id],
    }
    const next = { ...previous, form, uploads: previous.uploads.filter((image) => image.id !== id) }
    const savedAt = remember(next)
    show({ ...next, localSavedAt: savedAt ?? previous.localSavedAt })
    if (!previous.conflict) setSaveError(error => errorAfterEdit(error, next))
  }

  const acknowledge = useCallback((post, submitted, preservedFields) => {
    const previous = current.current
    const position = submitted.post ?? session.initialPosition
    const form = acknowledgedForm(post, submitted.form, previous.form, preservedFields)
    // 首次保存等待回执时，随记可能已多写一句。位置跟随合并后仍在编辑的同一份正文。
    if (position) confirmWritingPosition(session.ownerId, position, post, session.postType === 'note' ? form.body : undefined)
    const next = {
      post,
      form,
      uploads: pendingImages(post, previous.uploads),
      recovered: false,
      conflict: false,
      conflictServer: null,
      localSavedAt: null,
    }
    const savedAt = remember(next, { settled: true })
    show({ ...next, localSavedAt: savedAt })
    if (!previous.post && mounted.current) onPostAssigned(post.id)
  }, [onPostAssigned, remember, session, show])

  const syncPostFromServer = useCallback((serverPost) => {
    if (!serverPost || !mounted.current) return null
    const previous = current.current
    const nextForm = previous.form.visibility === previous.post?.visibility
      ? { ...previous.form, visibility: serverPost.visibility }
      : previous.form
    const next = { ...previous, post: serverPost, form: nextForm }
    remember(next, { settled: true })
    show(next)
    return serverPost
  }, [remember, show])

  const applyContinuation = useCallback((serverPost) => syncPostFromServer(serverPost), [syncPostFromServer])

  const replacePostFromServer = useCallback((serverPost) => {
    if (!serverPost || !mounted.current) return null
    const next = readyPost(serverPost, null, session.postType)
    remember(next, { settled: true })
    show(next)
    setSaveError(null)
    return serverPost
  }, [remember, session.postType, show])

  const save = useCallback(async (mode = 'auto', slug, options = {}) => {
    localDraft.flush()
    if (flight.current) {
      if (mode === 'auto' && !(options.leaving && postType === 'note')) return false
      await flight.current
      localDraft.flush()
      if (options.leaving && current.current.post && current.current.post.status !== 'draft') return false
    }
    const submitted = current.current
    if ((!mounted.current && !options.leaving) || submitted.conflict || flight.current) return false
    const verify = mode === 'verify'
    if (pendingPublication && !verify) return false
    if (verify && (!pendingPublication || !navigator.onLine)) return false
    const draft = !submitted.post || submitted.post.status === 'draft'
    if (!navigator.onLine) {
      setSaveError(studioSaveFailure(null, { draft, publishing: mode === 'publish' && session.postType !== 'note', offline: true }))
      return false
    }

    const skipInvalidSlug = mode === 'auto'
    const preserved = skipInvalidSlug && hasInvalidDraftSlug(submitted.form) ? new Set(['slug']) : new Set()
    const changes = studioPostChanges(submitted.post, submitted.form, submitted.uploads, { skipInvalidSlug })
    if (!verify && mode !== 'publish' && !Object.keys(changes).length) return true
    setSaving(true)
    if (!verify) setSaveError(null)
    const task = (async () => {
      let post = submitted.post
      try {
        // 发布请求可能已送达。核对只读当前稿，不重新提交，也不覆盖后来写的文字。
        if (verify) {
          const { data } = await getStudioPost(post.id)
          if (data.status === 'draft' && data.edit_version === post.edit_version) {
            setSaveError({ code: 'UNPUBLISHED', publishing: true, message: '已核对，仍是草稿。确认内容后可以重新发布。' })
            return false
          }
          setSaveError(null)
          const { form, slug: requestedSlug, uploads } = pendingPublication
          const desired = requestedSlug === undefined ? form : { ...form, slug: requestedSlug }
          if (data.status === 'published' && !hasStudioPostChanges(data, desired, uploads)) {
            acknowledge(data, pendingPublication)
            return true
          }
          show({ ...current.current, conflict: true, conflictServer: data })
          return false
        }
        if (!post) {
          const { data, meta } = await createStudioDraft(session.draftKey, changes, session.postType)
          post = data
          if (meta?.replayed && hasStudioPostChanges(post, submitted.form, submitted.uploads, { skipInvalidSlug })) {
            const next = { ...current.current, post, conflict: true, conflictServer: post }
            remember(next)
            show(next)
            if (mounted.current) onPostAssigned(post.id)
            return false
          }
          acknowledge(post, submitted, preserved)
          if (mode !== 'publish') return true
        }

        const fields = {
          ...studioPostChanges(post, submitted.form, submitted.uploads, { skipInvalidSlug }),
          expected_version: post.edit_version,
        }
        if (mode === 'manual' && post.published_at && post.post_type === 'article'
          && post.continuation?.chain_posts?.length && 'visibility' in fields) {
          fields.sync_chain_visibility = true
          if (options.confirmWidenChain) fields.confirm_widen_chain = true
        }
        const { data } = mode === 'publish'
          ? await publishStudioPost(post.id, {
              ...fields,
              slug,
              ...(options.confirmWidenChain ? { confirm_widen_chain: true } : {}),
            })
          : await saveStudioPost(post.id, fields, post.status === 'draft')
        acknowledge(data, submitted, preserved)
        return true
      } catch (error) {
        if (post && (error.code === 'EDIT_CONFLICT' || error.code === 'AUTOSAVE_NOT_ALLOWED')) {
          // If a request committed before its response was lost, the server may already have this exact draft.
          let latestServer = null
          try {
            const { data } = await getStudioPost(post.id)
            latestServer = data
            const desired = mode === 'publish' && slug !== undefined ? { ...submitted.form, slug } : submitted.form
            if (!hasStudioPostChanges(data, desired, submitted.uploads, { skipInvalidSlug }) && (mode !== 'publish' || data.status === 'published')) {
              acknowledge(data, submitted, preserved)
              return true
            }
          } catch { /* Keep the local copy and let the author retry loading the server version. */ }
          show({ ...current.current, conflict: true, conflictServer: latestServer })
        } else if (mounted.current) {
          if (verify || (post && mode === 'publish' && (isTransientSaveError(error) || error.code === 'UNEXPECTED_RESPONSE'))) {
            setSaveError({
              publishing: true,
              pendingPublication: pendingPublication ?? { form: submitted.form, uploads: submitted.uploads, slug },
              message: '可能已发布，请先核对结果，无需重复提交。',
            })
          } else {
            setSaveError(studioSaveFailure(error, {
              draft: !post || post.status === 'draft', publishing: mode === 'publish' && Boolean(post),
            }))
          }
        }
        return false
      }
    })()
    flight.current = task
    try {
      const saved = await task
      if (saved) retries.current = 0
      return saved
    } finally {
      flight.current = null
      if (mounted.current) setSaving(false)
    }
  }, [acknowledge, localDraft, onPostAssigned, pendingPublication, postType, remember, session, show])

  // 草稿暂时存不上时，隔 5、10、20、40、60 秒再试；作者接着打字也会重试，存上后从头计。
  useEffect(() => {
    if (!saveError?.retry || !online || model.conflict) return
    const timer = setTimeout(() => {
      retries.current += 1
      setSaveError((error) => (error === saveError ? null : error))
    }, Math.min(60_000, 5_000 * 2 ** retries.current))
    return () => clearTimeout(timer)
  }, [saveError, online, model.conflict])

  // 离开编辑页时，草稿里还没来得及自动保存的改动立即补存；已发布的文章只在作者点保存时上线。
  const saveRef = useRef(save)
  useEffect(() => { saveRef.current = save }, [save])
  useEffect(() => () => {
    const pending = current.current
    if (pending.conflict || (pending.post && pending.post.status !== 'draft')) return
    if (!hasStudioPostChanges(pending.post, pending.form, pending.uploads, { skipInvalidSlug: true })) return
    void saveRef.current('auto', undefined, { leaving: true })
  }, [])

  // 单独更新本机时间戳时，不重启 1.2 秒的服务器自动保存计时。
  useEffect(() => {
    if (pauseAutosave || loading || loadError || !online || !autoSaveable || saving || model.conflict) return
    if (saveError && saveError.code !== 'UNPUBLISHED') return
    if (model.post && model.post.status !== 'draft') return
    // 已上传照片尽早绑定到草稿，切后台或进入往返缓存时文章与随记草稿都立即尝试同步。
    return scheduleNoteAutosave(save, postType === 'note' && model.uploads.length ? 0 : AUTOSAVE_DELAY)
  }, [model.form, model.uploads, model.post, model.conflict, autoSaveable, loading, loadError, online,
    save, saveError, saving, postType, pauseAutosave])

  async function resolveConflict(keepLocal) {
    const previous = current.current
    const reviewed = previous.conflictServer
    const choosing = keepLocal !== undefined
    if (!previous.conflict || !previous.post || flight.current || readingConflict.current || !navigator.onLine) return false
    if (choosing && !reviewed) return false
    readingConflict.current = true
    setSaving(true)
    setSaveError(null)
    try {
      const { data: latestPost } = await getStudioPost(previous.post.id)
      if (!mounted.current) return false
      if (!choosing || reviewed.edit_version !== latestPost.edit_version || reviewed.created_at !== latestPost.created_at) {
        show({ ...current.current, conflictServer: latestPost })
        if (choosing) setSaveError({ message: '服务器版本再次更新，请核对两个版本后再选择。' })
        return false
      }
      const photos = keepLocal && postType === 'note' ? keepNotePhotos(current.current, latestPost) : null
      const next = keepLocal
        ? { ...current.current, ...photos, post: latestPost, conflict: false, conflictServer: null }
        : readyPost(latestPost, null, session.postType)
      remember(next)
      show(next)
      return true
    } catch (error) {
      if (mounted.current) {
        show({ ...current.current, conflictServer: null })
        setSaveError(error)
      }
      return false
    } finally {
      readingConflict.current = false
      if (mounted.current) setSaving(false)
    }
  }

  function retryLoad() {
    setRetryableLoad(false)
    setLoadError(null)
    setLoading(true)
    setLoadAttempt((attempt) => attempt + 1)
  }

  return {
    ...model,
    initialPosition: session.initialPosition,
    postType,
    loading,
    loadError,
    offlineCopy: retryableLoad && session.offline && ('occurred_at' in session.offline.data.form) === (postType === 'note')
      ? session.offline.data.form : null,
    retryLoad,
    online,
    saving,
    saveError: dirty && !localAvailable && isTransientSaveError(saveError)
      ? { ...saveError, message: '暂时连不上服务器，本机也未能保存。离开前请先复制正文。' }
      : saveError,
    localAvailable,
    flushOfflineDraft: localDraft.flush,
    retryOfflineDraft: writeCurrent,
    dirty,
    edit,
    addNoteImage,
    removeNoteImage,
    save,
    applyContinuation,
    replacePostFromServer,
    resolveConflict,
  }
}
