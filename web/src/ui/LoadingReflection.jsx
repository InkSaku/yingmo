import { loadingReflectionArt } from './statusArt/loadingReflection.js'

export function LoadingReflection() {
  const { viewBox, orb, wave1, wave2, ink } = loadingReflectionArt
  return (
    <div className="status-loading-reflection" aria-hidden="true">
      <svg viewBox={viewBox} fill="none">
        <path className="status-lr-orb" d={orb} fill="currentColor" fillRule="evenodd" />
        <path className="status-lr-wave-1" d={wave1} fill="currentColor" fillRule="evenodd" />
        <path className="status-lr-wave-2" d={wave2} fill="currentColor" fillRule="evenodd" />
        <path className="status-lr-ink" d={ink} fill="currentColor" fillRule="evenodd" />
      </svg>
    </div>
  )
}
