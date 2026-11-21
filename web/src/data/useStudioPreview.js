import { useEffect, useState } from 'react'
import { previewStudioMarkdown } from '../api/studio.js'

export function useStudioPreview(form, savedPost, online) {
  const [result, setResult] = useState(null)
  const { body, content_format: format } = form
  const serverHtml = savedPost?.content_format === 'markdown' ? savedPost.rendered_html : undefined
  const ready = body === savedPost?.body && serverHtml !== undefined
  const needsRender = format === 'markdown' && Boolean(body.trim()) && !ready

  useEffect(() => {
    if (!needsRender || !online) return
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const { data } = await previewStudioMarkdown(body, controller.signal)
        if (!controller.signal.aborted) setResult({ body, html: data.rendered_html })
      } catch (error) {
        if (!controller.signal.aborted) setResult((previous) => ({ body, html: previous?.html, error }))
      }
    }, 350)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [body, needsRender, online])

  if (!needsRender) return { html: ready ? serverHtml : '' }
  const html = result?.html ?? serverHtml ?? ''
  if (!online) return { html, message: '联网后会更新预览。' }
  if (result?.body === body) return { html, message: result.error?.message }
  return { html }
}
