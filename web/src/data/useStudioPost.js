import { useCallback, useEffect, useRef, useState } from 'react'
import {
  createStudioDraft,
  getStudioPost,
  publishStudioPost,
  saveStudioPost,
  updateStudioMedia,
} from '../api/studio.js'
import {
  AUTOSAVE_DELAY, hasInvalidDraftSlug, hasStudioPostChanges, pendingImages, studioPostChanges, studioPostForm,
  studioSaveFailure,
} from './studioDraft.js'
import { readOfflineDraft, removeOfflineDraft, writeOfflineDraft } from './offlineStudioDraft.js'

function replacePostMedia(post, media) {
  if (!post) return post
  const bound = post.bound_media?.map((item) => item.id === media.id ? media : item)
  const cover = post.cover_media?.id === media.id ? media : post.cover_media
  return { ...post, bound_media: bound ?? post.bound_media, cover_media: cover }
}

function newSession(ownerId, postId, postType) {
  const storageId = postId ?? (postType === 'note' ? 'new-note' : null)
  const offline = readOfflineDraft(ownerId, storageId)
  const writer = crypto.randomUUID()
  return { ownerId, postId, postType, storageId, offline, writer, draftKey: offline?.data.draftKey || writer }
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

export function useStudioPost(ownerId, postId, onPostAssigned, postType = 'article') {
  // A newly assigned ID updates the URL without remounting the author’s editor.
  const [session] = useState(() => newSession(ownerId, postId, postType))
  const [model, setModel] = useState(() => readyPost(null, postId ? null : session.offline, postType))
  const current = useRef(model)
  const record = useRef(session.offline)
  const mounted = useRef(false)
  const flight = useRef(null)
  const readingConflict = useRef(false)
  const retries = useRef(0)
  const mediaSeq = useRef(0)
  const freshMedia = useRef(new Map())
  const [loadError, setLoadError] = useState(null)
  const [loading, setLoading] = useState(Boolean(postId))
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [online, setOnline] = useState(navigator.onLine)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState(null)
  const [localAvailable, setLocalAvailable] = useState(true)
  const dirty = hasStudioPostChanges(model.post, model.form, model.uploads)
  const autoSaveable = hasStudioPostChanges(model.post, model.form, model.uploads, { skipInvalidSlug: true })

  const mergeFreshMedia = useCallback((post, requestSeq) => {
    if (!post || !freshMedia.current.size) return post
    let next = post
    for (const { seq, media } of freshMedia.current.values()) {
      if (seq > requestSeq) next = replacePostMedia(next, media)
    }
    return next
  }, [])

  const show = useCallback((next) => {
    current.current = next
    if (mounted.current) setModel(next)
  }, [])

  const remember = useCallback((next, { settled = false } = {}) => {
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
    return stored?.data?.savedAt ?? null
  }, [session])

  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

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
      if (!controller.signal.aborted) setLoadError(error.status === 404 ? missing : error.message)
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false)
    })
    return () => controller.abort()
  }, [session, loadAttempt, remember, show])

  useEffect(() => {
    const disconnected = () => setOnline(false)
    const connected = () => {
      setOnline(true)
      setSaveError((error) => error?.code === 'NETWORK_ERROR' ? null : error)
    }
    window.addEventListener('offline', disconnected)
    window.addEventListener('online', connected)
    return () => {
      window.removeEventListener('offline', disconnected)
      window.removeEventListener('online', connected)
    }
  }, [])

  useEffect(() => {
    if (!dirty || localAvailable) return
    const warn = (event) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty, localAvailable])

  const edit = useCallback((fields, images = []) => {
    const previous = current.current
    const partial = typeof fields === 'function' ? fields(previous.form) : fields
    const next = { ...previous, form: { ...previous.form, ...partial }, uploads: [...previous.uploads, ...images] }
    const savedAt = remember(next)
    show({ ...next, localSavedAt: savedAt ?? previous.localSavedAt })
    if (!previous.conflict) setSaveError(null)
  }, [remember, show])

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
    if (!previous.conflict) setSaveError(null)
  }

  const acknowledge = useCallback((post, submitted, preservedFields = new Set(), requestSeq = mediaSeq.current) => {
    const previous = current.current
    const mergedPost = mergeFreshMedia(post, requestSeq)
    const form = studioPostForm(mergedPost, session.postType)
    for (const field of Object.keys(form)) {
      if (preservedFields.has(field) || previous.form[field] !== submitted.form[field]) form[field] = previous.form[field]
    }
    const next = {
      post: mergedPost,
      form,
      uploads: pendingImages(mergedPost, previous.uploads),
      recovered: false,
      conflict: false,
      conflictServer: null,
      localSavedAt: null,
    }
    const savedAt = remember(next, { settled: true })
    show({ ...next, localSavedAt: savedAt })
    if (!previous.post && mounted.current) onPostAssigned(mergedPost.id)
  }, [mergeFreshMedia, onPostAssigned, remember, session.postType, show])

  const updateMedia = useCallback(async (mediaId, fields) => {
    const { data } = await updateStudioMedia(mediaId, fields)
    if (!mounted.current) return null
    const seq = ++mediaSeq.current
    freshMedia.current.set(data.id, { seq, media: data })
    const previous = current.current
    const next = {
      ...previous,
      post: replacePostMedia(previous.post, data),
      uploads: previous.uploads.map((item) => item.id === data.id ? data : item),
    }
    remember(next)
    show(next)
    return data
  }, [remember, show])

  const syncPostFromServer = useCallback((serverPost) => {
    if (!serverPost || !mounted.current) return null
    const previous = current.current
    const mergedPost = mergeFreshMedia(serverPost, mediaSeq.current)
    const nextForm = previous.form.visibility === previous.post?.visibility
      ? { ...previous.form, visibility: mergedPost.visibility }
      : previous.form
    const next = { ...previous, post: mergedPost, form: nextForm }
    remember(next, { settled: true })
    show(next)
    return mergedPost
  }, [mergeFreshMedia, remember, show])

  const applyContinuation = useCallback((serverPost) => syncPostFromServer(serverPost), [syncPostFromServer])

  const replacePostFromServer = useCallback((serverPost) => {
    if (!serverPost || !mounted.current) return null
    const mergedPost = mergeFreshMedia(serverPost, mediaSeq.current)
    const next = readyPost(mergedPost, null, session.postType)
    remember(next, { settled: true })
    show(next)
    setSaveError(null)
    return mergedPost
  }, [mergeFreshMedia, remember, session.postType, show])

  const save = useCallback(async (mode = 'auto', slug, options = {}) => {
    if (flight.current) {
      if (mode === 'auto') return false
      await flight.current
    }
    const submitted = current.current
    if ((!mounted.current && !options.leaving) || submitted.conflict || flight.current) return false
    const draft = !submitted.post || submitted.post.status === 'draft'
    if (!navigator.onLine) {
      setSaveError(studioSaveFailure(null, { draft, publishing: mode === 'publish', offline: true }))
      return false
    }

    const skipInvalidSlug = mode === 'auto'
    const preserved = skipInvalidSlug && hasInvalidDraftSlug(submitted.form) ? new Set(['slug']) : new Set()
    const changes = studioPostChanges(submitted.post, submitted.form, submitted.uploads, { skipInvalidSlug })
    if (mode !== 'publish' && !Object.keys(changes).length) return true
    const requestSeq = mediaSeq.current
    setSaving(true)
    setSaveError(null)
    const task = (async () => {
      let post = submitted.post
      try {
        if (!post) {
          const { data, meta } = await createStudioDraft(session.draftKey, changes, session.postType)
          post = data
          if (meta?.replayed && hasStudioPostChanges(post, submitted.form, submitted.uploads, { skipInvalidSlug })) {
            const latestPost = mergeFreshMedia(post, requestSeq)
            const next = { ...current.current, post: latestPost, conflict: true, conflictServer: latestPost }
            remember(next)
            show(next)
            if (mounted.current) onPostAssigned(post.id)
            return false
          }
          acknowledge(post, submitted, preserved, requestSeq)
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
        acknowledge(data, submitted, preserved, requestSeq)
        return true
      } catch (error) {
        if (post && (error.code === 'EDIT_CONFLICT' || error.code === 'AUTOSAVE_NOT_ALLOWED')) {
          // If a request committed before its response was lost, the server may already have this exact draft.
          let latestServer = null
          try {
            const checkSeq = mediaSeq.current
            const { data } = await getStudioPost(post.id)
            latestServer = mergeFreshMedia(data, checkSeq)
            const desired = mode === 'publish' && slug !== undefined ? { ...submitted.form, slug } : submitted.form
            if (!hasStudioPostChanges(data, desired, submitted.uploads, { skipInvalidSlug }) && (mode !== 'publish' || data.status === 'published')) {
              acknowledge(data, submitted, preserved, checkSeq)
              return true
            }
          } catch { /* Keep the local copy and let the author retry loading the server version. */ }
          show({ ...current.current, conflict: true, conflictServer: latestServer })
        } else if (mounted.current) {
          setSaveError(studioSaveFailure(error, { draft: !post || post.status === 'draft', publishing: mode === 'publish' }))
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
  }, [acknowledge, mergeFreshMedia, onPostAssigned, remember, session, show])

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

  useEffect(() => {
    if (loading || loadError || !online || !autoSaveable || saving || saveError || model.conflict) return
    if (model.post && model.post.status !== 'draft') return
    const timer = setTimeout(() => { void save() }, AUTOSAVE_DELAY)
    return () => clearTimeout(timer)
  }, [model, autoSaveable, loading, loadError, online, save, saveError, saving])

  async function resolveConflict(keepLocal) {
    const previous = current.current
    const reviewed = previous.conflictServer
    const choosing = keepLocal !== undefined
    if (!previous.conflict || !previous.post || flight.current || readingConflict.current || !navigator.onLine) return false
    if (choosing && !reviewed) return false
    const requestSeq = mediaSeq.current
    readingConflict.current = true
    setSaving(true)
    setSaveError(null)
    try {
      const { data } = await getStudioPost(previous.post.id)
      if (!mounted.current) return false
      const latestPost = mergeFreshMedia(data, requestSeq)
      if (!choosing || reviewed.edit_version !== latestPost.edit_version || reviewed.created_at !== latestPost.created_at) {
        show({ ...current.current, conflictServer: latestPost })
        if (choosing) setSaveError({ message: '服务器版本再次更新，请核对两个版本后再选择。' })
        return false
      }
      const next = keepLocal
        ? { ...current.current, post: latestPost, conflict: false, conflictServer: null }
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
    setLoadError(null)
    setLoading(true)
    setLoadAttempt((attempt) => attempt + 1)
  }

  return {
    ...model,
    loading,
    loadError,
    retryLoad,
    online,
    saving,
    saveError,
    localAvailable,
    dirty,
    edit,
    removeNoteImage,
    save,
    updateMedia,
    applyContinuation,
    replacePostFromServer,
    resolveConflict,
  }
}
