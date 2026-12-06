import { albumIndex } from '../data/albumLayout.js'

export function AlbumFrameCount({ index, count }) {
  return (
    <span className="album-frame-count">
      <span aria-hidden="true">
        {String(index + 1).padStart(2, '0')}<span className="album-frame-slash">/</span>{String(count).padStart(2, '0')}
      </span>
      <span className="sr-only">第 {index + 1} 张，共 {count} 张</span>
    </span>
  )
}

export function AlbumStepButton({ direction, index, count, loop, onStep }) {
  return (
    <button
      type="button"
      className="album-step"
      aria-label={direction < 0 ? '上一张' : '下一张'}
      aria-disabled={albumIndex(index + direction, count, loop) === index}
      onClick={() => onStep(direction)}
    >
      {direction < 0 ? '←' : '→'}
    </button>
  )
}
