import { useEffect, useRef } from 'react'

// 研墨环：墨滴外一圈刻度。每改一次正文给它一点转速，像在砚台上研墨；
// 有待保存时摩擦小、转得久，落墨（保存完）后摩擦变大，很快停住，墨滴变实心。
const REDUCED = '(prefers-reduced-motion: reduce)'

export function StudioInkstone({ tone, activity }) {
  const ringRef = useRef(null)
  const motion = useRef({ angle: 0, speed: 0, raf: 0, settled: tone !== 'dirty' })
  const firstActivity = useRef(true)

  useEffect(() => {
    motion.current.settled = tone !== 'dirty' && tone !== 'saving'
  }, [tone])

  useEffect(() => {
    if (firstActivity.current) {
      firstActivity.current = false
      return
    }
    if (window.matchMedia?.(REDUCED).matches) return
    const m = motion.current
    m.speed = Math.min(9, m.speed + 1.6)
    if (m.raf) return
    const spin = () => {
      m.raf = 0
      m.speed *= m.settled ? 0.9 : 0.965
      m.angle = (m.angle + m.speed) % 360
      ringRef.current?.setAttribute('transform', `rotate(${m.angle.toFixed(2)} 13 13)`)
      if (m.speed > 0.02) m.raf = requestAnimationFrame(spin)
    }
    m.raf = requestAnimationFrame(spin)
  }, [activity])

  useEffect(() => () => cancelAnimationFrame(motion.current.raf), [])

  return (
    <span className="studio-inkstone" data-tone={tone} aria-hidden="true">
      <svg viewBox="0 0 26 26" focusable="false">
        <g ref={ringRef}>
          <circle className="studio-inkstone-ring" cx="13" cy="13" r="11.5" />
          <path className="studio-inkstone-mark" d="M13 .4l1.4 2.4h-2.8z" />
        </g>
        <path className="studio-inkstone-drop" d="M13 6.2c1.2 2.2 4.4 5.6 4.4 8.6a4.4 4.4 0 0 1-8.8 0c0-3 3.2-6.4 4.4-8.6Z" />
      </svg>
    </span>
  )
}
