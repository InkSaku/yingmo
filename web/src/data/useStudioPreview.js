import { useEffect, useLayoutEffect, useMemo, useState } from 'react'
import { previewStudioMarkdown } from '../api/studio.js'

export function useStudioPreview(form, savedPost, online, enabled) {
  const [result, setResult] = useState(null)
  const [lastPreview, setLastPreview] = useState(null)
  const [attempt, setAttempt] = useState(0)
  const { body, content_format: format } = form
  const hasMarkdown = enabled && format === 'markdown' && Boolean(body.trim())
  const serverHtml = savedPost?.content_format === 'markdown' ? savedPost.rendered_html : undefined
  const savedHtml = body === savedPost?.body ? serverHtml : undefined
  const cachedHtml = lastPreview?.body === body ? lastPreview.html : undefined
  const knownHtml = savedHtml ?? cachedHtml
  const needsRender = hasMarkdown && knownHtml === undefined
  const request = useMemo(() => (needsRender && online ? { body, attempt } : null),
    [body, needsRender, online, attempt])
  const currentResult = request && result?.request === request ? result : null
  const currentHtml = knownHtml ?? currentResult?.html

  useLayoutEffect(() => {
    if (!hasMarkdown) setLastPreview(null)
    else if (currentHtml !== undefined) {
      // Retain the preview that actually appeared, including HTML from an autosave.
      setLastPreview((previous) => (previous?.body === body && previous.html === currentHtml
        ? previous : { body, html: currentHtml }))
    }
  }, [body, currentHtml, hasMarkdown])

  useEffect(() => {
    if (!request) return undefined
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const { data } = await previewStudioMarkdown(request.body, controller.signal)
        if (!controller.signal.aborted) setResult({ request, html: data.rendered_html })
      } catch (error) {
        if (!controller.signal.aborted) setResult({ request, error })
      }
    }, 350)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [request])

  if (!hasMarkdown) return { html: '' }
  if (currentHtml !== undefined) return { html: currentHtml, isCurrent: true }
  const html = lastPreview?.html ?? serverHtml ?? ''
  if (!online) return { html, message: html ? '已离线，当前显示上一次预览。' : '联网后才能预览。' }
  if (currentResult?.error) {
    return {
      html,
      message: currentResult.error.message || '预览没生成出来。',
      retry: () => setAttempt((value) => value + 1),
    }
  }
  return { html, pending: true, message: '正在生成预览…' }
}
