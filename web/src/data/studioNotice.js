/** 计算后台轻提示条（暖纸薄签）的进度条与读数。 */
export function studioNoticeProgress(notice) {
  if (!notice || notice.tone !== 'busy') {
    return { busy: false, determinate: false, scale: null, count: null, percent: null }
  }
  const { current, total, ratio } = notice
  const hasCount = Number.isInteger(total) && total > 1 && Number.isInteger(current) && current >= 1
  const hasRatio = typeof ratio === 'number' && Number.isFinite(ratio)
  const clampedRatio = hasRatio ? Math.min(1, Math.max(0, ratio)) : null

  if (hasCount) {
    const safeCurrent = Math.min(total, current)
    const step = clampedRatio ?? 0.45
    const scale = Math.min(0.98, Math.max(0.06, ((safeCurrent - 1) + step) / total))
    return {
      busy: true,
      determinate: true,
      scale,
      count: {
        current: String(safeCurrent).padStart(2, '0'),
        total: String(total).padStart(2, '0'),
      },
      percent: null,
    }
  }

  if (clampedRatio !== null) {
    const scale = Math.min(0.97, Math.max(0.04, clampedRatio))
    return {
      busy: true,
      determinate: true,
      scale,
      count: null,
      percent: Math.min(99, Math.max(1, Math.round(scale * 100))),
    }
  }

  return { busy: true, determinate: false, scale: null, count: null, percent: null }
}
