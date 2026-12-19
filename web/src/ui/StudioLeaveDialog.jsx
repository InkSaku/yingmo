import { useCallback, useLayoutEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { warnBeforeLeaving } from '../app/leaveGuard.js'
import { isPlainLinkClick } from '../app/readingPosition.js'
import { copyText } from '../content/copyText.js'
import { Dialog } from './ExtraControls.jsx'
import { StudioEditorMark } from './StudioEditorMark.jsx'

const unsaved = '本机未能保存最新修改，离开可能会丢失内容。'

// 包括在 160ms 合并写入之前立刻返回的情况。后退时也需要当场检查写入结果。
export function useEditorLeave({ dirty, localAvailable, flushOfflineDraft }, returnToList, pending = '') {
  const [leaving, setLeaving] = useState(false)
  const warning = useCallback(() => {
    const failed = dirty && (!flushOfflineDraft() || !localAvailable)
    return (failed ? unsaved : '') + pending
  }, [dirty, localAvailable, flushOfflineDraft, pending])

  useLayoutEffect(() => {
    if (dirty || pending) return warnBeforeLeaving(warning)
  }, [dirty, pending, warning])

  function onBack(event) {
    if (!isPlainLinkClick(event)) return
    if (!warning()) return returnToList(event)
    event.preventDefault()
    setLeaving(true)
  }

  return { onBack, leaving: leaving && { pending }, stay: () => setLeaving(false) }
}

export function StudioLeaveDialog({ studio, leaving, path, onStay }) {
  const navigate = useNavigate()
  const [feedback, setFeedback] = useState('')
  const failed = studio.dirty && !studio.localAvailable
  const message = (failed ? unsaved : '') + leaving.pending
  async function copy() {
    try {
      await copyText(studio.form.body)
      setFeedback('正文已复制。')
    } catch {
      setFeedback('请返回编辑器，选中正文手动复制。')
    }
  }

  return (
    <Dialog open title={message ? '确定离开编辑器？' : '可以返回列表了'} onClose={onStay}
      closeIcon={<StudioEditorMark name="close" />} className="studio-dialog note-leave-dialog">
      {message && <p className="studio-dialog-copy">{message}</p>}
      {feedback && <p role="status">{feedback}</p>}
      <div className="studio-dialog-actions">
        {failed && <>
          {studio.form.body && <button type="button" className="lp-btn" onClick={copy}>复制正文</button>}
          <button type="button" className="lp-btn" onClick={() =>
            setFeedback(studio.retryOfflineDraft() ? '已存到本机。' : '本机仍无法保存，请先备份。')}>重试存到本机</button>
        </>}
        <button type="button" className="lp-btn" onClick={() => navigate(path, { replace: true })}>
          {message ? '仍然离开' : '返回列表'}
        </button>
        <button type="button" className="lp-cta" onClick={onStay}>继续编辑</button>
      </div>
    </Dialog>
  )
}
