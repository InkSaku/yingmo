function Icon({ size = 15, className = '', strokeWidth = 1.45, children }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className ? `studio-icon ${className}` : 'studio-icon'}
      aria-hidden="true"
      focusable="false"
    >
      {children}
    </svg>
  )
}

export function ArrowLeftIcon({ size = 14, className = '' }) {
  return (
    <Icon size={size} className={className}>
      <path d="M12.5 8H3.5" />
      <path d="M7.2 4.3 3.5 8l3.7 3.7" />
    </Icon>
  )
}

export function ArrowRightIcon({ size = 13, className = '' }) {
  return (
    <Icon size={size} className={className}>
      <path d="M3.5 8h9" />
      <path d="M8.8 4.3 12.5 8l-3.7 3.7" />
    </Icon>
  )
}

export function ExternalLinkIcon({ size = 13, className = '' }) {
  return (
    <Icon size={size} className={className}>
      <path d="M5.2 10.8 11.5 4.5" />
      <path d="M6.8 4.5h4.7v4.7" />
    </Icon>
  )
}

export function CloseIcon({ size = 14, className = '' }) {
  return (
    <Icon size={size} className={className}>
      <path d="M4.2 4.2l7.6 7.6M11.8 4.2l-7.6 7.6" />
    </Icon>
  )
}

export function PlusIcon({ size = 14, className = '' }) {
  return (
    <Icon size={size} className={className}>
      <path d="M8 3v10M3 8h10" />
    </Icon>
  )
}

export function ProofBookIcon({ size = 16, active = false, className = '' }) {
  return (
    <Icon size={size} className={className}>
      {active && (
        <path
          d="M14 3.5c-2.1 0-4 .5-6 1.5v8.2c2-1 3.9-1.4 6-1.4V3.5Z"
          fill="currentColor"
          stroke="none"
          opacity=".14"
        />
      )}
      <path d="M2 3.5c2.1 0 4 .5 6 1.5v8.2c-2-1-3.9-1.4-6-1.4V3.5Z" />
      <path d="M14 3.5c-2.1 0-4 .5-6 1.5v8.2c2-1 3.9-1.4 6-1.4V3.5Z" />
      <path d="M10 6.5l2.1-.4M10 8.9l2.1-.4" strokeWidth="1.2" opacity={active ? '1' : '.65'} />
    </Icon>
  )
}

export function SlidersIcon({ size = 16, active = false, className = '' }) {
  return (
    <Icon size={size} className={className}>
      <path d="M2 3.8h1.5M7.5 3.8h6.5" />
      <circle cx="5.5" cy="3.8" r="1.75" fill={active ? 'currentColor' : 'none'} />
      <path d="M2 8h6.5M12.5 8H14" />
      <circle cx="10.5" cy="8" r="1.75" fill={active ? 'currentColor' : 'none'} />
      <path d="M2 12.2h2.5M8.5 12.2H14" />
      <circle cx="6.5" cy="12.2" r="1.75" fill={active ? 'currentColor' : 'none'} />
    </Icon>
  )
}

export function CommandIcon({ size = 13, className = '' }) {
  return (
    <Icon size={size} className={className} strokeWidth={1.38}>
      <path d="M6 6V4.2a1.8 1.8 0 1 0-1.8 1.8h7.6A1.8 1.8 0 1 0 10 4.2v7.6a1.8 1.8 0 1 0 1.8-1.8H4.2A1.8 1.8 0 1 0 6 11.8V6Z" />
    </Icon>
  )
}

export function SearchIcon({ size = 15, className = '' }) {
  return (
    <Icon size={size} className={className}>
      <circle cx="7" cy="7" r="4.5" />
      <path d="M10.4 10.4 13.6 13.6" />
    </Icon>
  )
}

export function OutlineIcon({ size = 15, className = '' }) {
  return (
    <Icon size={size} className={className}>
      <circle cx="3" cy="4.3" r=".9" fill="currentColor" stroke="none" />
      <path d="M5.5 4.3h8" />
      <circle cx="5" cy="8" r=".75" fill="currentColor" stroke="none" />
      <path d="M7.3 8h6.2" />
      <circle cx="5" cy="11.7" r=".75" fill="currentColor" stroke="none" />
      <path d="M7.3 11.7h6.2" />
    </Icon>
  )
}

export function CoverImageIcon({ size = 15, className = '' }) {
  return (
    <Icon size={size} className={className}>
      <rect x="2" y="2.8" width="12" height="10.4" rx="2.1" />
      <circle cx="5.7" cy="6.1" r="1.05" fill="currentColor" stroke="none" />
      <path d="M2.5 11.6l3.1-3a.95.95 0 0 1 1.35 0l1.9 1.85 1.55-1.5a.95.95 0 0 1 1.35 0l1.85 1.85" />
    </Icon>
  )
}

export function NotebookIcon({ size = 15, className = '' }) {
  return (
    <Icon size={size} className={className}>
      <rect x="3.4" y="2" width="10.1" height="12" rx="1.8" />
      <path d="M6.1 5.8h4.9M6.1 8.6h3.4M2 4.8h2.2M2 8h2.2M2 11.2h2.2" />
    </Icon>
  )
}

export function HeadingIcon({ size = 15, className = '' }) {
  return (
    <Icon size={size} className={className}>
      <path d="M2.4 4.2v7.6M6.8 4.2v7.6M2.4 8h4.4" />
      <path d="M9.6 6.4a1.85 1.85 0 0 1 3.45.85c0 1.4-2.15 2.2-3.55 4.55h3.75" />
    </Icon>
  )
}

export function BoldIcon({ size = 15, className = '' }) {
  return (
    <Icon size={size} className={className} strokeWidth={1.7}>
      <path d="M4.6 3.6h3.5a2.1 2.1 0 0 1 0 4.2H4.6V3.6Z" />
      <path d="M4.6 7.8h4.1a2.2 2.2 0 0 1 0 4.4H4.6V7.8Z" />
    </Icon>
  )
}

export function ItalicIcon({ size = 15, className = '' }) {
  return (
    <Icon size={size} className={className}>
      <path d="M6.8 3.6h4.6M4.6 12.4h4.6M9.1 3.6 6.9 12.4" />
    </Icon>
  )
}

export function QuoteIcon({ size = 15, className = '' }) {
  return (
    <Icon size={size} className={className}>
      <path d="M3 3.6v8.8" />
      <path d="M6.2 5.2h7M6.2 8h5.2M6.2 10.8h3.4" />
    </Icon>
  )
}

export function LinkIcon({ size = 15, className = '' }) {
  return (
    <Icon size={size} className={className}>
      <path d="M6.8 9.2a3.1 3.1 0 0 0 4.4.2l1.6-1.6a3.1 3.1 0 0 0-4.4-4.4l-.8.8" />
      <path d="M9.2 6.8a3.1 3.1 0 0 0-4.4-.2L3.2 8.2a3.1 3.1 0 0 0 4.4 4.4l.8-.8" />
    </Icon>
  )
}

export function CodeIcon({ size = 15, className = '' }) {
  return (
    <Icon size={size} className={className}>
      <path d="M5.1 4.6 2.1 8l3 3.4" />
      <path d="M10.9 4.6 13.9 8l-3 3.4" />
      <path d="M9 3.6 7 12.4" />
    </Icon>
  )
}

export function MathIcon({ size = 15, className = '' }) {
  return (
    <Icon size={size} className={className}>
      <path d="M12 4.4V3.4H4.2l4.2 4.6-4.2 4.6H12v-1" />
    </Icon>
  )
}

export function BulletListIcon({ size = 15, className = '' }) {
  return (
    <Icon size={size} className={className}>
      <circle cx="3" cy="4.4" r=".95" fill="currentColor" stroke="none" />
      <circle cx="3" cy="8" r=".95" fill="currentColor" stroke="none" />
      <circle cx="3" cy="11.6" r=".95" fill="currentColor" stroke="none" />
      <path d="M6.2 4.4h7.3M6.2 8h7.3M6.2 11.6h7.3" />
    </Icon>
  )
}

export function OrderedListIcon({ size = 15, className = '' }) {
  return (
    <Icon size={size} className={className}>
      <path d="M2.4 4.1l.85-.6v2.3" strokeWidth="1.2" />
      <path d="M2.3 7.6c.2-.45 1.05-.45 1.15 0 .1.5-1.15 1.05-1.15 1.55h1.25" strokeWidth="1.2" />
      <path d="M2.3 11.2h1.15l-.65.75c.5.1.8.4.7.85-.1.4-.65.55-1.15.35" strokeWidth="1.2" />
      <path d="M6.4 4.4h7.1M6.4 8h7.1M6.4 11.6h7.1" />
    </Icon>
  )
}

export function ChevronDownIcon({ size = 14, className = '' }) {
  return (
    <Icon size={size} className={className}>
      <path d="M4.2 6.2 8 10l3.8-3.8" />
    </Icon>
  )
}

export function SaveIcon({ size = 14, className = '' }) {
  return (
    <Icon size={size} className={className}>
      <path d="M4.5 2.4h5l3 3V12.5a1.2 1.2 0 0 1-1.2 1.2H4.7a1.2 1.2 0 0 1-1.2-1.2V3.6a1.2 1.2 0 0 1 1.2-1.2Z" />
      <path d="M5.8 8.8l1.6 1.6 2.8-2.9" />
    </Icon>
  )
}

export function TypeFontIcon({ size = 15, className = '' }) {
  return (
    <Icon size={size} className={className}>
      <path d="M3.6 4.7V3.5h8.8v1.2" />
      <path d="M8 3.5v9" />
      <path d="M6.2 12.5h3.6" />
    </Icon>
  )
}

export function ChainSeriesIcon({ size = 15, className = '' }) {
  return (
    <Icon size={size} className={className}>
      <circle cx="5" cy="4.5" r="1.55" />
      <path d="M5 6.1v3.2a2.2 2.2 0 0 0 2.2 2.2h2.2" />
      <circle cx="11" cy="11.5" r="1.55" />
    </Icon>
  )
}

export function TrashIcon({ size = 14, className = '' }) {
  return (
    <Icon size={size} className={className}>
      <path d="M3 4.6h10M6.1 4.6V3.3h3.8v1.3" />
      <path d="M4.6 4.6l.55 8a1.2 1.2 0 0 0 1.2 1.1h3.3a1.2 1.2 0 0 0 1.2-1.1l.55-8" />
    </Icon>
  )
}

export function ThemeIcon({ size = 15, className = '' }) {
  return (
    <Icon size={size} className={className}>
      <circle cx="8" cy="8" r="5" />
      <path d="M8 3a5 5 0 0 0 0 10V3Z" fill="currentColor" stroke="none" />
    </Icon>
  )
}

export function FountainNibIcon({ size = 14, className = '' }) {
  return (
    <Icon size={size} className={className}>
      <path d="M8 1.6C10.3 4.2 11.8 6.2 12 8.1L10.3 11.3H5.7L4 8.1C4.2 6.2 5.7 4.2 8 1.6Z" />
      <path d="M5.4 11.3h5.2v2.3H5.4z" />
      <path d="M8 1.9v4.5" />
      <circle cx="8" cy="7.4" r="0.95" fill="currentColor" stroke="none" />
    </Icon>
  )
}

export function InkStatusIcon({ tone = 'idle', size = 15, className = '' }) {
  const dropPath = 'M8 1.8C10.8 5.2 12.6 7.8 12.6 10.2A4.6 4.6 0 1 1 3.4 10.2C3.4 7.8 5.2 5.2 8 1.8Z'
  const rootClass = ['studio-ink-status', `is-${tone}`, className].filter(Boolean).join(' ')
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.45"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={rootClass}
    >
      {tone === 'error' ? (
        <>
          <circle cx="8" cy="8" r="5.5" />
          <path d="M8 5.1v3.4" />
          <circle cx="8" cy="11.1" r="0.8" fill="currentColor" stroke="none" />
        </>
      ) : (
        <>
          {tone === 'saving' && <circle className="studio-ink-ripple" cx="8" cy="10.1" r="4.6" />}
          <path className="studio-ink-drop" d={dropPath} />
          {tone === 'dirty' && <circle className="studio-ink-bead" cx="8" cy="10.4" r="1.9" fill="currentColor" stroke="none" />}
          {tone === 'ok' && <path className="studio-ink-check" d="M5.7 10.2l1.55 1.55 3.15-3.35" />}
        </>
      )}
    </svg>
  )
}

export function InkRuleStroke({ drawn = false, active = false, className = '' }) {
  const gradId = 'canvas-ink-rule-grad'
  const rootClass = ['canvas-ink-rule', drawn ? 'is-drawn' : '', active ? 'is-active' : '', className]
    .filter(Boolean)
    .join(' ')
  return (
    <svg
      className={rootClass}
      viewBox="0 0 720 8"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="720" y2="0">
          <stop offset="0%" stopColor="currentColor" stopOpacity="0.18" />
          <stop offset="7%" stopColor="currentColor" stopOpacity="0.72" />
          <stop offset="76%" stopColor="currentColor" stopOpacity="0.54" />
          <stop offset="100%" stopColor="currentColor" stopOpacity="0.06" />
        </linearGradient>
      </defs>
      <path
        className="canvas-ink-rule-guide"
        d="M 0 4 H 720"
        fill="none"
        stroke="currentColor"
        strokeWidth="1"
        vectorEffect="non-scaling-stroke"
      />
      <path
        className="canvas-ink-rule-path"
        d="M 0 4 H 720"
        fill="none"
        stroke={`url(#${gradId})`}
        strokeWidth="1.25"
        strokeLinecap="round"
        pathLength="1"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  )
}

export function KeyCombo({ keys, className = '' }) {
  if (!keys?.length) return null
  return (
    <span className={className ? `studio-keycombo ${className}` : 'studio-keycombo'} aria-hidden="true">
      {keys.map((token, index) => (
        <kbd key={`${token}-${index}`} className="studio-keycap">
          {token === '⌘' ? <CommandIcon size={11} /> : token}
        </kbd>
      ))}
    </span>
  )
}
