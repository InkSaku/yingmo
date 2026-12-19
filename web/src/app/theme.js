import { useSyncExternalStore } from 'react'

const themeKey = 'yingmo-theme'
const changed = 'yingmo-theme-change'

// 启动脚本已在首帧前设置主题。以当前页面为准，存储受限时各处开关也保持一致。
export function readTheme() {
  return document.documentElement.dataset.theme || 'system'
}

function applyTheme(theme) {
  if (theme === 'system') delete document.documentElement.dataset.theme
  else document.documentElement.dataset.theme = theme
  window.dispatchEvent(new Event(changed))
}

function subscribe(update) {
  function sync(event) {
    if (event.key !== themeKey && event.key !== null) return
    const theme = event.newValue
    const current = theme === 'light' || theme === 'dark' ? theme : 'system'
    if (current !== readTheme()) applyTheme(current)
  }
  window.addEventListener('storage', sync)
  window.addEventListener(changed, update)
  return () => {
    window.removeEventListener('storage', sync)
    window.removeEventListener(changed, update)
  }
}

export function useTheme() {
  return useSyncExternalStore(subscribe, readTheme)
}

export function selectTheme(theme) {
  try {
    if (theme === 'system') localStorage.removeItem(themeKey)
    else localStorage.setItem(themeKey, theme)
  } catch { /* 只对当前标签页生效 */ }
  applyTheme(theme)
}
