import { useEffect, useId, useRef, useState } from 'react'
import { studioSaveStatus } from '../data/studioSaveStatus.js'
import { StudioEditorMark } from './StudioEditorMark.jsx'

export function StudioSaveStatus({ studio, validation, busy, onSave, onDialog, onSettings, onVerify, uploads, onPhotos }) {
  const { label, compact, tone, action, detail } = studioSaveStatus(studio, validation, uploads)
  const [expanded, setExpanded] = useState(false)
  const trigger = useRef(null)
  const panel = useRef(null)
  const panelId = useId()
  const open = expanded && Boolean(detail)

  useEffect(() => {
    if (!open) {
      setExpanded(false)
      return
    }
    const outside = event => {
      if (!trigger.current?.contains(event.target) && !panel.current?.contains(event.target)) setExpanded(false)
    }
    const escape = event => {
      if (event.key !== 'Escape' || event.isComposing) return
      event.preventDefault()
      setExpanded(false)
      trigger.current?.focus({ preventScroll: true })
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [open])

  const interactive = detail || (action && (!busy || action === 'conflict' || action === 'photos'))
  const title = action === 'photos' ? '查看照片上传情况' : detail ? '查看保存情况' : action === 'conflict' ? '处理版本冲突'
    : action === 'revisions' ? '查看修订历史' : studio.post?.status === 'published' ? '保存修改' : '保存草稿'
  return <>
    <button
      ref={trigger}
      type="button"
      className={`studio-status-colophon${interactive ? ' is-interactive' : ''}`}
      data-tone={tone}
      aria-live="polite"
      aria-label={interactive ? `${label}，${title}` : label}
      aria-disabled={!interactive}
      tabIndex={interactive ? 0 : -1}
      aria-haspopup={action === 'conflict' || action === 'revisions' ? 'dialog' : undefined}
      aria-expanded={detail ? open : undefined}
      aria-controls={open ? panelId : undefined}
      title={interactive ? title : undefined}
      // 边写边存时焦点留在正文，手机键盘不收起。
      onMouseDown={action === 'save' ? event => event.preventDefault() : undefined}
      onClick={() => {
        if (!interactive) return
        if (detail) setExpanded(!open)
        else if (action === 'photos') onPhotos()
        else if (action === 'save') void onSave()
        else onDialog(action)
      }}
    >
      {tone === 'ok' && <StudioEditorMark name="check" size={14} />}
      <span className="studio-status-main">
        <span className="editor-status-wide">{label}</span>
        <span className="editor-status-compact">{compact}</span>
      </span>
    </button>
    {studio.postType === 'note' && <span className="ps-sr-only" role="status">{detail}</span>}
    {open && (
      <div ref={panel} id={panelId} className="editor-save-feedback" role="group" aria-label="保存情况">
        <p role="status">{detail}</p>
        {action && (
          <button type="button" className="lp-btn" disabled={busy}
            // WebKit 按下按钮会先聚焦外层 main，触发外部点击判断，导致重试按钮在 click 前消失。
            onMouseDown={event => event.preventDefault()}
            onClick={() => {
              setExpanded(false)
              trigger.current?.focus({ preventScroll: true })
              if (action === 'settings') onSettings()
              else if (action === 'verify') onVerify()
              else void onSave()
            }}>
            {action === 'settings' ? '打开发布设置' : action === 'verify' ? '核对结果' : '重试保存'}
          </button>
        )}
      </div>
    )}
  </>
}
