// 仅在草稿已符合自动保存条件时调用。后台可能冻结计时器，也可能在上一次保存完成后才有空补存。
export function scheduleNoteAutosave(save, delay, page = window) {
  const { document } = page
  if (document.visibilityState === 'hidden') {
    void save()
    return
  }
  const timer = setTimeout(flush, delay)
  function cancel() {
    clearTimeout(timer)
    document.removeEventListener('visibilitychange', onVisibility)
    page.removeEventListener('pagehide', onPageHide)
  }
  function flush() {
    cancel()
    void save()
  }
  function onVisibility() {
    if (document.visibilityState === 'hidden') flush()
  }
  function onPageHide(event) {
    // 刷新、关页时浏览器可能直接中断新请求。本机稿已逐次写入，重开后再同步。
    if (event.persisted) flush()
    else cancel()
  }
  document.addEventListener('visibilitychange', onVisibility)
  page.addEventListener('pagehide', onPageHide)
  return cancel
}
