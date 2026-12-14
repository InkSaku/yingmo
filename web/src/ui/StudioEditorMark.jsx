/* 写作后台「活字工坊」统一 1.48px 单色精密线性制图图标（viewBox 0 0 16 16） */
const ICONS = {
  back: <path d="M10 12L5.5 8 10 4M6 8h8.5" />,
  close: <path d="M4 4l8 8M12 4l-8 8" />,
  settings: (
    <>
      <path d="M2.5 4.5h11M2.5 8h11M2.5 11.5h11" />
      <circle cx="5.5" cy="4.5" r="1.45" fill="var(--lp-paper, var(--mono-paper))" />
      <circle cx="10.5" cy="8" r="1.45" fill="var(--lp-paper, var(--mono-paper))" />
      <circle cx="6.5" cy="11.5" r="1.45" fill="var(--lp-paper, var(--mono-paper))" />
    </>
  ),
  image: (
    <>
      <rect x="2" y="3" width="12" height="10" rx="1" />
      <circle cx="5.5" cy="6.2" r="1" />
      <path d="M2.5 11.5l3.3-3.2 2.2 2.2 1.8-1.8 3.7 2.8" />
    </>
  ),
  file: (
    <>
      <path d="M4 2.5h5l3 3v8H4z" />
      <path d="M9 2.5v3h3M6 8.5h4M6 11h3" />
    </>
  ),
  heading: <path d="M2.5 3.5v9M8.5 3.5v9M2.5 8h6M11 7.2c.5-.8 1.6-1 2.2-.3.6.6.4 1.5-.3 2.2L11 12h2.8" />,
  bold: <path d="M4.5 3.5h4.2a2.2 2.2 0 0 1 0 4.4H4.5zM4.5 7.9h4.8a2.3 2.3 0 0 1 0 4.6H4.5z" />,
  italic: <path d="M9.8 3.5L6.2 12.5M6.8 3.5h4.5M4.7 12.5h4.5" />,
  quote: <path d="M3.5 7.5h3v4h-3v-4c0-2 1-3.2 2.5-4M9.5 7.5h3v4h-3v-4c0-2 1-3.2 2.5-4" />,
  code: <path d="M5.5 4.5L2 8l3.5 3.5M10.5 4.5L14 8l-3.5 3.5M8.8 3.5l-1.6 9" />,
  math: <path d="M12.5 3.5H4l4.5 4.5L4 12.5h8.5" />,
  notebook: (
    <>
      <rect x="3" y="2.5" width="10" height="11" rx="1" />
      <path d="M6 2.5v11M2 5.5h2M2 8h2M2 10.5h2M8.5 6h2.5M8.5 8.5h2.5" />
    </>
  ),
  list: <path d="M3 4.5h.01M3 8h.01M3 11.5h.01M6.2 4.5h7.3M6.2 8h7.3M6.2 11.5h7.3" />,
  ordered: <path d="M3 3.2v3.2M2.3 6.4h1.5M2.2 10c0-1.1 2-1.1 2 0 0 .8-1.9 1.7-2 2.5h2.2M6.8 4.8h6.7M6.8 11.2h6.7" />,
  link: <path d="M6.8 9.2l2.4-2.4M5 11a2.5 2.5 0 0 1 0-3.5l1.5-1.5a2.5 2.5 0 0 1 3.5 0M11 5a2.5 2.5 0 0 1 0 3.5l-1.5 1.5a2.5 2.5 0 0 1-3.5 0" />,
  unlink: <path d="M5 11a2.4 2.4 0 0 1 0-3.4l1.2-1.2M11 5a2.4 2.4 0 0 1 0 3.4l-1.2 1.2M3 3l10 10" />,
  continue: <path d="M4 4v4.5a2 2 0 0 0 2 2h6.5M10 8l2.5 2.5L10 13" />,
  trash: <path d="M3 4.5h10M6 4.5V3h4v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5M6.8 7v4M9.2 7v4" />,
  search: (
    <>
      <circle cx="7.2" cy="7.2" r="4.5" />
      <path d="M10.8 10.8L14 14" />
    </>
  ),
  tag: (
    <>
      <path d="M2.5 8.2V3.5a1 1 0 0 1 1-1h4.7l5.3 5.3a1 1 0 0 1 0 1.4l-4.3 4.3a1 1 0 0 1-1.4 0L2.5 8.2z" />
      <circle cx="5.7" cy="5.7" r=".9" fill="currentColor" stroke="none" />
    </>
  ),
  archive: <path d="M3.2 6v6.8a1 1 0 0 0 1 1h7.6a1 1 0 0 0 1-1V6M2.2 3h11.6v3H2.2zM6.5 9h3" />,
  article: <path d="M4 2.5h8a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1zM6 6h4M6 8.5h4M6 11h2.6" />,
  viewfinder: <path d="M2.5 3.5h11v9h-11zM8 3.5v9" />,
  check: <path d="M3.5 8.5l3 3 6-6.5" />,
  more: <path d="M3.5 8h.01M8 8h.01M12.5 8h.01" strokeWidth="2.2" />,
  plus: <path d="M8 3.2v9.6M3.2 8h9.6" />,
  upRight: <path d="M5 11L11 5M6 5h5v5" />,
  right: <path d="M3.5 8h9M9 4.5L12.5 8 9 11.5" />,
  left: <path d="M12.5 8h-9M7 4.5L3.5 8 7 11.5" />,
  chevron: <path d="M4.5 6.2L8 9.8l3.5-3.6" />,
  command: <path d="M5.5 5.5a1.5 1.5 0 1 1 1.5-1.5v8a1.5 1.5 0 1 1-1.5-1.5h5a1.5 1.5 0 1 1-1.5 1.5V4a1.5 1.5 0 1 1 1.5 1.5z" />,
  rail: (
    <>
      <rect x="2" y="3" width="12" height="10" rx="1" />
      <path d="M6 3v10" />
    </>
  ),
  focus: (
    <>
      <circle cx="8" cy="8" r="4.8" />
      <circle cx="8" cy="8" r="1.4" fill="currentColor" stroke="none" />
    </>
  ),
  clock: (
    <>
      <circle cx="8" cy="8" r="5.5" />
      <path d="M8 4.8V8l2.3 1.4" />
    </>
  ),
}

export function StudioEditorMark({ name, size = 16, className = '' }) {
  const shapes = ICONS[name]
  if (!shapes) return null
  return (
    <svg
      className={className ? `editor-mark ${className}` : 'editor-mark'}
      data-mark={name}
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.48"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {shapes}
    </svg>
  )
}
