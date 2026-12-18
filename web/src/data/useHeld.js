import { useState } from 'react'

// 换年份、换标签、换搜索词、翻页时，新的还没到就先留着上一份，免得整块退回等待画面（D-201）。
// value 为 undefined 表示新的还在路上；为 null 表示没有可留的（报错、条件不合法）。
export function useHeld(value) {
  const [held, setHeld] = useState(value ?? null)
  if (value !== undefined && value !== held) setHeld(value)
  return value === undefined ? held : value
}
