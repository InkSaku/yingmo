// 首屏钢笔的墨与批注（D-043）：笔速决定粗细，墨从湿亮的蓝黑褪成纸灰再渗进纸里，
// 批注是一笔带抖动的手绘圈、波浪线或下划线。这里只放纯函数，DOM 交给 ui/HeroPen.jsx。

export const INK_HOLD = 1100 // 墨保持湿亮的时长
export const INK_FADE = 1900 // 之后渗进纸里的时长
export const INK_DRY = 1400 // 颜色从湿到干的时长

const clamp = (v, a, b) => Math.max(a, Math.min(b, v))

// 写得快线条细，写得慢线条粗；和上一点的粗细做平滑，免得一笔里忽粗忽细
export function inkWidth(prev, x, y, t) {
  if (!prev) return 2.6
  const speed = Math.hypot(x - prev.x, y - prev.y) / Math.max(1, t - prev.t)
  return prev.w * 0.6 + Math.max(1.1, 3.8 - Math.min(speed, 2.6) * 1.05) * 0.4
}

export function hexToRgb(hex) {
  const value = hex.replace('#', '').trim()
  const full = value.length === 3 ? value.split('').map((c) => c + c).join('') : value
  const n = Number.parseInt(full, 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

// age 毫秒时这一段墨的颜色；返回 null 表示已经干透看不见了
export function inkColor(age, wet, dry, reduced = false) {
  const life = reduced ? INK_HOLD : INK_HOLD + INK_FADE
  if (age > life) return null
  const k = clamp(age / INK_DRY, 0, 1)
  const alpha = age < INK_HOLD ? 1 : clamp(1 - (age - INK_HOLD) / INK_FADE, 0, 1)
  const [r, g, b] = wet.map((v, i) => Math.round(v + (dry[i] - v) * k))
  return `rgba(${r},${g},${b},${alpha.toFixed(3)})`
}

export function inkLife(reduced = false) {
  return reduced ? INK_HOLD : INK_HOLD + INK_FADE
}

// 可复现的伪随机：同一个词每次圈出来的形状一样
export function seededRandom(seed = 7) {
  let s = seed % 2147483647
  if (s <= 0) s += 2147483646
  return () => (s = (s * 16807) % 2147483647) / 2147483647
}

function smoothPath(points) {
  let d = `M${points[0][0].toFixed(1)} ${points[0][1].toFixed(1)}`
  for (let i = 1; i < points.length - 1; i += 1) {
    const [x1, y1] = points[i]
    const [x2, y2] = points[i + 1]
    d += ` Q${x1.toFixed(1)} ${y1.toFixed(1)} ${((x1 + x2) / 2).toFixed(1)} ${((y1 + y2) / 2).toFixed(1)}`
  }
  const last = points[points.length - 1]
  return `${d} L${last[0].toFixed(1)} ${last[1].toFixed(1)}`
}

// rect：词在首屏里的位置 { x, y, w, h }
export function notePath(kind, rect, random) {
  const points = []
  if (kind === 'circle') {
    const cx = rect.x + rect.w / 2
    const cy = rect.y + rect.h / 2
    const rx = rect.w / 2 + Math.max(10, rect.h * 0.12)
    const ry = rect.h / 2 + Math.max(5, rect.h * 0.03)
    const start = -2.6 + random() * 0.4
    const steps = 34
    for (let i = 0; i <= steps; i += 1) {
      // 多绕半圈收笔，半径慢慢变大，像手圈的
      const angle = start + (i / steps) * (Math.PI * 2 + 0.5)
      const wobble = 1 + (random() - 0.5) * 0.06 + (i / steps) * 0.05
      points.push([cx + Math.cos(angle) * rx * wobble, cy + Math.sin(angle) * ry * wobble])
    }
  } else if (kind === 'wave') {
    const y = rect.y + rect.h * 0.96
    const steps = 26
    for (let i = 0; i <= steps; i += 1) {
      const x = rect.x - 6 + (rect.w + 16) * (i / steps)
      points.push([x, y + Math.sin(i * 1.15) * Math.max(3, rect.h * 0.045) + (random() - 0.5) * 2])
    }
  } else {
    const y = rect.y + rect.h * 0.98
    const steps = 10
    for (let i = 0; i <= steps; i += 1) {
      points.push([rect.x - 2 + (rect.w + 6) * (i / steps), y + (random() - 0.5) * 1.6 + i * 0.25])
    }
  }
  return smoothPath(points)
}

export function noteWidth(kind, rect) {
  if (kind === 'under') return 2.2
  return clamp(rect.h * 0.045, 2.6, 5)
}
