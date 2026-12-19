import { useEffect, useEffectEvent } from 'react'
import { studioNoticeProgress } from '../data/studioNotice.js'
import { StudioEditorMark } from './StudioEditorMark.jsx'

const BRIEF = 5000

/**
 * 后台底部的一句轻提示（暖纸薄签，更新 D-194）。放在 .studio-undo 里，滚到哪儿都看得见。
 * 不带 tone 的是办成了的结果，带细对勾并在几秒后自己收起；busy 带呼吸光标与底沿进度墨线，留到结束；
 * error、note、undo 留到作者处理或关掉。
 */
export function StudioNotice({ notice, action = '关闭', onClose, onRetry }) {
  const { tone, message } = notice
  const close = useEffectEvent(() => onClose?.())
  const progress = studioNoticeProgress(notice)
  const isDone = !tone

  useEffect(() => {
    if (notice.tone) return undefined
    const timer = setTimeout(() => close(), BRIEF)
    return () => clearTimeout(timer)
  }, [notice])

  return (
    <div
      className="studio-undo-row"
      data-tone={tone || 'done'}
      role={tone === 'error' ? 'alert' : 'status'}
    >
      {progress.busy && (
        <span className="studio-notice-lead" aria-hidden="true">
          <span className="studio-notice-caret" />
        </span>
      )}
      {isDone && (
        <span className="studio-notice-lead" aria-hidden="true">
          <StudioEditorMark name="check" size={13} />
        </span>
      )}
      <span className="studio-notice-msg">{message}</span>
      {progress.count && (
        <span className="studio-notice-count">
          {progress.count.current}
          <span className="studio-notice-slash" aria-hidden="true">/</span>
          {progress.count.total}
        </span>
      )}
      {progress.percent !== null && (
        <span className="studio-notice-count" aria-hidden="true">{progress.percent}%</span>
      )}
      {(onRetry || onClose) && (
        <span className="studio-notice-actions">
          {onRetry && <button type="button" className="lp-btn" onClick={onRetry}>重试</button>}
          {onClose && <button type="button" className="lp-btn" onClick={onClose}>{action}</button>}
        </span>
      )}
      {progress.busy && (
        <span className="studio-notice-track" aria-hidden="true">
          <span
            className={`studio-notice-fill${progress.determinate ? ' is-det' : ' is-indet'}`}
            style={progress.determinate ? { transform: `scaleX(${progress.scale})` } : undefined}
          />
        </span>
      )}
    </div>
  )
}
