import { useCallback, useEffect, useRef, useState } from 'react'
import { uploadStudioImage } from '../api/studio.js'
import { MAX_NOTEBOOK_BODY_BYTES, MAX_NOTEBOOK_BYTES } from './notebookFile.js'

function appendMarkdown(existing, incoming) {
  const head = String(existing || '').replace(/\s+$/, '')
  return head ? `${head}\n\n${incoming}` : incoming
}

export function useNotebookImport({ form, edit }) {
  const active = useRef(null)
  const formRef = useRef(form)
  const [progress, setProgress] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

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

    try {
      if (file.size > MAX_NOTEBOOK_BYTES) {
        setError('Notebook 文件超过 40 MB，暂时无法导入。可以先清除部分运行结果再试。')
        return false
      }

      setProgress({ stage: '正在读取 Notebook…', fileName: file.name, current: 0, total: 0 })
      const [source, { convertNotebook, fillNotebookImages, notebookImageFile }] = await Promise.all([
        file.text(),
        import('./notebookImport.js'),
      ])
      if (!isCurrent() || controller.signal.aborted) {
        if (isCurrent()) setNotice(`已取消导入「${file.name}」。`)
        return false
      }

      let converted
      try {
        converted = convertNotebook(source, { fileName: file.name, liftTitle: !formRef.current.title.trim() })
      } catch (convertError) {
        if (isCurrent()) setError(`无法导入「${file.name}」：${convertError.message}`)
        return false
      }

      if (!converted.markdown.trim()) {
        if (isCurrent()) setError(`「${file.name}」里没有可导入的内容。`)
        return false
      }

      const { images } = converted
      const prospective = fillNotebookImages(converted.markdown, images, images.map(() => 2147483647))
      if (new Blob([appendMarkdown(formRef.current.body, prospective)]).size > MAX_NOTEBOOK_BODY_BYTES) {
        if (isCurrent()) setError('导入后的正文超过 16 MB，请拆分 Notebook 或导入到另一篇文章。')
        return false
      }

      if (images.length && !navigator.onLine) {
        if (isCurrent()) setError(`当前处于离线状态，无法上传 Notebook 中的 ${images.length} 张图片；联网后再导入。`)
        return false
      }

      const mediaIds = []
      const uploadedMedia = []
      for (let index = 0; index < images.length; index += 1) {
        if (!isCurrent() || controller.signal.aborted) break
        setProgress({
          stage: '正在导入 Notebook 图片',
          fileName: file.name,
          current: index + 1,
          total: images.length,
        })
        try {
          const imageFile = await notebookImageFile(images[index])
          if (!isCurrent() || controller.signal.aborted) break
          const { data } = await uploadStudioImage(imageFile, controller.signal)
          mediaIds[index] = data?.id || null
          if (data) uploadedMedia.push(data)
        } catch {
          if (controller.signal.aborted) break
          mediaIds[index] = null
        }
      }

      if (!isCurrent()) return false
      if (controller.signal.aborted) {
        setNotice(`已取消导入「${file.name}」。`)
        return false
      }

      const markdown = fillNotebookImages(converted.markdown, images, mediaIds)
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
      }, uploadedMedia)

      const imported = uploadedMedia.length
      const failed = images.length - imported
      const summary = `已将「${file.name}」${hadExistingBody ? '接在正文末尾' : '导入正文'}：${[
        `${converted.stats.cells} 个单元格`,
        imported ? `${imported} 张图片` : '',
      ].filter(Boolean).join('、')}`
      const notes = [
        liftedTitle ? '已用笔记标题填写文章标题' : '',
        failed ? `${failed} 张图片未能导入，已在正文中标注` : '',
        converted.stats.localImages ? `${converted.stats.localImages} 张引用本机文件的图片无法读取，已在正文中标注，可手动补传` : '',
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

  return {
    importFile,
    cancel,
    progress,
    error,
    notice,
    clearMessages: useCallback(() => {
      setError('')
      setNotice('')
    }, []),
  }
}
