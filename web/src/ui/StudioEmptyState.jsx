import { FolioMark } from './FolioMark.jsx'

export function StudioEmptyState({
  eyebrow,
  title,
  description,
  hint,
  tone = 'empty',
  compact = false,
  actions = null,
  offlineCopy,
}) {
  const isError = tone === 'error'
  return (
    <section
      className={`lp-folio-empty${isError ? ' is-error' : ''}${compact ? ' is-compact' : ''}`}
      role={isError ? 'alert' : 'status'}
    >
      {eyebrow && <span className="lp-folio-empty-eyebrow" lang="en">{eyebrow}</span>}
      <h2 className="lp-folio-empty-title">{title}</h2>
      {offlineCopy ? (
        <>
          <p className="lp-folio-empty-desc">本机副本，可复制正文。联网核对版本后可继续编辑。</p>
          <textarea className="studio-local-copy" readOnly aria-label="本机副本正文" value={offlineCopy.body} />
        </>
      ) : description && <p className="lp-folio-empty-desc">{description}</p>}
      {hint && <p className="lp-folio-empty-hint">{hint}</p>}
      {actions && <div className="lp-folio-empty-actions">{actions}</div>}
      <FolioMark className="lp-folio-mark" />
    </section>
  )
}
