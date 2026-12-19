import { useState } from 'react'
import lake from '../assets/home/west-lake-2400.webp'
import lakeCompact from '../assets/home/west-lake-1600.webp'
import lakePortrait from '../assets/home/west-lake-portrait.webp'
import lakePreview from '../assets/home/west-lake-blur.webp?inline'
import { PenArrow } from './PenArrow.jsx'

export function HomeCover({ onReadInner }) {
  const [failed, setFailed] = useState(false)

  return (
    <>
      {!failed && (
        <picture className="home-cover-media" style={{ '--lake-preview': `url(${lakePreview})` }}>
          <source media="(max-aspect-ratio: 2/3)" srcSet={lakePortrait} />
          <source srcSet={`${lakeCompact} 1600w, ${lake} 2400w`} sizes="100vw" />
          {/* WebKit 会在 img 挂进 picture 前先取 src，给它内联缩样，避免竖屏多取一张横图。 */}
          <img
            src={lakePreview}
            width={2400}
            height={1601}
            alt="垂柳下的西湖，薄雾中的远山和水边的亭子"
            fetchPriority="high"
            draggable="false"
            onError={() => setFailed(true)}
          />
        </picture>
      )}

      <div className="home-cover-inner">
        <h1 className="home-cover-title">映墨</h1>
        <button type="button" className="home-cover-down" aria-label="往下，最近写的" onClick={onReadInner}>
          <PenArrow className="home-cover-pen" />
        </button>
      </div>
    </>
  )
}
