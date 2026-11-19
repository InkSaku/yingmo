import { forwardRef, useImperativeHandle, useRef, useState } from 'react'

/*
 * 随记胶囊（首页首屏，data-ps-dock：它在视口里时悬浮的「写一笔」停靠隐藏）。
 * S1 只放入口：点开说明发布还没接上；S2 接通后在这里展开成输入框（FM: 快速随记）。
 */
export const WriteCapsule = forwardRef(function WriteCapsule({ prompt = '今天发生了什么？写一句' }, ref) {
  const [open, setOpen] = useState(false)
  const button = useRef(null)

  useImperativeHandle(ref, () => ({
    open() {
      button.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      setOpen(true)
      setTimeout(() => button.current?.focus({ preventScroll: true }), 320)
    },
  }), [])

  return (
    <div className="write-capsule" data-ps-dock>
      <button
        ref={button}
        type="button"
        className="write-capsule__trigger"
        aria-expanded={open}
        aria-controls="write-capsule-note"
        onClick={() => setOpen((v) => !v)}
        onKeyDown={(event) => { if (event.key === 'Escape') setOpen(false) }}
      >
        <span>{prompt}</span>
        <span className="write-capsule__round" aria-hidden="true">→</span>
      </button>
      <p id="write-capsule-note" className="write-capsule__note" hidden={!open} role="status">
        发随记的功能还没接上，下一步就来。到时候在这里写一句就能发。
      </p>
    </div>
  )
})
