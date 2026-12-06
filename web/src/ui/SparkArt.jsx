export function SparkArt({ art, className = '', alive = false }) {
  if (!art) return null
  const cls = ['sp-art', className, alive ? 'is-alive' : ''].filter(Boolean).join(' ')
  return (
    <figure className={cls} aria-hidden="true">
      <svg viewBox={art.viewBox} fill="none" focusable="false">
        <path
          className="sp-art-refl"
          d={art.reflection}
          fill="var(--art-reflection, rgba(26, 25, 22, 0.14))"
          fillRule="evenodd"
        />
        <path
          className="sp-art-accent"
          d={art.accent}
          fill="var(--art-accent, #cf7557)"
          fillRule="evenodd"
        />
        <path
          d={art.ink}
          fill="currentColor"
          fillRule="nonzero"
        />
        <path
          className="sp-art-waterline"
          d={art.waterline}
          fill="currentColor"
          fillRule="evenodd"
        />
      </svg>
    </figure>
  )
}
