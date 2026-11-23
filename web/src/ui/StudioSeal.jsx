import { useId } from 'react'

// 钤印：一方朱红「映墨」阴文印。文章发表后留在稿纸眉头；
// 在这次打开里第一次发布时，stamping 为 true，印从上方压下来。
export function StudioSeal({ stamping = false }) {
  const texture = useId().replace(/:/g, '')
  return (
    <span className="studio-seal" data-stamping={stamping || undefined} aria-hidden="true">
      <span className="studio-seal-halo" />
      <svg viewBox="0 0 82 82" focusable="false">
        <defs>
          <filter id={texture} x="-10%" y="-10%" width="120%" height="120%">
            <feTurbulence type="fractalNoise" baseFrequency="1.6" numOctaves="2" seed="7" result="n" />
            <feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -1.7 1.95" result="holes" />
            <feComposite in="SourceGraphic" in2="holes" operator="in" result="speckled" />
            <feTurbulence type="turbulence" baseFrequency=".05" numOctaves="2" seed="3" result="w" />
            <feDisplacementMap in="speckled" in2="w" scale="2.2" />
          </filter>
        </defs>
        <g filter={`url(#${texture})`}>
          <rect className="studio-seal-ground" x="3" y="3" width="76" height="76" rx="9" />
          <rect className="studio-seal-frame" x="9" y="9" width="64" height="64" rx="5" />
          <text className="studio-seal-char" x="41" y="38" textAnchor="middle">映</text>
          <text className="studio-seal-char" x="41" y="64" textAnchor="middle">墨</text>
        </g>
      </svg>
    </span>
  )
}
