import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react'
import { lineOffsetAt } from '../content/markdownEditing.js'

// 只调整目录自己的滚动条。scrollIntoView 还可能把正文和抽屉外层一起滚走。
export function revealOutlineItem(container, headerHeight = 0) {
  const item = container?.querySelector('[aria-current="location"]')
  if (!item) return
  const box = container.getBoundingClientRect()
  const row = item.getBoundingClientRect()
  const start = box.top + headerHeight
  const margin = Math.min(180, (box.bottom - start) / 4)
  if (row.top < start + margin || row.bottom > box.bottom - margin) {
    container.scrollTop += row.top - start - Math.max(0, (box.bottom - start - row.height) / 2)
  }
}

// 只在光标行离开视口后给阅读位置加提示。预览和续写始终用真正的光标。
export function useOutlineLocation(bodyRef, outline, cursorOffset, hidden) {
  const [reading, setReading] = useState(null)
  const cursorLine = useRef(null)
  const readViewport = useEffectEvent(() => {
    const input = bodyRef.current
    if (!input || hidden || !outline.length) return
    // 着墨层与源码逐行对应，翻阅同一份正文时只计算一次光标所在行。
    const lines = input.parentElement.querySelector('.canvas-ink-layer')?.children
    if (!lines?.length) return
    if (cursorLine.current?.outline !== outline || cursorLine.current.offset !== cursorOffset) {
      const { line: index } = lineOffsetAt(input.value, cursorOffset)
      cursorLine.current = { outline, offset: cursorOffset, index }
    }
    const caret = lines[cursorLine.current.index]?.getBoundingClientRect()
    if (caret && caret.bottom > 60 && caret.top < window.innerHeight) {
      setReading(null)
      return
    }
    const edge = Math.max(110, window.innerHeight * 0.25)
    let low = 0
    let high = outline.length
    while (low < high) {
      const mid = (low + high) >>> 1
      const heading = lines[outline[mid].lineIndex]
      if (heading && heading.getBoundingClientRect().top <= edge) low = mid + 1
      else high = mid
    }
    setReading(outline[low - 1]?.charOffset ?? 0)
  })

  useEffect(() => {
    let frame
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(() => {
        frame = null
        readViewport()
      })
    }
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', schedule)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', schedule)
    }
  }, [])
  const followCursor = useCallback(() => setReading(null), [])
  return { reading, followCursor }
}
