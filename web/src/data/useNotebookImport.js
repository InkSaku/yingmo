import { useCallback, useEffect, useRef, useState } from 'react'
import { uploadStudioImage } from '../api/studio.js'
import { MAX_NOTEBOOK_BODY_BYTES, MAX_NOTEBOOK_BYTES } from './notebookFile.js'

function appendMarkdown(existing, incoming) {
  const head = String(existing || '').replace(/\s+$/, '')
  return head ? `${head}\n\n${incoming}` : incoming
}

// “62 张图片没传上去，已在正文中标注：操作太频繁，请稍后再试”。原因不止一种时分别写张数。
function describeFailures(failures) {
  if (!failures.length) return ''
  const reasons = new Map()
  for (const { reason } of failures) {
    const text = reason.replace(/。$/, '')
    reasons.set(text, (reasons.get(text) || 0) + 1)
  }
  const detail = [...reasons].map(([reason, count]) => (reasons.size > 1 ? `${reason}（${count} 张）` : reason)).join('、')
  return `${failures.length} 张图片没传上去，已在正文中标注：${detail}`
}

export function useNotebookImport({ form, edit }) {
  const active = useRef(null)
  const formRef = useRef(form)
  const [progress, setProgress] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  // 还能补传的图片，连同它们来自哪个文件；关掉提示就放弃。
  const [pending, setPending] = useState(null)

  useEffect(() => {
    formRef.current = form
  }, [form])

  useEffect(() => () => {
    active.current?.abort()
    active.current = null
  }, [])

  const cancel = useCallback(() => {
    active.current?.abort()
  }, [])

  const importFile = useCallback(async (file) => {
    if (!file || active.current) return false
    const controller = new AbortController()
    active.current = controller
    const isCurrent = () => active.current === controller
    setError('')
    setNotice('')
    setPending(null)

    try {
      if (file.size > MAX_NOTEBOOK_BYTES) {
        setError('Notebook 文件超过 40 MB，暂时无法导入。可以先清除部分运行结果再试。')
        return false
      }

      setProgress({ stage: '正在读取 Notebook…', fileName: file.name, current: 0, total: 0 })
      const [source, { convertNotebook, fillNotebookImages, uploadNotebookImages }] = await Promise.all([
        file.text(),
        import('./notebookImport.js'),
      ])
      if (!isCurrent() || controller.signal.aborted) {
        if (isCurrent()) setNotice(`已取消导入「${file.name}」。`)
        return false
      }

      let converted
      try {
        converted = convertNotebook(source, {
          fileName: file.name,
          liftTitle: !formRef.current.title.trim(),
          existingBody: formRef.current.body,
        })
      } catch (convertError) {
        if (isCurrent()) setError(`无法导入「${file.name}」：${convertError.message}`)
        return false
      }

      if (!converted.markdown.trim()) {
        if (isCurrent()) setError(`「${file.name}」里没有可导入的内容。`)
        return false
      }

      const { images } = converted
      const prospective = fillNotebookImages(converted.markdown, images, new Map(), file.name)
      if (new Blob([appendMarkdown(formRef.current.body, prospective)]).size > MAX_NOTEBOOK_BODY_BYTES) {
        if (isCurrent()) setError('导入后的正文超过 16 MB，请拆分 Notebook 或导入到另一篇文章。')
        return false
      }

      if (images.length && !navigator.onLine) {
        if (isCurrent()) setError(`当前处于离线状态，无法上传 Notebook 中的 ${images.length} 张图片；联网后再导入。`)
        return false
      }

      const { media, failures } = await uploadNotebookImages(images, {
        upload: uploadStudioImage,
        signal: controller.signal,
        onProgress: (current) => {
          if (isCurrent()) setProgress({ stage: '正在导入 Notebook 图片', fileName: file.name, current, total: images.length })
        },
      })

      if (!isCurrent()) return false
      if (controller.signal.aborted) {
        setNotice(`已取消导入「${file.name}」。`)
        return false
      }

      const markdown = fillNotebookImages(converted.markdown, images, media, file.name)
      let hadExistingBody = false
      let liftedTitle = false
      edit((latest) => {
        hadExistingBody = Boolean(latest.body.trim())
        const nextFields = {
          body: appendMarkdown(latest.body, markdown),
          content_format: 'markdown',
        }
        if (converted.title && !latest.title.trim()) {
          nextFields.title = converted.title
          liftedTitle = true
        }
        return nextFields
      }, [...media.values()])

      const retryable = failures.filter((failure) => failure.retryable).map((failure) => failure.image)
      if (retryable.length) setPending({ fileName: file.name, images: retryable })
      const summary = `已将「${file.name}」${hadExistingBody ? '接在正文末尾' : '导入正文'}：${[
        `${converted.stats.cells} 个单元格`,
        media.size ? `${media.size} 张图片` : '',
      ].filter(Boolean).join('、')}`
      const notes = [
        liftedTitle ? '已用笔记标题填写文章标题' : '',
        describeFailures(failures),
        converted.stats.localImages ? `${converted.stats.localImages} 处图片的原文件读不到，已在正文中标注，可手动补传` : '',
        converted.stats.remoteImages ? `${converted.stats.remoteImages} 处网络图片未导入，正文里改成了文字或链接` : '',
        converted.stats.truncatedOutputs ? `${converted.stats.truncatedOutputs} 段过长的运行结果只保留了头尾` : '',
        converted.stats.hiddenParts ? `${converted.stats.hiddenParts} 处在 Jupyter 中折叠的代码或输出未导入` : '',
        converted.stats.skippedOutputs ? `${converted.stats.skippedOutputs} 项只能在 Jupyter 中交互显示的输出未导入` : '',
      ].filter(Boolean).join('；')
      setNotice(`${summary}。${notes ? `${notes}。` : ''}`)
      return true
    } finally {
      if (active.current === controller) {
        active.current = null
        setProgress(null)
      }
    }
  }, [edit])

  const retry = useCallback(async () => {
    if (!pending || active.current) return
    const controller = new AbortController()
    active.current = controller
    const isCurrent = () => active.current === controller
    const { fileName } = pending
    setNotice('')
    try {
      const { missingNotebookImages, refillNotebookImages, uploadNotebookImages } = await import('./notebookImport.js')
      const images = missingNotebookImages(formRef.current.body, pending.images, fileName)
      if (!images.length) {
        setPending(null)
        setNotice('正文里已经没有等着补传的图片。')
        return
      }
      const { media, failures } = await uploadNotebookImages(images, {
        upload: uploadStudioImage,
        signal: controller.signal,
        onProgress: (current) => {
          if (isCurrent()) setProgress({ stage: '正在补传 Notebook 图片', fileName, current, total: images.length })
        },
      })
      if (!isCurrent()) return
      // 中途取消时，已经传上去的照样补进正文。
      if (media.size) edit((latest) => ({ body: refillNotebookImages(latest.body, media, fileName) }), [...media.values()])
      const left = images.filter((image) => !media.has(image) && !failures.some((failure) => failure.image === image && !failure.retryable))
      setPending(left.length ? { fileName, images: left } : null)
      const cancelled = images.length - media.size - failures.length
      setNotice(`${[
        media.size ? `补上了 ${media.size} 张图片` : '',
        describeFailures(failures),
        cancelled ? `已停止，还有 ${cancelled} 张没补` : '',
      ].filter(Boolean).join('；')}。`)
    } catch {
      if (isCurrent()) setNotice('补传没有完成，请再试一次。')
    } finally {
      if (active.current === controller) {
        active.current = null
        setProgress(null)
      }
    }
  }, [edit, pending])

  return {
    importFile,
    retry: pending ? retry : null,
    cancel,
    progress,
    error,
    notice,
    clearMessages: useCallback(() => {
      setError('')
      setNotice('')
      setPending(null)
    }, []),
  }
}
