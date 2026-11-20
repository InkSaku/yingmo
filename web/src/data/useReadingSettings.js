import { useState } from 'react'

export const READING_SIZES = [
  { value: '16', label: '小' },
  { value: '18', label: '中' },
  { value: '22', label: '大' },
]

export const READING_FONTS = [
  { value: 'serif', label: '宋体' },
  { value: 'sans', label: '黑体' },
]

function usePreference(key, options, fallback) {
  const [value, setValue] = useState(() => {
    try {
      const saved = localStorage.getItem(key)
      if (options.some((option) => option.value === saved)) return saved
    } catch { /* 继续使用默认设置。 */ }
    return fallback
  })

  function update(next) {
    setValue(next)
    try {
      localStorage.setItem(key, next)
    } catch { /* 本次阅读仍可调整排版。 */ }
  }

  return [value, update]
}

export function useReadingSettings() {
  const [size, setSize] = usePreference('yingmo-reading-font-size', READING_SIZES, '18')
  const [font, setFont] = usePreference('yingmo-reading-font', READING_FONTS, 'serif')
  return { size, font, setSize, setFont }
}
