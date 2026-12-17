import { prefersReducedMotion, TURN } from './photoMotion.js'

const PAPER = 'cubic-bezier(.22, 1, .36, 1)'
const FULL_TURN = 900
const STEPS = 24

/**
 * 相片在原地翻面，手感取自发布小书的封面（motion/bookOpening.js）。角度 0 是照片，180 是背面。
 * previous：上一次还没翻完就再点，从当时的角度接着翻回去。
 */
export function turnPhoto(card, back, previous) {
  const part = name => card.querySelector(`[data-photo="${name}"]`)
  const front = part('front')
  const reverse = part('back')
  const to = back ? 180 : 0
  const moving = previous?.angle()
  const from = moving ?? 180 - to
  previous?.stop()
  if (prefersReducedMotion() || from === to) return null

  const timing = {
    duration: FULL_TURN * Math.max(.4, Math.abs(to - from) / 180),
    easing: moving == null ? TURN : PAPER,
    fill: 'both',
  }
  const { offsetWidth: frontWidth, offsetHeight: frontHeight } = front
  const { offsetWidth: backWidth, offsetHeight: backHeight } = reverse
  const depth = Math.max(frontWidth, backWidth) * 2.6
  const angles = Array.from({ length: STEPS + 1 }, (_, step) => from + (to - from) * step / STEPS)

  // 近的一边贴着原来的纸面转，不会顶出弹窗。两面大小不同时，侧过来的途中换成另一面的高度。
  const pose = (angle, width, height, turned) => {
    const radians = angle * Math.PI / 180
    const scale = frontHeight * (backHeight / frontHeight) ** ((1 - Math.cos(radians)) / 2) / height
    const away = Math.sin(radians) * width * scale / 2
    return { transform: `perspective(${depth}px) translateZ(${-away}px) rotateY(${turned - angle}deg) scale(${scale})` }
  }
  // 正好转到侧面时换面。Safari 会把另一面镜像着透出来，不能只靠 backface-visibility（D-193）。
  const edge = (90 - from) / (to - from)
  const seen = wanted => {
    const before = { visibility: (from < 90) === wanted ? 'visible' : 'hidden' }
    const after = { visibility: (to < 90) === wanted ? 'visible' : 'hidden' }
    return edge > 0 && edge < 1 ? [before, { ...before, offset: edge }, { ...after, offset: edge }, after] : [after, after]
  }
  const turns = [
    // 转到背后的那一面停在侧面，不再跟着变大，免得撑出滚动条。
    front.animate(angles.map(angle => pose(Math.min(angle, 90), frontWidth, frontHeight, 0)), timing),
    reverse.animate(angles.map(angle => pose(Math.max(angle, 90), backWidth, backHeight, 180)), timing),
    front.animate(seen(true), timing),
    reverse.animate(seen(false), timing),
    part('front-dim').animate(angles.map(angle => ({ opacity: .5 * Math.min(1, angle / 90) })), timing),
    part('back-dim').animate(angles.map(angle => ({ opacity: .5 * Math.min(1, (180 - angle) / 90) })), timing),
  ]
  // 翻过来以后，背面的字依次落定。
  const rising = back ? [...reverse.querySelectorAll('[data-rise]')].map((element, index) => element.animate(
    [{ opacity: 0, translate: '0 10px' }, { opacity: 1, translate: '0 0' }],
    { delay: timing.duration * .44 + index * 70, duration: 560, easing: PAPER, fill: 'backwards' },
  )) : []

  const settle = () => turns.forEach(turn => turn.cancel())
  // 翻完撤掉变换，字回到平面排版才不发虚。
  turns[0].finished.then(settle, () => {})
  return {
    angle() {
      const progress = turns[0].playState === 'running' ? turns[0].effect.getComputedTiming().progress : null
      return progress == null ? null : from + (to - from) * progress
    },
    stop() {
      settle()
      rising.forEach(animation => animation.cancel())
    },
  }
}
