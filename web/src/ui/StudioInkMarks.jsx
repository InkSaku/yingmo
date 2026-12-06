import { useId } from 'react'

/*
 * 映墨写作页专属粗墨书页木刻标（D-046，承接 ink-wit-poster 画风）：
 * 2.6–4.2px 手绘粗墨轮廓 + 木刻斜线阴影 + 暖白纸底 + 每枚一处克制的亮蓝（#0085FC）巧思点睛。
 * 绝不使用 1.45px 细线通用图标库样式；每个需要斜线影线的图标用 useId() 隔离 pattern id。
 */
export function StudioInkMark({ name, size = 28, className = '' }) {
  const hatchId = useId()
  const hatchUrl = `url(#${hatchId})`
  const isZoom = name === 'zoom-in' || name === 'zoom-out'
  const needsHatch =
    isZoom ||
    name === 'image' ||
    name === 'bold' ||
    name === 'quote' ||
    name === 'code' ||
    name === 'notebook' ||
    name === 'trash' ||
    name === 'article' ||
    name === 'film' ||
    name === 'archive' ||
    name === 'tag' ||
    name === 'calendar' ||
    name === 'close' ||
    name === 'copy' ||
    name === 'flip' ||
    name === 'check' ||
    name === 'inbox' ||
    name === 'plus' ||
    name === 'plug-off' ||
    name === 'notice'

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 44 44"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className={`studio-ink-mark ${className}`.trim()}
    >
      {needsHatch && (
        <defs>
          <pattern id={hatchId} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(-38)">
            <line x1="0" y1="0" x2="0" y2="5" stroke="#141414" strokeWidth="1.35" strokeOpacity=".85" />
          </pattern>
        </defs>
      )}

      {name === 'back' && (
        <>
          <path d="M33 22H12" stroke="#141414" strokeWidth="3.4" strokeLinecap="round" />
          <path d="M20 13.5L11 22L20 30.5" stroke="#141414" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="33" cy="22" r="3" fill="#0085FC" stroke="#141414" strokeWidth="1.8" />
        </>
      )}

      {name === 'settings' && (
        <>
          <line x1="8" y1="13" x2="36" y2="13" stroke="#141414" strokeWidth="3" strokeLinecap="round" />
          <line x1="8" y1="22.5" x2="36" y2="22.5" stroke="#141414" strokeWidth="3" strokeLinecap="round" />
          <line x1="8" y1="32" x2="36" y2="32" stroke="#141414" strokeWidth="3" strokeLinecap="round" />
          <circle cx="17" cy="13" r="4.2" fill="#FAF8F0" stroke="#141414" strokeWidth="2.6" />
          <circle cx="28" cy="22.5" r="4.4" fill="#0085FC" stroke="#141414" strokeWidth="2.4" />
          <circle cx="15" cy="32" r="4.2" fill="#FAF8F0" stroke="#141414" strokeWidth="2.6" />
        </>
      )}

      {name === 'image' && (
        <>
          <rect x="8" y="10" width="31" height="27" rx="4" fill={hatchUrl} />
          <path
            d="M5 10C5 7.5 7 6 10 6H34C37 6 38.5 8 38.5 11V31C38.5 34 36.5 35.5 33.5 35.5H10C7 35.5 5 33.8 5 31V10Z"
            fill="#FAF8F0"
            stroke="#141414"
            strokeWidth="3.2"
            strokeLinejoin="round"
          />
          <circle cx="29" cy="14.5" r="4.2" fill="#0085FC" stroke="#141414" strokeWidth="2" />
          <path d="M6.5 31L15.5 19.5L22.5 27L27.5 22.5L37 31.5V34H6.5V31Z" fill="#141414" />
          <path d="M13 28.5L16.5 24" stroke="#FAF8F0" strokeWidth="2.2" strokeLinecap="round" />
        </>
      )}

      {name === 'heading' && (
        <>
          <path d="M31 7H38V24L34.5 21L31 24V7Z" fill="#0085FC" stroke="#141414" strokeWidth="2.2" strokeLinejoin="round" />
          <path d="M8 9H17M8 35H17M22 9H31M22 35H31" stroke="#141414" strokeWidth="2.6" strokeLinecap="round" />
          <path d="M12.5 9.5V34.5M26.5 9.5V34.5M12.5 22H26.5" stroke="#141414" strokeWidth="4.2" strokeLinecap="round" />
          <path d="M7 39H37" stroke="#141414" strokeWidth="2.2" strokeLinecap="round" />
        </>
      )}

      {name === 'bold' && (
        <>
          <path
            d="M15 11H28C33.5 11 36.5 14 36.5 18.5C36.5 21.8 34.4 24 31.5 25C35.2 26 38 28.8 38 33C38 37.8 34 40 28 40H15V11Z"
            fill={hatchUrl}
          />
          <path
            d="M10 7H24.5C30 7 33 10 33 14.5C33 18 30.8 20.2 27.6 21C31.5 22 34.5 24.8 34.5 29.2C34.5 34.2 30.5 37 24.5 37H10V7Z"
            fill="#141414"
            stroke="#141414"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path
            d="M18 13.5H23.2C25.2 13.5 26.3 14.4 26.3 16C26.3 17.6 25.2 18.6 23.2 18.6H18V13.5ZM18 24.2H24C26.4 24.2 27.6 25.4 27.6 27.4C27.6 29.4 26.4 30.6 24 30.6H18V24.2Z"
            fill="#FAF8F0"
          />
          <circle cx="34.2" cy="10.2" r="3.4" fill="#0085FC" stroke="#141414" strokeWidth="1.9" />
        </>
      )}

      {name === 'italic' && (
        <>
          <path d="M18 9H33M11 35H26" stroke="#141414" strokeWidth="3" strokeLinecap="round" />
          <path d="M26 9.5L18 34.5" stroke="#141414" strokeWidth="4.4" strokeLinecap="round" />
          <path d="M30 12L22 37" stroke="#141414" strokeWidth="2" strokeLinecap="round" strokeDasharray="2.5 3.5" />
          <path
            d="M31 31C32.8 28.2 35.5 30 35 33C34.6 35.4 31.8 36.2 30.5 34.6C29.7 33.6 30 32.2 31 31Z"
            fill="#0085FC"
            stroke="#141414"
            strokeWidth="1.8"
          />
        </>
      )}

      {name === 'quote' && (
        <>
          <path
            d="M9 22C9 14.5 13.5 10 20 9V14.5C16.8 15.2 15.4 17.5 15.4 20.5H20.5V34H8.5V22H9Z"
            fill="#141414"
            stroke="#141414"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <path
            d="M24 22C24 14.5 28.5 10 35 9V14.5C31.8 15.2 30.4 17.5 30.4 20.5H35.5V34H23.5V22H24Z"
            fill="#FAF8F0"
            stroke="#141414"
            strokeWidth="2.6"
            strokeLinejoin="round"
          />
          <path d="M25 22H34V32.5H25V22Z" fill={hatchUrl} />
          <circle cx="14.5" cy="27.2" r="2.6" fill="#0085FC" />
        </>
      )}

      {name === 'code' && (
        <>
          <rect x="8" y="10" width="32" height="28" rx="5" fill={hatchUrl} />
          <rect x="4.5" y="7" width="34" height="28" rx="5" fill="#FAF8F0" stroke="#141414" strokeWidth="2.8" />
          <path d="M4.5 12C4.5 9.2 6.8 7 9.5 7H33.5C36.2 7 38.5 9.2 38.5 12V15H4.5V12Z" fill="#141414" />
          <circle cx="10" cy="11" r="1.4" fill="#FAF8F0" />
          <circle cx="15" cy="11" r="1.4" fill="#FAF8F0" />
          <path d="M11 21L17.5 25.5L11 30" stroke="#141414" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
          <rect x="21.5" y="21" width="9.5" height="9" rx="1.5" fill="#0085FC" stroke="#141414" strokeWidth="2" />
        </>
      )}

      {name === 'math' && (
        <>
          <path
            d="M35 12H15L26 24L15 36H35"
            stroke="#141414"
            strokeWidth="2"
            strokeOpacity=".28"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M32 9H11L22.5 22L11 35H32"
            stroke="#141414"
            strokeWidth="3.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path d="M32 9V14M32 30V35" stroke="#141414" strokeWidth="3.2" strokeLinecap="round" />
          <circle cx="32.5" cy="22" r="3.6" fill="#0085FC" stroke="#141414" strokeWidth="2" />
        </>
      )}

      {name === 'notebook' && (
        <>
          <rect x="12" y="9" width="26" height="31" rx="4" fill={hatchUrl} />
          <rect x="9" y="6" width="26" height="31" rx="4" fill="#FAF8F0" stroke="#141414" strokeWidth="2.8" />
          <path d="M5.5 13H12M5.5 21.5H12M5.5 30H12" stroke="#141414" strokeWidth="3" strokeLinecap="round" />
          <rect x="15" y="12.5" width="14" height="9.5" rx="2" fill="#0085FC" stroke="#141414" strokeWidth="2" />
          <path d="M20.5 15.2L24.5 17.3L20.5 19.4V15.2Z" fill="#FAF8F0" />
          <line x1="15.5" y1="27.5" x2="29" y2="27.5" stroke="#141414" strokeWidth="2.6" strokeLinecap="round" />
          <line x1="15.5" y1="32" x2="24" y2="32" stroke="#141414" strokeWidth="2.4" strokeLinecap="round" />
        </>
      )}

      {name === 'link' && (
        <>
          <path d="M18 16H13C9.1 16 6 19.1 6 23C6 26.9 9.1 30 13 30H18" stroke="#141414" strokeWidth="3.2" strokeLinecap="round" />
          <path d="M26 16H31C34.9 16 38 19.1 38 23C38 26.9 34.9 30 31 30H26" stroke="#141414" strokeWidth="3.2" strokeLinecap="round" />
          <line x1="15.5" y1="23" x2="28.5" y2="23" stroke="#141414" strokeWidth="3.2" strokeLinecap="round" />
          <circle cx="22" cy="23" r="3.6" fill="#0085FC" stroke="#141414" strokeWidth="2" />
        </>
      )}

      {name === 'list' && (
        <>
          <circle cx="10.5" cy="12" r="3.6" fill="#0085FC" stroke="#141414" strokeWidth="2" />
          <line x1="18.5" y1="12" x2="37" y2="12" stroke="#141414" strokeWidth="3.2" strokeLinecap="round" />
          <circle cx="10.5" cy="22.5" r="3" fill="#141414" />
          <line x1="18.5" y1="22.5" x2="34.5" y2="22.5" stroke="#141414" strokeWidth="3.2" strokeLinecap="round" />
          <circle cx="10.5" cy="33" r="3" fill="#141414" />
          <line x1="18.5" y1="33" x2="29.5" y2="33" stroke="#141414" strokeWidth="3.2" strokeLinecap="round" />
        </>
      )}

      {name === 'ordered' && (
        <>
          <rect x="6.5" y="7.5" width="9" height="9" rx="2.2" fill="#0085FC" stroke="#141414" strokeWidth="1.9" />
          <path d="M11 10V14.2" stroke="#FAF8F0" strokeWidth="2.1" strokeLinecap="round" />
          <line x1="20" y1="12" x2="37" y2="12" stroke="#141414" strokeWidth="3.2" strokeLinecap="round" />
          <path d="M8.5 21C8.5 19.8 9.6 19 11 19C12.3 19 13.3 19.7 13.3 20.8C13.3 21.9 12.2 22.6 9.5 24.4H13.8" stroke="#141414" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          <line x1="20" y1="22.5" x2="34.5" y2="22.5" stroke="#141414" strokeWidth="3.2" strokeLinecap="round" />
          <path d="M8.8 30.2C9.5 29.6 10.6 29.5 11.6 29.8C12.7 30.1 13.1 31 12.4 31.8C13.3 32.3 13.3 33.7 12.1 34.4C11 35 9.5 34.9 8.6 34.2" stroke="#141414" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
          <line x1="20" y1="33" x2="30" y2="33" stroke="#141414" strokeWidth="3.2" strokeLinecap="round" />
        </>
      )}

      {name === 'continue' && (
        <>
          <path
            d="M11 11V24C11 27.6 13.8 30 17.4 30H33"
            stroke="#141414"
            strokeWidth="3.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M26 22.5L33.5 30L26 37.5"
            stroke="#141414"
            strokeWidth="3.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="11" cy="11" r="3.6" fill="#0085FC" stroke="#141414" strokeWidth="2" />
        </>
      )}

      {name === 'trash' && (
        <>
          <path
            d="M16.5 14V10.5C16.5 8.8 17.8 7.5 19.5 7.5H24.5C26.2 7.5 27.5 8.8 27.5 10.5V14"
            stroke="#141414"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M12.5 14.5L14.8 35.8C15 37.5 16.4 38.5 18.1 38.5H25.9C27.6 38.5 29 37.5 29.2 35.8L31.5 14.5H12.5Z"
            fill="#FAF8F0"
            stroke="#141414"
            strokeWidth="3"
            strokeLinejoin="round"
          />
          <path d="M23.5 15.5H30.3L28.3 37H23.5V15.5Z" fill={hatchUrl} />
          <line x1="8.5" y1="14" x2="35.5" y2="14" stroke="#141414" strokeWidth="3.4" strokeLinecap="round" />
          <line x1="18.8" y1="20.5" x2="19.5" y2="32.5" stroke="#141414" strokeWidth="2.8" strokeLinecap="round" />
          <line x1="25.2" y1="20.5" x2="24.5" y2="32.5" stroke="#141414" strokeWidth="2.8" strokeLinecap="round" />
        </>
      )}

      {name === 'search' && (
        <>
          <line x1="27.5" y1="27.5" x2="36.5" y2="36.5" stroke="#141414" strokeWidth="4.4" strokeLinecap="round" />
          <circle cx="19.5" cy="19.5" r="11.2" fill="#FAF8F0" stroke="#141414" strokeWidth="3.2" />
          <circle cx="23.2" cy="15.8" r="3" fill="#0085FC" stroke="#141414" strokeWidth="1.9" />
          <path d="M13.5 23C12.2 21 12 18.2 13 15.8" stroke="#141414" strokeWidth="2.1" strokeLinecap="round" />
        </>
      )}

      {name === 'unlink' && (
        <>
          <path d="M16.5 16H12C8.7 16 6 18.7 6 22C6 25.3 8.7 28 12 28H16.5" stroke="#141414" strokeWidth="3.2" strokeLinecap="round" />
          <path d="M27.5 16H32C35.3 16 38 18.7 38 22C38 25.3 35.3 28 32 28H27.5" stroke="#141414" strokeWidth="3.2" strokeLinecap="round" />
          <line x1="26" y1="10.5" x2="18" y2="33.5" stroke="#141414" strokeWidth="3" strokeLinecap="round" />
          <line x1="14.5" y1="10.5" x2="16.5" y2="12.5" stroke="#141414" strokeWidth="2.4" strokeLinecap="round" />
          <line x1="27.5" y1="31.5" x2="29.5" y2="33.5" stroke="#141414" strokeWidth="2.4" strokeLinecap="round" />
        </>
      )}

      {name === 'viewfinder' && (
        <>
          <path d="M9 17.5V11C9 9.8 9.9 9 11.1 9H17.5" stroke="#141414" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M35 17.5V11C35 9.8 34.1 9 32.9 9H26.5" stroke="#141414" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M9 26.5V33C9 34.2 9.9 35 11.1 35H17.5" stroke="#141414" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M35 26.5V33C35 34.2 34.1 35 32.9 35H26.5" stroke="#141414" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="22" cy="22" r="4.8" fill="#0085FC" stroke="#141414" strokeWidth="2.2" />
        </>
      )}

      {name === 'article' && (
        <>
          <rect x="11" y="10" width="27" height="30" rx="4" fill={hatchUrl} />
          <rect x="7.5" y="6.5" width="27" height="30" rx="4" fill="#FAF8F0" stroke="#141414" strokeWidth="3" strokeLinejoin="round" />
          <path d="M23.5 6.5H30.5V20.5L27 17.6L23.5 20.5V6.5Z" fill="#0085FC" stroke="#141414" strokeWidth="2.1" strokeLinejoin="round" />
          <line x1="13" y1="25.5" x2="29" y2="25.5" stroke="#141414" strokeWidth="2.8" strokeLinecap="round" />
          <line x1="13" y1="31" x2="24" y2="31" stroke="#141414" strokeWidth="2.6" strokeLinecap="round" />
        </>
      )}

      {name === 'film' && (
        <>
          <rect x="8.5" y="11" width="31" height="25.5" rx="4" fill={hatchUrl} />
          <rect x="5" y="8" width="31" height="25.5" rx="4" fill="#FAF8F0" stroke="#141414" strokeWidth="3.2" strokeLinejoin="round" />
          <path d="M5 12C5 9.8 6.8 8 9 8H11.8V33.5H9C6.8 33.5 5 31.7 5 29.5V12Z" fill="#141414" />
          <path d="M29.2 8H32C34.2 8 36 9.8 36 12V29.5C36 31.7 34.2 33.5 32 33.5H29.2V8Z" fill="#141414" />
          <rect x="7" y="11.4" width="3.1" height="3.1" rx=".5" fill="#FAF8F0" />
          <rect x="7" y="19.2" width="3.1" height="3.1" rx=".5" fill="#FAF8F0" />
          <rect x="7" y="27" width="3.1" height="3.1" rx=".5" fill="#FAF8F0" />
          <rect x="31" y="11.4" width="3.1" height="3.1" rx=".5" fill="#FAF8F0" />
          <rect x="31" y="19.2" width="3.1" height="3.1" rx=".5" fill="#FAF8F0" />
          <rect x="31" y="27" width="3.1" height="3.1" rx=".5" fill="#FAF8F0" />
          <path d="M17.2 14.8L26.2 20.75L17.2 26.7Z" fill="#0085FC" stroke="#141414" strokeWidth="2.4" strokeLinejoin="round" />
        </>
      )}

      {name === 'archive' && (
        <>
          <rect x="9.5" y="14" width="29" height="24" rx="3.5" fill={hatchUrl} />
          <rect x="6" y="12.5" width="29.5" height="23" rx="3.5" fill="#FAF8F0" stroke="#141414" strokeWidth="3.2" strokeLinejoin="round" />
          <path d="M4.5 10.2C4.5 8.2 6 6.8 8 6.8H33.5C35.5 6.8 37 8.2 37 10.2V14H4.5V10.2Z" fill="#141414" stroke="#141414" strokeWidth="2.2" strokeLinejoin="round" />
          <line x1="9.5" y1="10.4" x2="18" y2="10.4" stroke="#FAF8F0" strokeWidth="2.2" strokeLinecap="round" />
          <rect x="13.5" y="19.5" width="14.5" height="9.2" rx="2" fill="#0085FC" stroke="#141414" strokeWidth="2.1" strokeLinejoin="round" />
          <line x1="17.4" y1="24.1" x2="24.1" y2="24.1" stroke="#FAF8F0" strokeWidth="2" strokeLinecap="round" />
        </>
      )}

      {name === 'tag' && (
        <>
          <path d="M11.5 10.5H23.5L38 25L26 37L11.5 22.5V10.5Z" fill={hatchUrl} />
          <path
            d="M7.5 8.8C7.5 7.2 8.7 6 10.3 6H21.2L35.4 20.2C36.5 21.3 36.5 23.1 35.4 24.2L24.2 35.4C23.1 36.5 21.3 36.5 20.2 35.4L7.5 22.7V8.8Z"
            fill="#FAF8F0"
            stroke="#141414"
            strokeWidth="2.8"
            strokeLinejoin="round"
          />
          <circle cx="15" cy="13.5" r="3.6" fill="#0085FC" stroke="#141414" strokeWidth="2.1" />
          <line x1="16.5" y1="23.5" x2="23.5" y2="16.5" stroke="#141414" strokeWidth="2.5" strokeLinecap="round" />
          <line x1="20.8" y1="27.6" x2="26.5" y2="21.9" stroke="#141414" strokeWidth="2.3" strokeLinecap="round" />
        </>
      )}

      {name === 'calendar' && (
        <>
          <rect x="10" y="12.5" width="28.5" height="26.5" rx="4" fill={hatchUrl} />
          <rect x="6.5" y="9.5" width="28.5" height="26.5" rx="4" fill="#FAF8F0" stroke="#141414" strokeWidth="2.8" strokeLinejoin="round" />
          <path d="M6.5 13.5C6.5 11.3 8.3 9.5 10.5 9.5H31C33.2 9.5 35 11.3 35 13.5V17.5H6.5V13.5Z" fill="#141414" />
          <line x1="14" y1="5.5" x2="14" y2="12.5" stroke="#141414" strokeWidth="3.2" strokeLinecap="round" />
          <line x1="27.5" y1="5.5" x2="27.5" y2="12.5" stroke="#141414" strokeWidth="3.2" strokeLinecap="round" />
          <rect x="11.5" y="21.5" width="5.2" height="4.5" rx="1" fill="#141414" />
          <rect x="11.5" y="28.5" width="5.2" height="4" rx="1" fill="#141414" fillOpacity=".35" />
          <rect x="20.5" y="21.5" width="9.5" height="9.5" rx="2" fill="#0085FC" stroke="#141414" strokeWidth="2.1" strokeLinejoin="round" />
        </>
      )}

      {name === 'close' && (
        <>
          <path d="M11 11L33 33M32 11.5L11.5 32.5" transform="translate(3.4 2)" stroke={hatchUrl} strokeWidth="7.6" strokeLinecap="round" />
          <path d="M11 11L33 33M32 11.5L11.5 32.5" stroke="#FAF8F0" strokeWidth="7.4" strokeLinecap="round" />
          <path d="M11 11L33 33M32 11.5L11.5 32.5" stroke="#141414" strokeWidth="4.2" strokeLinecap="round" />
          <circle cx="22" cy="22" r="4.7" fill="#0085FC" stroke="#141414" strokeWidth="1.9" />
        </>
      )}

      {isZoom && (
        <>
          <circle cx="21.8" cy="22" r="13.5" fill={hatchUrl} />
          <path d="M29.4 28L40.4 37L36.4 41.5L25.9 32Z" fill={hatchUrl} />
          <path d="M27 25.5L38 34.5L34 39L23.5 29.5Z" fill="#0085FC" stroke="#141414" strokeWidth="2.4" strokeLinejoin="round" />
          <circle cx="19" cy="19" r="12.5" fill="#FAF8F0" stroke="#141414" strokeWidth="3.3" />
          <path d="M13 19H25" stroke="#141414" strokeWidth="3.2" strokeLinecap="round" />
          {name === 'zoom-in' && (
            <path d="M19 13V25" stroke="#141414" strokeWidth="3.2" strokeLinecap="round" />
          )}
        </>
      )}

      {/* 翻面（D-071 相册聚焦卡）：一张相纸加一道向上翻起的弧形箭，亮蓝落在相纸上的小太阳 */}
      {name === 'flip' && (
        <>
          <rect x="17" y="13.5" width="21" height="26" rx="3" fill={hatchUrl} />
          <rect x="14" y="10" width="21" height="26" rx="3" fill="#FAF8F0" stroke="#141414" strokeWidth="3.1" />
          <path d="M18 30.5L22.3 25L25.6 28.4L27.8 26.2L30.6 29.4" stroke="#141414" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="28.4" cy="17.4" r="3.2" fill="#0085FC" stroke="#141414" strokeWidth="1.8" />
          <path d="M6.4 24C5.4 15.6 9 9.4 15.4 6.6" stroke="#141414" strokeWidth="3.1" strokeLinecap="round" />
          <path d="M10.6 4.6L15.8 6.4L13.9 11.6" stroke="#141414" strokeWidth="3.1" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}

      {name === 'copy' && (
        <>
          <rect x="15" y="14" width="25" height="26" rx="3.3" fill={hatchUrl} />
          <rect x="12.5" y="11" width="25" height="26" rx="3.3" fill="#FAF8F0" stroke="#141414" strokeWidth="3.2" />
          <path d="M8.2 6H19L31 18V28C31 30 29.7 31.5 27.7 31.5H8.2C6.4 31.5 5 30 5 28.2V9.3C5 7.5 6.4 6 8.2 6Z"
            fill="#FAF8F0" stroke="#141414" strokeWidth="3.2" strokeLinejoin="round" />
          <path d="M19 6V18H31Z" fill="#0085FC" stroke="#141414" strokeWidth="2.1" strokeLinejoin="round" />
          <path d="M11 21.5H23.5M11 26.5H20" stroke="#141414" strokeWidth="2.6" strokeLinecap="round" />
        </>
      )}

      {name === 'check' && (
        <>
          <path d="M8.5 23L17.5 32.2L35 12.5" transform="translate(2 2.8)" stroke={hatchUrl} strokeWidth="7.8" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M8.5 23L17.5 32.2L35 12.5" stroke="#FAF8F0" strokeWidth="7.8" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M8.5 23L17.5 32.2L35 12.5" stroke="#141414" strokeWidth="4.4" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="35" cy="12.5" r="3.6" fill="#0085FC" stroke="#141414" strokeWidth="2" />
        </>
      )}

      {name === 'inbox' && (
        <>
          <rect x="12" y="12" width="26" height="25" rx="3" fill={hatchUrl} />
          <path d="M9 9H35V34H9V9Z" fill="#FAF8F0" stroke="#141414" strokeWidth="3.2" strokeLinejoin="round" />
          <path d="M9 25H17L20 29H24L27 25H35" stroke="#141414" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M15 15H29M15 20H25" stroke="#141414" strokeWidth="2.6" strokeLinecap="round" />
          <circle cx="34" cy="10" r="4" fill="#0085FC" stroke="#141414" strokeWidth="2" />
        </>
      )}

      {name === 'refresh' && (
        <>
          <path d="M34 20A12 12 0 0 0 12 13L9 18M9 9V18H18" stroke="#141414" strokeWidth="3.1" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M10 24A12 12 0 0 0 32 31L35 26M35 35V26H26" stroke="#141414" strokeWidth="3.1" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="35" cy="26" r="3.2" fill="#0085FC" stroke="#141414" strokeWidth="1.8" />
        </>
      )}

      {name === 'sun' && (
        <>
          <path d="M22 5V10M22 34V39M5 22H10M34 22H39M10 10L13 13M31 31L34 34M10 34L13 31M31 13L34 10" stroke="#141414" strokeWidth="2.9" strokeLinecap="round" />
          <circle cx="22" cy="22" r="8.5" fill="#0085FC" stroke="#141414" strokeWidth="3" />
        </>
      )}

      {/* 跟随系统：左半亮蓝带光芒是白天，右半实墨是夜晚 */}
      {name === 'theme-system' && (
        <>
          <path d="M5.5 22H9M8.6 11.6L11 14M8.6 32.4L11 30" stroke="#141414" strokeWidth="2.9" strokeLinecap="round" />
          <path d="M25 10A12 12 0 0 0 25 34Z" fill="#0085FC" />
          <path d="M25 10A12 12 0 0 1 25 34Z" fill="#141414" />
          <circle cx="25" cy="22" r="12" stroke="#141414" strokeWidth="3" />
        </>
      )}

      {name === 'moon' && (
        <>
          <path d="M26 7C18 8 12 13 11 21C10 29 16 36 24 37C32 38 38 32 39 25C34 27 28 25 25 21C22 17 22 11 26 7Z" fill="#FAF8F0" stroke="#141414" strokeWidth="3.1" strokeLinejoin="round" />
          <path d="M11 11L13.6 14.5L18.2 13.6L15.3 17.2L17.3 21.5L12.8 20L9.7 23.2L10 18.6L6 16.3L10.2 15Z" fill="#0085FC" stroke="#141414" strokeWidth="1.7" strokeLinejoin="round" />
        </>
      )}

      {name === 'plus' && (
        <>
          <path d="M22 10V34M10 22H34" transform="translate(2.8 2.4)" stroke={hatchUrl} strokeWidth="7.4" strokeLinecap="round" />
          <path d="M22 10V34M10 22H34" stroke="#FAF8F0" strokeWidth="7.4" strokeLinecap="round" />
          <path d="M22 10V34M10 22H34" stroke="#141414" strokeWidth="4.2" strokeLinecap="round" />
          <circle cx="22" cy="22" r="4.4" fill="#0085FC" stroke="#141414" strokeWidth="1.9" />
        </>
      )}

      {name === 'plug-off' && (
        <>
          <path d="M13 18H37V25.5C37 31.3 32.3 35.8 26.5 35.8H23.5C17.7 35.8 13 31.3 13 25.5V18Z" fill={hatchUrl} />
          <path d="M16 7V15.5M28 7V15.5" stroke="#141414" strokeWidth="3.6" strokeLinecap="round" />
          <path d="M8 10.5L10.8 12.2M36 10.5L33.2 12.2" stroke="#141414" strokeWidth="2.4" strokeLinecap="round" />
          <path
            d="M10 15.5H34V22.8C34 28.6 29.3 33 23.5 33H20.5C14.7 33 10 28.6 10 22.8V15.5Z"
            fill="#FAF8F0"
            stroke="#141414"
            strokeWidth="3.2"
            strokeLinejoin="round"
          />
          <rect x="16" y="20" width="12" height="6.8" rx="2.2" fill="#0085FC" stroke="#141414" strokeWidth="2.1" />
          <path d="M22 33V36.4C22 38.4 23.8 39.4 26 39.4H30.5" stroke="#141414" strokeWidth="3.4" strokeLinecap="round" />
        </>
      )}

      {name === 'notice' && (
        <>
          <rect x="10.5" y="10" width="28" height="29" rx="6" fill={hatchUrl} />
          <rect x="7" y="6.5" width="28" height="29" rx="6" fill="#FAF8F0" stroke="#141414" strokeWidth="3.2" strokeLinejoin="round" />
          <path d="M21 13V22.5" stroke="#141414" strokeWidth="4.4" strokeLinecap="round" />
          <circle cx="21" cy="29" r="3.4" fill="#0085FC" stroke="#141414" strokeWidth="2" />
        </>
      )}
    </svg>
  )
}
