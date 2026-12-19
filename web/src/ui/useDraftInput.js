import { useState } from 'react'

// 拼音候选只参与当前输入框的排版。保存、离开补存和其他字段的更新只读已确认的值。
export function useDraftInput(value, commit, afterInput) {
  const [marked, setMarked] = useState(null)
  return {
    value: marked ?? value,
    onCompositionStart(event) {
      setMarked(event.currentTarget.value)
    },
    onChange(event) {
      const next = event.currentTarget.value
      if (marked !== null || event.nativeEvent.isComposing) setMarked(next)
      else commit(next)
      afterInput?.()
    },
    onCompositionEnd(event) {
      const next = event.currentTarget.value
      setMarked(null)
      if (next !== value) commit(next)
      afterInput?.()
    },
  }
}
