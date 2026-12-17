import { useCallback, useRef, useState } from 'react'
import { openStudioFileInTab, saveStudioFile } from './studioFiles.js'

/** 下载附件或在新标签打开。进行中和失败都写进 notice，由所在的界面说给作者听（D-194）。 */
export function useStudioFiles() {
  const [notice, setNotice] = useState(null)
  const running = useRef(new Set())

  const openFile = useCallback(async (file, { newTab = false } = {}) => {
    if (running.current.has(file.path)) return
    running.current.add(file.path)
    const busy = { tone: 'busy', message: `正在${newTab ? '打开' : '下载'}「${file.filename}」…` }
    setNotice(busy)
    try {
      await (newTab ? openStudioFileInTab(file) : saveStudioFile(file))
      setNotice((current) => (current === busy ? null : current))
    } catch (error) {
      setNotice({
        tone: 'error',
        message: `「${file.filename}」没有${newTab ? '打开' : '下载成功'}：${error.message || '请稍后重试。'}`,
      })
    } finally {
      running.current.delete(file.path)
    }
  }, [])

  const dismiss = useCallback(() => setNotice(null), [])

  return { notice, openFile, dismiss }
}
