import { useState } from 'react'
import { Link } from 'react-router-dom'
import albumPlate from '../assets/home/index-album.webp'
import archivePlate from '../assets/home/index-archive.webp'
import articlesPlate from '../assets/home/index-articles.webp'
import notesPlate from '../assets/home/index-notes.webp'

// 四张图版和封面一样打包进前端，访客不经过受保护的图片接口（D-109）。换图只换这四个文件和图注。
const PLATES = {
  articles: { src: articlesPlate, caption: '归港' },
  notes: { src: notesPlate, caption: '初雪' },
  album: { src: albumPlate, caption: '银杏' },
  archive: { src: archivePlate, caption: '雨前' },
}

export function HomeIndex({ rows, busy, onOpen }) {
  const [active, setActive] = useState(rows[0].key)

  return (
    <section className="home-index" aria-labelledby="home-index-title">
      <div className="home-wrap home-index-grid">
        <div className="home-index-side">
          <h2 id="home-index-title" className="home-index-title">目次</h2>
          <figure className="home-index-plate" aria-hidden="true">
            {rows.map((row) => (
              <img
                key={row.key}
                className={row.key === active ? 'is-active' : undefined}
                src={PLATES[row.key].src}
                width={880}
                height={1100}
                alt=""
                loading="lazy"
                decoding="async"
                draggable="false"
              />
            ))}
            <figcaption>{PLATES[active].caption}</figcaption>
          </figure>
        </div>
        <div className="home-index-main">
          <ol className="home-index-list" aria-busy={busy || undefined}>
            {rows.map((row, index) => (
              <li key={row.key}>
                <Link
                  to={row.to}
                  data-home-entry={`index-${row.key}`}
                  onClick={onOpen}
                  onPointerEnter={() => setActive(row.key)}
                  onFocus={() => setActive(row.key)}
                >
                  <span className="home-index-no" aria-hidden="true">
                    {String(index + 1).padStart(2, '0')}<span className="home-index-slash">/</span>
                  </span>
                  <span className="home-index-body">
                    <span className="home-index-name">{row.name}</span>
                    <span className="home-index-meta">{row.meta}</span>
                  </span>
                  {row.count !== null && (
                    <span className="home-index-count"><b>{row.count}</b>{row.unit}</span>
                  )}
                </Link>
              </li>
            ))}
          </ol>
          <p className="home-index-foot">四个入口都在登录之后。</p>
        </div>
      </div>
    </section>
  )
}
