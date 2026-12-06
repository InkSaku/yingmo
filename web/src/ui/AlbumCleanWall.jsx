import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { planJustifiedRows } from '../data/albumLayout.js'
import { photoSourceTitle } from '../data/feedFormat.js'
import { PublicImage } from '../media/PublicImage.jsx'

const MONTH_NAMES = ['一月', '二月', '三月', '四月', '五月', '六月', '七月', '八月', '九月', '十月', '十一月', '十二月']

function monthHeading(key) {
  const [year, month] = String(key).split('-').map(Number)
  if (!year || !month) return { name: '时间未记录', year: '' }
  return { name: MONTH_NAMES[month - 1], year }
}

export function AlbumCleanWall({ months, onOpen }) {
  const containerRef = useRef(null)
  const [width, setWidth] = useState(0)

  useLayoutEffect(() => {
    const el = containerRef.current
    if (!el) return undefined
    const measure = () => {
      const next = el.clientWidth
      if (next > 0) setWidth(next)
    }
    measure()
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure)
      return () => window.removeEventListener('resize', measure)
    }
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const isMobile = width > 0 && width <= 640
  const gap = isMobile ? 4 : 6
  const planned = useMemo(() => (
    width > 0
      ? months.map((month) => ({ ...month, rows: planJustifiedRows(month.items, width, { isMobile, gap }) }))
      : []
  ), [months, width, isMobile, gap])

  return (
    <section className="album-wall album-wrap" aria-label="全部照片" style={{ '--album-wall-gap': `${gap}px` }}>
      <div ref={containerRef}>
        {planned.map((month) => {
          const heading = monthHeading(month.key)
          return (
            <section className="album-wall-month" key={month.key} aria-label={heading.year ? `${heading.year} 年${heading.name}` : heading.name}>
              <h2 className="album-wall-month-head">
                {heading.year && <span className="album-wall-year">{heading.year}</span>}
                {heading.name}
              </h2>
              <div className="album-wall-rows">
                {month.rows.map((row, rowIndex) => (
                  <div className="album-wall-row" key={rowIndex} style={{ '--album-row-height': `${row.height}px` }}>
                    {row.items.map((item) => {
                      const title = photoSourceTitle(item.photo.post)
                      return (
                        <button
                          key={item.photo.id}
                          type="button"
                          className="album-tile"
                          data-index={item.index}
                          data-photo-id={item.photo.id}
                          aria-haspopup="dialog"
                          aria-label={`查看照片，${item.caption || title}`}
                          style={{ '--album-tile-width': `${item.tileWidth}px` }}
                          onClick={() => onOpen(item.index)}
                        >
                          <PublicImage media={item.photo} alt="" />
                        </button>
                      )
                    })}
                  </div>
                ))}
              </div>
            </section>
          )
        })}
      </div>
    </section>
  )
}
