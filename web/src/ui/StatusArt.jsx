export function StatusArt({ art }) {
  if (!art) return null
  return (
    <figure className="status-art" aria-hidden="true">
      <svg className="status-art-svg" viewBox={art.viewBox} fill="none">
        {art.paths.map((item, index) => (
          <path
            key={index}
            d={item.d}
            fill={item.fill}
            fillRule={item.fillRule}
            fillOpacity={item.fillOpacity}
          />
        ))}
      </svg>
    </figure>
  )
}
