export function SearchArt({ art }) {
  if (!art) return null
  return (
    <figure className="search-art" aria-hidden="true">
      <svg className="search-art-svg" viewBox={art.viewBox} fill="none">
        {art.paths.map((item, index) => (
          <path
            key={index}
            d={item.d}
            fill={item.fill}
            fillRule={item.fillRule}
            fillOpacity={item.fillOpacity}
            transform={item.transform}
          />
        ))}
      </svg>
    </figure>
  )
}
