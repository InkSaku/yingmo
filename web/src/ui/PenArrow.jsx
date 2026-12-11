import { useEffect, useId, useRef } from 'react'

// 一笔画出来的往下箭头（D-145）。竖画起笔轻、中段压实、收笔出尖，箭头是一笔折回的「V」。
// 笔画是沿中线按粗细向两侧偏移围成的填充形（画布 32 × 70）；出现时，沿中线走的遮罩按笔顺把它显出来。
const STROKES = [
  {
    center: 'M16.1 3.14 C 16.9 19.32, 15.3 39.72, 16.2 63.79',
    length: 61,
    duration: 640,
    easing: 'cubic-bezier(.5, 0, .32, 1)',
    outline: 'M15.73 3.16L15.78 4.67L15.79 6.18L15.76 7.70L15.71 9.21L15.64 10.73L15.55 12.24L15.46 13.75L15.36 15.27L15.27 16.78L15.19 18.29L15.13 19.80L15.10 21.32L15.08 22.83L15.06 24.35L15.04 25.86L15.03 27.38L15.02 28.89L15.02 30.41L15.01 31.93L15.01 33.45L15.02 34.96L15.02 36.48L15.03 38.00L15.05 39.52L15.07 41.04L15.09 42.56L15.11 44.07L15.14 45.59L15.17 47.11L15.20 48.63L15.24 50.15L15.28 51.67L15.32 53.18L15.36 54.70L15.41 56.22L15.46 57.74L15.51 59.26L15.56 60.77L15.62 62.29L15.68 63.81L16.72 63.77L16.67 62.26L16.63 60.74L16.60 59.23L16.58 57.71L16.57 56.20L16.57 54.69L16.57 53.17L16.59 51.66L16.61 50.14L16.63 48.63L16.66 47.11L16.70 45.60L16.74 44.08L16.79 42.57L16.84 41.06L16.89 39.54L16.94 38.03L16.99 36.51L17.05 35.00L17.11 33.48L17.16 31.97L17.21 30.45L17.26 28.94L17.31 27.42L17.35 25.90L17.39 24.39L17.42 22.87L17.45 21.35L17.45 19.83L17.43 18.31L17.37 16.79L17.30 15.27L17.21 13.75L17.10 12.23L16.99 10.71L16.88 9.19L16.76 7.67L16.66 6.16L16.56 4.64L16.47 3.12Z',
  },
  {
    center: 'M6.4 49.40 C 9.9 53.80, 13.3 58.30, 16.2 64.20 C 18.9 58.50, 22.3 53.70, 26.2 49.00',
    length: 37,
    gap: 90,
    duration: 330,
    easing: 'cubic-bezier(.36, 0, .22, 1)',
    outline: 'M6.22 49.54L6.78 50.25L7.31 50.97L7.84 51.71L8.34 52.45L8.84 53.20L9.32 53.96L9.79 54.73L10.25 55.50L10.69 56.28L11.12 57.06L11.55 57.85L11.96 58.64L12.37 59.43L12.77 60.23L13.17 61.02L13.56 61.81L13.96 62.60L14.35 63.39L14.82 64.33L16.90 65.14L17.84 63.75L18.20 62.95L18.58 62.15L18.95 61.35L19.33 60.55L19.72 59.75L20.11 58.95L20.52 58.15L20.93 57.36L21.35 56.57L21.78 55.79L22.23 55.01L22.69 54.24L23.16 53.47L23.65 52.72L24.15 51.97L24.67 51.23L25.20 50.51L25.75 49.80L26.32 49.10L26.08 48.90L25.51 49.60L24.92 50.28L24.33 50.97L23.74 51.65L23.14 52.33L22.55 53.02L21.96 53.71L21.37 54.40L20.78 55.10L20.20 55.80L19.63 56.52L19.07 57.24L18.52 57.97L17.98 58.71L17.46 59.47L16.95 60.24L16.46 61.02L16.00 61.81L15.55 62.62L15.70 62.85L16.98 62.87L16.63 62.20L16.17 61.40L15.69 60.62L15.19 59.84L14.67 59.09L14.13 58.34L13.58 57.61L13.02 56.89L12.44 56.17L11.86 55.47L11.27 54.77L10.68 54.08L10.08 53.40L9.49 52.71L8.89 52.03L8.30 51.34L7.72 50.66L7.14 49.96L6.58 49.26Z',
  },
]

const FIRST_DRAW_DELAY = 450
const REDRAW_EVERY = 8000
const FADE = 380

// 读者停在封面上时，隔一会儿墨迹淡掉再画一遍；滚开、切到别的标签页就不画。减少动态时直接显示画好的样子。
export function PenArrow({ className }) {
  const id = useId()
  const svg = useRef(null)

  useEffect(() => {
    const element = svg.current
    if (!element || typeof element.animate !== 'function') return undefined
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return undefined
    const reveals = [...element.querySelectorAll('[data-pen-reveal]')]

    function draw(delay) {
      let at = delay
      reveals.forEach((reveal, index) => {
        const stroke = STROKES[index]
        at += stroke.gap ?? 0
        for (const animation of reveal.getAnimations()) animation.cancel()
        reveal.animate(
          [{ strokeDashoffset: stroke.length }, { strokeDashoffset: 0 }],
          { duration: stroke.duration, delay: at, easing: stroke.easing, fill: 'backwards' },
        )
        at += stroke.duration
      })
    }

    draw(FIRST_DRAW_DELAY)

    let inView = true
    const observer = typeof IntersectionObserver === 'undefined'
      ? null
      : new IntersectionObserver(([entry]) => { inView = entry.isIntersecting }, { threshold: 1 })
    observer?.observe(element)
    const timer = window.setInterval(() => {
      if (!inView || document.visibilityState !== 'visible') return
      const fade = element.animate([{ opacity: 1 }, { opacity: 0 }], { duration: FADE, easing: 'ease-in', fill: 'forwards' })
      fade.onfinish = () => {
        draw(0)
        fade.cancel()
      }
    }, REDRAW_EVERY)

    return () => {
      window.clearInterval(timer)
      observer?.disconnect()
      for (const animation of element.getAnimations({ subtree: true })) animation.cancel()
    }
  }, [])

  return (
    <svg ref={svg} className={className} viewBox="0 0 32 70" aria-hidden="true" focusable="false">
      <defs>
        {STROKES.map((stroke, index) => (
          <mask key={stroke.center} id={`${id}-${index}`} maskUnits="userSpaceOnUse" x="-8" y="-8" width="48" height="86">
            <path data-pen-reveal d={stroke.center} fill="none" stroke="#fff" strokeWidth="3.4"
              strokeDasharray={`${stroke.length} ${stroke.length}`} />
          </mask>
        ))}
      </defs>
      {STROKES.map((stroke, index) => (
        <path key={stroke.center} d={stroke.outline} fill="currentColor" mask={`url(#${id}-${index})`} />
      ))}
    </svg>
  )
}
