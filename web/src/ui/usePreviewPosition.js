import { useLayoutEffect, useRef } from 'react'

// 先按同级同名标题的出现次数配对。用渲染前的文字，避开两位章节编号和题名去重。
export function previewSection(outline, headings, offset) {
  if (!offset) return null
  const index = outline.findLastIndex(item => item.charOffset <= offset)
  if (index < 0 || !headings?.length) return null
  const { level } = outline[index]
  const label = item => item.text.replace(/\s*\{#ym-h-[\w-]+\}$/, '').normalize('NFC').replace(/\s+/g, ' ').trim()
  const same = item => item.level === level && label(item) === label(outline[index])
  const preceding = outline.slice(0, index)
  const named = headings.filter(same)[preceding.filter(same).length]
  if (named) return named.id
  // 带有复杂格式的标题文字可能与 Markdown 不同，只在同级标题数吻合时按顺序定位。
  const atLevel = item => item.level === level
  const peers = headings.filter(atLevel)
  return peers.length === outline.filter(atLevel).length ? peers[preceding.filter(atLevel).length]?.id : null
}

export function alignPreview(pane, target, narrow) {
  const bar = pane.closest('.article-editor')?.querySelector('.canvas-bar')
  const top = Math.max(bar?.getBoundingClientRect().bottom ?? 0, narrow ? 0 : pane.getBoundingClientRect().top)
  const scroller = narrow ? window : pane
  if (target) scroller.scrollBy({ top: target.getBoundingClientRect().top - top - 16, behavior: 'instant' })
  else scroller.scrollTo({ top: 0, behavior: 'instant' })
}

export function usePreviewPosition(root, section, narrow, current, locatedFromProof) {
  const last = useRef(undefined)
  useLayoutEffect(() => {
    const proof = root.current
    const pane = proof?.closest('.canvas-proof-col')
    if (!pane) return
    if (!current) {
      if (last.current === undefined && narrow) alignPreview(pane, null, narrow)
      return
    }
    if (last.current === section) return
    if (locatedFromProof.current !== null) {
      last.current = section
      return
    }

    const align = () => {
      const target = section && proof.querySelector(`.studio-preview-prose [id="${CSS.escape(section)}"]`)
      alignPreview(pane, target, narrow)
    }
    align()
    if (!section) {
      last.current = section
      return
    }
    // 公式、图表和字体会改变上方段落的高度。作者自己开始翻阅后立即交还滚动控制。
    // 等首轮布局完成再记下章节，否则重新挂载时可能跳过还未生效的观察器。
    const observer = new ResizeObserver(() => {
      last.current = section
      align()
    })
    observer.observe(proof)
    const controller = new AbortController()
    const stop = () => {
      observer.disconnect()
      controller.abort()
      clearTimeout(timer)
    }
    const timer = setTimeout(stop, 6000)
    const events = { passive: true, signal: controller.signal }
    const release = () => {
      last.current = section
      stop()
    }
    for (const type of ['pointerdown', 'wheel', 'touchstart', 'keydown']) {
      (narrow ? window : pane).addEventListener(type, release, events)
    }
    return stop
  }, [root, section, narrow, current, locatedFromProof])
}
