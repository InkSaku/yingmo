import { useEffect, useEffectEvent } from 'react'

const BRIEF = 5000

/**
 * 后台底部的一句提示（D-194）。放在 .studio-undo 里，滚到哪儿都看得见。
 * 不带 tone 的是办成了的结果，几秒后自己收起；busy、note、error 留到事情结束或作者关掉。
 */
export function StudioNotice({ notice, action = '关闭', onClose, onRetry }) {
  const { tone, message } = notice
  const close = useEffectEvent(() => onClose())

  useEffect(() => {
    if (notice.tone) return undefined
    const timer = setTimeout(() => close(), BRIEF)
    return () => clearTimeout(timer)
  }, [notice])

  return (
    <div className="studio-undo-row" data-tone={tone} role={tone === 'error' ? 'alert' : 'status'}>
      <span>{message}</span>
      {onRetry && <button type="button" className="lp-btn" onClick={onRetry}>重试</button>}
      {onClose && <button type="button" className="lp-btn" onClick={onClose}>{action}</button>}
    </div>
  )
}
