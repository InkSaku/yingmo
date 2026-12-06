import { useId } from 'react'

/*
 * 映墨全站粗墨雕版实心楔箭（方案 A · Chisel Woodcut Wedge）：
 * 用于 A 级主 CTA 圆盘 / 独立方印（42px/26px/44px/22px）与 B 级粗墨工具钮（13–14px），
 * 取代单薄发虚的 1.1px 系统字体箭头。
 * - 全实心 `currentColor` 剪影，浅深色与暗色主钮反相自动跟随，不与外圈亮蓝偏影争宠；
 * - 大尺寸（size >= 20 或显式 carved）通过 SVG <mask> 刻出透明雕刀高光缝，透出真实底色。
 * - C 级高频列表行、行内接续引语与顶栏纯文字导航刻意保持轻盈，不使用本组件。
 */
const ROTATION = {
  right: null,
  left: 'rotate(180 16 16)',
  down: 'rotate(90 16 16)',
  up: 'rotate(-90 16 16)',
  'up-right': 'translate(16 16) rotate(-45) scale(1.06) translate(-16 -16)',
}

const WEDGE_PATH =
  'M3.5 16C3.5 14.5 4.7 13.5 6.2 13.7L17.8 14.3L16 9.3C15.5 8 17 6.9 18.2 7.8L28.2 14.7C29.1 15.3 29.1 16.7 28.2 17.3L18.2 24.2C17 25.1 15.5 24 16 22.7L17.8 17.7L6.2 18.3C4.7 18.5 3.5 17.5 3.5 16Z'

const CHEVRON_PATH =
  'M7 11.2L16 21.8L25 11.2C25.5 10.6 24.9 9.7 24.1 10L16 13.4L7.9 10C7.1 9.7 6.5 10.6 7 11.2Z'

export function InkArrow({ direction = 'right', size = 16, carved, className = '' }) {
  const maskId = useId()
  const isChevron = direction === 'chevron-down'
  const showCarve = !isChevron && (carved ?? size >= 20)
  const transform = ROTATION[direction] || undefined

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      focusable="false"
      className={`ink-arrow ${className}`.trim()}
    >
      {showCarve && (
        <defs>
          <mask id={maskId}>
            <rect width="32" height="32" fill="#fff" />
            <g transform={transform}>
              <path d="M18.6 11.4L24.5 15.5" stroke="#000" strokeWidth="1.45" strokeLinecap="round" />
            </g>
          </mask>
        </defs>
      )}
      {isChevron ? (
        <path d={CHEVRON_PATH} fill="currentColor" />
      ) : (
        <g transform={transform} mask={showCarve ? `url(#${maskId})` : undefined}>
          <path d={WEDGE_PATH} fill="currentColor" />
        </g>
      )}
    </svg>
  )
}
