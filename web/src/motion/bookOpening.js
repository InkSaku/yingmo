import { prefersReducedMotion } from './photoMotion.js'

const PAPER = 'cubic-bezier(.22, 1, .36, 1)'
export const PUBLISH_HOLD = 500
export const BANDS = 8
const STEPS = 36
const MAX_BEND = .32 // 弧度，约 18°。外沿领先、靠书脊的一侧滞后。

// 两端速度为零。封面先起，书脊在翻页中段让位，在作者读内页前停稳。
function smooth(t) {
  const x = Math.max(0, Math.min(1, t))
  return x * x * (3 - 2 * x)
}

/**
 * 从书脊到外沿逐段累加纸面的位置。外沿比书脊先抬起，合拢和摊平时弧度归零。
 * 每段自带以书脊为中心的透视，不依赖弹窗祖先保留 3D 上下文。
 */
export function bookFrames(length, depth, stacked) {
  const bands = Array.from({ length: BANDS }, () => ({ poses: [], facing: 1, flipAt: null }))
  const spine = []
  const cast = []
  const shade = []
  const light = []
  const edge = []
  const scale = stacked ? 'scaleY' : 'scaleX'
  const slide = stacked ? 'translateY' : 'translateX'
  const rotate = stacked ? 'rotateX' : 'rotateY'
  const pose = (x, z, angle) => ({
    transform: `perspective(${depth}px) ${slide}(${x}px) translateZ(${z}px) ${rotate}(${stacked ? angle : -angle}rad)`,
  })

  for (let step = 0; step <= STEPS; step++) {
    const t = step / STEPS
    const angle = Math.PI * smooth(t)
    const lift = Math.sin(angle)
    const bend = MAX_BEND * lift
    let x = 0
    let z = 0
    for (const [i, band] of bands.entries()) {
      const a = angle + bend * ((2 * i + 1) / BANDS - 1)
      const dx = Math.cos(a)
      const dz = Math.sin(a)
      band.poses.push(pose(x, z, a))
      // 这段在屏幕上的投影过零才换面。Safari 单靠 backface-visibility 会露出镜像字。
      const facing = dx * (depth - z) + dz * x
      if (facing <= 0 && band.flipAt === null) {
        band.flipAt = (step - 1 + band.facing / (band.facing - facing)) / STEPS
      }
      band.facing = facing
      x += dx * length / BANDS
      z += dz * length / BANDS
    }
    // 纸边垂直于外沿。桌面投影随展开面积变宽，内页上的阴影向书脊收拢。
    const shadow = Math.min(1, Math.max(.1, x / length + .58 * lift))
    edge.push({ ...pose(x, z, angle + bend - Math.PI / 2), opacity: lift })
    spine.push({ transform: `${slide}(${-25 * (1 - smooth((t - .18) / .44))}%)` })
    cast.push({ transform: `${scale}(${.5 + .5 * Math.max(0, -x / length)})` })
    shade.push({ transform: `${scale}(${shadow})`, opacity: 1 - smooth((t - .18) / .5) })
    light.push({ opacity: lift })
  }
  return { bands, spine, cast, shade, light, edge }
}

/** 首次发布和改公开留一拍看篇名。保存修改更快，点按跳过时都直接交还焦点。 */
export function openBook(root, { stacked, updated, onReady }) {
  const part = name => root.querySelector(`[data-book="${name}"]`)
  const book = part('book')
  const cover = part('cover')
  const running = []
  let resize
  let ready = false
  let closing = false

  const move = (element, frames, options) => {
    const animation = element.animate(frames, { fill: 'both', ...options })
    running.push(animation)
    return animation
  }
  const stop = () => {
    resize?.disconnect()
    running.forEach(animation => animation.cancel())
    running.length = 0
  }
  const settle = () => {
    if (ready || closing) return
    ready = true
    root.dataset.flat = ''
    stop()
    onReady()
  }

  delete root.dataset.flat
  if (prefersReducedMotion()) settle()
  else {
    const turn = updated ? { delay: 125, duration: 500 } : { delay: PUBLISH_HOLD, duration: 1000 }
    const { offsetWidth: width, offsetHeight: height } = cover
    const [length, breadth] = stacked ? [height, width] : [width, height]
    const space = (stacked ? root.clientWidth : root.clientHeight) - breadth
    // 为靠近读者的纸边留出余量，窄屏不会在翻到一半时被裁掉。
    const extra = Math.max(1, Math.min(space - 12, breadth / 5))
    const depth = Math.ceil(length * (1 + breadth / extra))
    const frames = bookFrames(length, depth, stacked)
    const appear = { duration: updated ? 150 : 250, easing: PAPER }
    move(part('veil'), [{ opacity: 0 }, { opacity: 1 }], appear)
    move(book, [{ opacity: 0, scale: '.97' }, { opacity: 1, scale: '1' }], appear)
    const opening = move(book, frames.spine, turn)
    move(part('cast'), frames.cast, turn)
    move(part('shade'), frames.shade, turn)
    move(part('edge'), frames.edge, turn)
    cover.querySelectorAll('.published-band').forEach((band, i) => {
      const { poses, flipAt } = frames.bands[i]
      const swap = (from, to) => [
        { opacity: from }, { opacity: from, offset: flipAt },
        { opacity: to, offset: flipAt }, { opacity: to },
      ]
      move(band, poses, turn)
      move(band.querySelector('.published-front'), swap(1, 0), turn)
      move(band.querySelector('.published-back'), swap(0, 1), turn)
      move(band.querySelector('.published-light'), frames.light, turn)
    })
    // 旋转手机时切换到新的平面排版，免得把横翻的轨迹用在竖翻的封面上。
    resize = new ResizeObserver(() => {
      if (cover.offsetWidth !== width || cover.offsetHeight !== height) settle()
    })
    resize.observe(cover)
    opening.finished.then(settle, () => {})
  }

  return {
    skip: settle,
    stop,
    close(done) {
      if (closing) return
      settle()
      closing = true
      if (prefersReducedMotion()) {
        done()
        return
      }
      move(book, [{ transform: 'none' }, { transform: 'translateY(8px)' }], { duration: 200, easing: PAPER })
      move(root, [{ opacity: 1 }, { opacity: 0 }], { duration: 200 }).finished.then(done, () => {})
    },
  }
}
