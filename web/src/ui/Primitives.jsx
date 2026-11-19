import { useId } from 'react'

export function Button({ variant = 'primary', className = '', type = 'button', ...props }) {
  return <button type={type} className={`button button--${variant} ${className}`} {...props} />
}

export function Pill({ children, className = '', ...props }) {
  return (
    <Button className={`pill ${className}`} {...props}>
      <span>{children}</span>
      <span className="pill__arrow" aria-hidden="true">→</span>
    </Button>
  )
}

export function Chip({ children, ...props }) {
  return <Button variant="quiet" {...props}>{children}</Button>
}

export function TextField({ label, id, error, end, ...props }) {
  const localId = useId()
  const inputId = id || localId
  return (
    <div className="field">
      <label htmlFor={inputId}>{label}</label>
      <div className="field__input">
        <input
          id={inputId}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${inputId}-error` : undefined}
          {...props}
        />
        {end}
      </div>
      {error && <p className="field__error" id={`${inputId}-error`}>{error}</p>}
    </div>
  )
}

export function PhotoFrame({ src, alt = '', ratio = 'landscape', className = '', ...props }) {
  return (
    <div className={`photo-frame photo-frame--${ratio} ${className}`}>
      {src && <img src={src} alt={alt} decoding="async" {...props} />}
    </div>
  )
}

export function Row({ title, detail }) {
  return (
    <li className="record-row">
      <span>{title}</span>
      {detail && <small>{detail}</small>}
    </li>
  )
}

/* 版画颗粒模切贴纸：笔记本（来自 paper-story-ui 贴纸库，D-023 变更后不再用墨团） */
export function NotebookSticker({ className = '', tilt = '-8deg' }) {
  const grain = useId()
  const stipple = useId()
  return (
    <span className={`sticker ${className}`} style={{ '--sticker-tilt': tilt }} aria-hidden="true">
      <svg viewBox="0 0 92 108" fill="none" focusable="false" filter={`url(#${grain})`}>
        <defs>
          <filter id={grain} x="-12%" y="-12%" width="124%" height="124%">
            <feTurbulence type="fractalNoise" baseFrequency="1.15" numOctaves="3" seed="7" result="noise" />
            <feColorMatrix in="noise" type="matrix" values="0 0 0 0 0.08  0 0 0 0 0.08  0 0 0 0 0.07  0 0 0 0.24 0" result="grain" />
            <feComposite operator="in" in="grain" in2="SourceGraphic" result="clipped" />
            <feBlend mode="multiply" in="SourceGraphic" in2="clipped" />
          </filter>
          <pattern id={stipple} width="4" height="4" patternUnits="userSpaceOnUse">
            <circle cx="1.2" cy="1.2" r=".65" fill="rgba(245,243,235,.26)" />
            <circle cx="3.2" cy="3.0" r=".45" fill="rgba(245,243,235,.18)" />
          </pattern>
        </defs>
        <rect x="7" y="5" width="78" height="98" rx="13" fill="#FAF8F0" stroke="#ECD053" strokeWidth="5.5" />
        <rect x="11" y="9" width="70" height="90" rx="9" fill="#181817" />
        <rect x="11" y="9" width="70" height="90" rx="9" fill={`url(#${stipple})`} />
        <rect x="15" y="13" width="62" height="82" rx="6" fill="#FAF8F0" />
        <circle cx="26" cy="26" r="2.5" fill="#141414" />
        <line x1="33" y1="26" x2="66" y2="26" stroke="#141414" strokeWidth="3.2" strokeLinecap="round" />
        <line x1="24" y1="41" x2="67" y2="41" stroke="#141414" strokeWidth="2.6" strokeLinecap="round" />
        <line x1="24" y1="54" x2="64" y2="54" stroke="#141414" strokeWidth="2.6" strokeLinecap="round" />
        <path d="M24 70C31 66 38 74 46 68C52 64 58 72 66 67" stroke="#DF3E2D" strokeWidth="2.6" strokeLinecap="round" />
      </svg>
    </span>
  )
}

export function State({ children, kind = 'empty' }) {
  return <div className={`state state--${kind}`} role={kind === 'error' ? 'alert' : 'status'}>{children}</div>
}
