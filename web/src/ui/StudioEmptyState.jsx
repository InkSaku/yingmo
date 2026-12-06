import { FolioMark } from './FolioMark.jsx'

export function StudioEmptyState({
  eyebrow,
  title,
  description,
  hint,
  tone = 'empty',
  compact = false,
  actions = null,
}) {
  const isError = tone === 'error'
  return (
    <section
      className={`lp-folio-empty${isError ? ' is-error' : ''}${compact ? ' is-compact' : ''}`}
      role={isError ? 'alert' : 'status'}
    >
      {eyebrow && <span className="lp-folio-empty-eyebrow" lang="en">{eyebrow}</span>}
      <h2 className="lp-folio-empty-title">{title}</h2>
      {description && <p className="lp-folio-empty-desc">{description}</p>}
      {hint && <p className="lp-folio-empty-hint">{hint}</p>}
      {actions && <div className="lp-folio-empty-actions">{actions}</div>}
      <FolioMark className="lp-folio-mark" />
    </section>
  )
}
