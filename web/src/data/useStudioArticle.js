import { useCallback, useEffect, useRef, useState } from 'react'
import { createStudioDraft, getStudioPost, publishStudioPost, saveStudioPost } from '../api/studio.js'
import { articleChanges, articleForm, AUTOSAVE_DELAY, hasArticleChanges, pendingImages } from './studioDraft.js'
import { readOfflineDraft, removeOfflineDraft, writeOfflineDraft } from './offlineStudioDraft.js'

function newSession(ownerId, postId) {
  const offline = readOfflineDraft(ownerId, postId)
  const writer = crypto.randomUUID()
  return { ownerId, postId, offline, writer, draftKey: offline?.data.draftKey || writer }
}

function readyArticle(post, offline) {
  const local = offline?.data
  const recovered = Boolean(local && hasArticleChanges(post, local.form, local.uploads))
  return {
    post,
    form: recovered ? local.form : articleForm(post),
    uploads: recovered ? pendingImages(post, local.uploads) : [],
    recovered,
    conflict: Boolean(recovered && post && (local.baseVersion !== post.edit_version || local.createdAt !== post.created_at)),
  }
}

export function useStudioArticle(ownerId, postId, onPostAssigned) {
  // A newly assigned ID updates the URL without remounting the author’s editor.
  const [session] = useState(() => newSession(ownerId, postId))
  const [model, setModel] = useState(() => readyArticle(null, postId ? null : session.offline))
  const current = useRef(model)
  const record = useRef(session.offline)
  const mounted = useRef(false)
  const flight = useRef(null)
  const [loadError, setLoadError] = useState(null)
  const [loading, setLoading] = useState(Boolean(postId))
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [online, setOnline] = useState(navigator.onLine)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState(null)
  const [localAvailable, setLocalAvailable] = useState(true)
  const dirty = hasArticleChanges(model.post, model.form, model.uploads)

  const show = useCallback((next) => {
    current.current = next
    if (mounted.current) setModel(next)
  }, [])

  const remember = useCallback((next, { settled = false } = {}) => {
    if ((settled || !flight.current) && !hasArticleChanges(next.post, next.form, next.uploads)) {
      removeOfflineDraft(record.current)
      record.current = null
      if (mounted.current) setLocalAvailable(true)
      return
    }
    // Preserve the original base of a conflict until the author chooses a version.
    const base = next.conflict ? record.current?.data : null
    const previous = record.current
    const stored = writeOfflineDraft(session.ownerId, next.post?.id ?? session.postId, session.writer, {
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
  }, [session])

  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  useEffect(() => {
    if (!session.postId) return
    const controller = new AbortController()
    getStudioPost(session.postId, controller.signal).then(({ data }) => {
      if (controller.signal.aborted) return
      if (data.post_type !== 'article') {
        setLoadError('找不到这篇文章。')
        return
      }
      const next = readyArticle(data, record.current)
      if (!next.recovered) remember(next)
      show(next)
    }).catch((error) => {
      if (!controller.signal.aborted) setLoadError(error.status === 404 ? '找不到这篇文章。' : error.message)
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
    remember(next)
    show(next)
    if (!previous.conflict) setSaveError(null)
  }, [remember, show])

  const acknowledge = useCallback((post, submitted) => {
    const previous = current.current
    const form = articleForm(post)
    for (const field of Object.keys(form)) {
      if (previous.form[field] !== submitted.form[field]) form[field] = previous.form[field]
    }
    const next = { post, form, uploads: pendingImages(post, previous.uploads), recovered: false, conflict: false }
    remember(next, { settled: true })
    show(next)
    if (!previous.post && mounted.current) onPostAssigned(post.id)
  }, [onPostAssigned, remember, show])

  const save = useCallback(async (mode = 'auto', slug) => {
    if (flight.current) {
      if (mode === 'auto') return false
      await flight.current
    }
    const submitted = current.current
    if (!mounted.current || submitted.conflict || flight.current) return false
    if (!navigator.onLine) {
      setSaveError({ code: 'NETWORK_ERROR', message: '恢复网络后可以继续保存。' })
      return false
    }

    const changes = articleChanges(submitted.post, submitted.form, submitted.uploads)
    if (mode !== 'publish' && !Object.keys(changes).length) return true
    setSaving(true)
    setSaveError(null)
    const task = (async () => {
      let post = submitted.post
      try {
        if (!post) {
          const { data, meta } = await createStudioDraft(session.draftKey, changes)
          post = data
          if (meta?.replayed && hasArticleChanges(post, submitted.form, submitted.uploads)) {
            const next = { ...current.current, post, conflict: true }
            remember(next)
            show(next)
            if (mounted.current) onPostAssigned(post.id)
            return false
          }
          acknowledge(post, submitted)
          if (mode !== 'publish') return true
        }

        const fields = { ...articleChanges(post, submitted.form, submitted.uploads), expected_version: post.edit_version }
        const { data } = mode === 'publish'
          ? await publishStudioPost(post.id, { ...fields, slug })
          : await saveStudioPost(post.id, fields, post.status === 'draft')
        acknowledge(data, submitted)
        return true
      } catch (error) {
        if (post && (error.code === 'EDIT_CONFLICT' || error.code === 'AUTOSAVE_NOT_ALLOWED')) {
          // If a request committed before its response was lost, the server may already have this exact draft.
          try {
            const { data } = await getStudioPost(post.id)
            const desired = mode === 'publish' ? { ...submitted.form, slug } : submitted.form
            if (!hasArticleChanges(data, desired, submitted.uploads) && (mode !== 'publish' || data.status === 'published')) {
              acknowledge(data, submitted)
              return true
            }
          } catch { /* Keep the local copy and let the author retry loading the server version. */ }
          show({ ...current.current, conflict: true })
        } else if (mounted.current) setSaveError(error)
        return false
      }
    })()
    flight.current = task
    try {
      return await task
    } finally {
      flight.current = null
      if (mounted.current) setSaving(false)
    }
  }, [acknowledge, onPostAssigned, remember, session, show])

  useEffect(() => {
    if (loading || loadError || !online || !dirty || saving || saveError || model.conflict) return
    if (model.post && model.post.status !== 'draft') return
    const timer = setTimeout(() => { void save() }, AUTOSAVE_DELAY)
    return () => clearTimeout(timer)
  }, [model, dirty, loading, loadError, online, save, saveError, saving])

  async function resolveConflict(keepLocal) {
    const previous = current.current
    if (!previous.post || flight.current || saving) return false
    setSaving(true)
    setSaveError(null)
    try {
      const { data } = await getStudioPost(previous.post.id)
      if (!mounted.current) return false
      const next = keepLocal
        ? { ...current.current, post: data, conflict: false }
        : readyArticle(data, null)
      remember(next)
      show(next)
      return true
    } catch (error) {
      if (mounted.current) setSaveError(error)
      return false
    } finally {
      if (mounted.current) setSaving(false)
    }
  }

  function retryLoad() {
    setLoadError(null)
    setLoading(true)
    setLoadAttempt((attempt) => attempt + 1)
  }

  return { ...model, loading, loadError, retryLoad, online, saving, saveError, localAvailable, dirty, edit, save, resolveConflict }
}
