export function AuthArt({ art }) {
  if (!art) return null
  return (
    <figure className="auth-art" aria-hidden="true">
      <svg className="auth-art-svg" viewBox={art.viewBox} fill="none">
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
