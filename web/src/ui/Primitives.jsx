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

export function Sticker() {
  return (
    <span className="sticker" aria-hidden="true">
      <svg viewBox="0 0 100 100" focusable="false">
        <path fill="currentColor" d="M18 51c0-13 6-24 17-29 8-4 12-8 16-14 2 9 6 12 14 15 15 6 22 16 21 30-1 19-15 31-35 31-16 0-33-9-33-33Z" />
        <path className="sticker__face" d="M35 49h1m26 0h1m-24 12c5 7 16 7 21 0" fill="none" strokeWidth="4" strokeLinecap="round" />
        <path className="sticker__grain" d="m27 38 2-4m4-4 3-1m34 9 3 3M23 53l1 3m50 8 3-2m-4 8 3-1M31 69l4 3m6 2 5 1m13-2 3-1" fill="none" strokeWidth="2" strokeLinecap="round" />
      </svg>
    </span>
  )
}

export function State({ children, kind = 'empty' }) {
  return <div className={`state state--${kind}`} role={kind === 'error' ? 'alert' : 'status'}>{children}</div>
}
