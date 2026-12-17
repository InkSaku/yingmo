import { prefersReducedMotion } from './photoMotion.js'

const LENS = 'cubic-bezier(.16, 1, .3, 1)'
const PAPER = 'cubic-bezier(.22, 1, .36, 1)'
// 封面有分量：起手慢，过了书脊再落下。
const TURN = 'cubic-bezier(.5, 0, .22, 1)'
const HOLD = 860
const FLIP = 1120
const STEPS = 24

/**
 * 小书浮上来、停一下、翻开封面。结构见 StudioPublished：宽屏左右对开，窄屏上下对开。
 * onReady：封面落定，按钮可以用了。翻完后写上 data-flat 换回平面排版，字不发虚。
 */
export function openBook(root, { stacked, onReady }) {
  const part = name => root.querySelector(`[data-book="${name}"]`)
  const book = part('book')
  let running = []
  let ready = false
  let closing = false

  const move = (element, frames, options) => {
    if (!element) return null
    const animation = element.animate(frames, { fill: 'both', ...options })
    running.push(animation)
    return animation
  }
  const stop = () => {
    running.forEach(animation => animation.cancel())
    running = []
  }
  const arrive = () => {
    if (ready) return
    ready = true
    onReady()
  }
  const settle = () => {
    if (closing) return
    root.dataset.flat = ''
    stop()
    arrive()
  }

  delete root.dataset.flat
  if (prefersReducedMotion()) settle()
  else {
    const turn = { delay: HOLD, duration: FLIP, easing: TURN }
    const edge = stacked ? 'top' : 'left'
    const [spin, end] = stacked ? ['rotateX', 180] : ['rotateY', -180]
    move(part('veil'), [{ opacity: 0 }, { opacity: 1 }], { duration: 420 })
    move(book, [{ opacity: 0 }, { opacity: 1 }], { duration: 260 })
    move(book, [{ translate: '0 34px', scale: '.97' }, { translate: '0 0', scale: '1' }], { duration: 720, easing: LENS })
    move(book, [{ transform: stacked ? 'translateY(-25%)' : 'translateX(-25%)' }, { transform: 'none' }], turn)
    // 投影跟着封面走：没翻过书脊时只在右页下面，翻过去以后按封面当下的投影宽度往左铺。
    move(part('cast'), Array.from({ length: STEPS + 1 }, (_, step) => (
      { [edge]: `${50 - 50 * Math.max(0, -Math.cos(Math.PI * step / STEPS))}%` }
    )), turn)
    const flip = move(part('cover'), [{ transform: `${spin}(0deg)` }, { transform: `${spin}(${end}deg)` }], turn)
    // 转到侧面时换面。Safari 会把封面正面镜像着透出来，不能只靠 backface-visibility。
    move(part('front'), [{ visibility: 'visible' }, { visibility: 'visible', offset: .5 }, { visibility: 'hidden', offset: .5 }, { visibility: 'hidden' }], turn)
    move(part('back'), [{ visibility: 'hidden' }, { visibility: 'hidden', offset: .5 }, { visibility: 'visible', offset: .5 }, { visibility: 'visible' }], turn)
    move(part('front-dim'), [{ opacity: 0 }, { opacity: .5, offset: .5 }, { opacity: .5 }], turn)
    move(part('back-dim'), [{ opacity: .62 }, { opacity: .62, offset: .5 }, { opacity: 0 }], turn)
    move(part('shade'), [{ opacity: 1 }, { opacity: 0 }], { ...turn, delay: HOLD + 160, duration: FLIP - 160 })
    move(part('plate'), [{ filter: 'blur(9px) brightness(.5)', scale: '1.06' }, { filter: 'blur(0) brightness(1)', scale: '1' }],
      { delay: HOLD + FLIP * .46, duration: 1150, easing: LENS })
    move(part('imprint'), [{ opacity: 0, translate: '0 8px' }, { opacity: 1, translate: '0 0' }],
      { delay: HOLD + FLIP * .62, duration: 700, easing: PAPER })
    root.querySelectorAll('[data-rise]').forEach((element, index) => {
      move(element, [{ opacity: 0, translate: '0 10px' }, { opacity: 1, translate: '0 0' }],
        { delay: HOLD + FLIP * .44 + index * 70, duration: 620, easing: PAPER })
    })
    move(part('close'), [{ opacity: 0 }, { opacity: 1 }], { delay: HOLD + FLIP * .8, duration: 300 })
    const whole = [...running]
    flip.finished.then(arrive, () => {})
    Promise.all(whole.map(animation => animation.finished)).then(settle, () => {})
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
      move(book, [{ translate: '0 0' }, { translate: '0 10px' }], { duration: 220 })
      move(root, [{ opacity: 1 }, { opacity: 0 }], { duration: 220 }).finished.then(done, () => {})
    },
  }
}
