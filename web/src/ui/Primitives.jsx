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

/*
 * 版画颗粒模切贴纸（D-038）：映是照片，墨是文字。
 * 四层结构照 paper-story-ui 的贴纸库：米白模切底 → 炭黑主体 → 网点 → 细节。
 */
function StickerFrame({ className, tilt, viewBox, label, children }) {
  const grain = useId()
  const stipple = useId()
  return (
    <span className={`sticker ${className}`} style={{ '--sticker-tilt': tilt }} aria-hidden="true" data-sticker={label}>
      <svg viewBox={viewBox} fill="none" focusable="false" filter={`url(#${grain})`}>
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
        {children(`url(#${stipple})`)}
      </svg>
    </span>
  )
}

/* 映：一台旁轴胶片相机。首屏照片和夜章短片里出现的是同一台（docs/HOME.md 的图片清单） */
export function CameraSticker({ className = '', tilt = '-8deg' }) {
  return (
    <StickerFrame className={`sticker--camera ${className}`} tilt={tilt} viewBox="0 0 152 112" label="camera">
      {(stipple) => (
        <>
          <path d="M20 22C30 18 44 19 52 20L97 20C100 12 117 11 120 19C131 19 141 23 145 34C149 50 148 81 143 95C139 105 120 107 76 107C34 107 14 106 9 95C4 81 4 48 8 34C10 27 14 24 20 22Z" fill="#FAF8F0" stroke="#141414" strokeWidth="2.4" strokeLinejoin="round" />
          <rect x="101" y="14" width="16" height="10" rx="4" fill="#141414" />
          <rect x="24" y="17" width="22" height="8" rx="4" fill="#FAF8F0" stroke="#141414" strokeWidth="2.2" />
          <rect x="14" y="26" width="124" height="74" rx="16" fill="#181817" />
          <rect x="14" y="26" width="124" height="74" rx="16" fill={stipple} />
          <rect x="98" y="35" width="28" height="15" rx="4.5" fill="#FAF8F0" stroke="#141414" strokeWidth="2.2" />
          <path d="M103 39L109 39" stroke="#141414" strokeWidth="2" strokeLinecap="round" />
          <rect x="24" y="36" width="13" height="9" rx="3" fill="#FAF8F0" />
          <circle cx="66" cy="66" r="27" fill="#FAF8F0" stroke="#141414" strokeWidth="2.6" />
          <circle cx="66" cy="66" r="20.5" fill="#181817" />
          <circle cx="66" cy="66" r="14" fill="#FAF8F0" />
          <circle cx="66" cy="66" r="10" fill="#141414" />
          <circle cx="62.2" cy="62.2" r="3" fill="#FAF8F0" />
          <circle cx="119" cy="66" r="3.6" fill="#DF3E2D" />
        </>
      )}
    </StickerFrame>
  )
}

export function NibSticker({ className = '', tilt = '-8deg', dotColor = '#0085FC', dotRadius = 3.5 }) {
  const body = 'M59 15C51 25 34 43 24 58L34 84V106Q34 111 40 111H78Q84 111 84 106V84L94 58C84 43 67 25 59 15Z'
  return (
    <StickerFrame className={`sticker--nib ${className}`} tilt={tilt} viewBox="0 0 118 124" label="nib">
      {(stipple) => (
        <>
          <path d="M59 4C48 17 26 40 15 57L25 86V108Q25 120 37 120H81Q93 120 93 108V86L103 57C92 40 70 17 59 4Z"
            fill="#FAF8F0" stroke="#141414" strokeWidth="2.4" strokeLinejoin="round" />
          <path d={body} fill="#181817" />
          <path d={body} fill={stipple} />
          <path d="M59 16V57M36 58C40 51 46 44 50 40M43 91H75M43 97H75M47 103H71"
            stroke="#FAF8F0" strokeWidth="2.5" strokeLinecap="round" />
          <circle cx="59" cy="59" r="7.5" fill="#FAF8F0" />
          <circle cx="77" cy="78" r={dotRadius} fill={dotColor} />
        </>
      )}
    </StickerFrame>
  )
}

/* 墨：一滴墨。首页骑在昼夜分界线上，写作后台放在标题旁，写作页顶栏状态胶囊以蜡笔点色标示存稿状态 */
export function InkDropSticker({ className = '', tilt = '8deg', dotColor = '#DF3E2D', dotRadius = 5 }) {
  return (
    <StickerFrame className={`sticker--ink ${className}`} tilt={tilt} viewBox="0 0 100 124" label="ink">
      {(stipple) => (
        <>
          <path d="M50 4C56 13 71 32 82 50C92 66 96 77 95 88C93 108 74 120 50 120C26 120 7 108 5 88C4 77 8 66 18 50C29 32 44 13 50 4Z" fill="#FAF8F0" stroke="#141414" strokeWidth="2.6" strokeLinejoin="round" />
          <path d="M50 17C55 25 67 41 75 55C83 68 86 77 85 86C84 101 69 110 50 110C31 110 16 101 15 86C14 77 17 68 25 55C33 41 45 25 50 17Z" fill="#181817" />
          <path d="M50 17C55 25 67 41 75 55C83 68 86 77 85 86C84 101 69 110 50 110C31 110 16 101 15 86C14 77 17 68 25 55C33 41 45 25 50 17Z" fill={stipple} />
          <path d="M30 84C30 74 35 64 41 56" stroke="#FAF8F0" strokeWidth="4" strokeLinecap="round" />
          <circle cx="62" cy="92" r={dotRadius} fill={dotColor} />
        </>
      )}
    </StickerFrame>
  )
}

export function KeyCombo({ keys, className = '' }) {
  if (!keys?.length) return null
  return (
    <span className={`studio-keycombo ${className}`.trim()} aria-hidden="true">
      {keys.map((key) => <kbd key={key} className="studio-keycap">{key}</kbd>)}
    </span>
  )
}

export function State({ children, kind = 'empty' }) {
  return <div className={`state state--${kind}`} role={kind === 'error' ? 'alert' : 'status'}>{children}</div>
}
