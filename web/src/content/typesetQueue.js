// 长文里的公式和图表排队排版：快滑到的先排，其余的趁浏览器空闲接着排（D-186）。
// 每次只占主线程几毫秒，读者翻页和点按不用等整篇排完。
const SLICE_MS = 8

// 上方内容变高时，浏览器要能自己稳住正在读的那一段；做不到的照旧一次排完。
const CAN_WAIT = typeof IntersectionObserver === 'function'
  && typeof CSS !== 'undefined' && Boolean(CSS.supports?.('overflow-anchor', 'auto'))

function whenIdle(callback) {
  if (typeof requestIdleCallback === 'function') {
    const id = requestIdleCallback(callback, { timeout: 2000 })
    return () => cancelIdleCallback(id)
  }
  const timer = setTimeout(callback, 50)
  return () => clearTimeout(timer)
}

let jump = null

// 平滑滚动的落点在出发时就定好了，途中排出的图表会让它停偏。到站以后再接着排，返回到站的时刻。
export function pauseForJump() {
  const current = new Promise((resolve) => {
    const timer = setTimeout(arrive, 2500)
    function arrive() {
      clearTimeout(timer)
      window.removeEventListener('scrollend', arrive)
      if (jump === current) jump = null
      resolve()
    }
    window.addEventListener('scrollend', arrive)
  })
  jump = current
  return current
}

/**
 * margin   离视口多远算快滑到了，写成 IntersectionObserver 的边距。
 * ahead    没有滑近的也先趁空闲排；不设时，等有一处滑近了，才接着排其余的。
 * prepare  第一次动手前要取的排版库，取到后传给每个任务；取不到时传 undefined。
 */
export function createTypesetQueue({ margin, ahead = false, prepare }) {
  const waiting = new Map()
  const near = new Set()
  let running = false
  let hurry = null

  const observer = CAN_WAIT ? new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      if (isIntersecting && waiting.has(target)) near.add(target)
      else near.delete(target)
    }
    if (!near.size) return
    if (running) hurry?.()
    else run()
  }, { rootMargin: `${margin} 0px` }) : null

  function drop(element) {
    observer.unobserve(element)
    waiting.delete(element)
    near.delete(element)
  }

  // 两批之间把主线程让出来。等空闲的时候有内容滑近了，立刻接手。
  function turn() {
    return new Promise((resolve) => {
      if (near.size) {
        setTimeout(resolve)
        return
      }
      const cancel = whenIdle(resolve)
      hurry = () => {
        cancel()
        resolve()
      }
    }).finally(() => { hurry = null })
  }

  async function run() {
    running = true
    let begun = ahead
    while (waiting.size) {
      await turn()
      while (jump) await jump
      // 只是跳转时路过，不算读到了图表。
      if (!begun && !near.size) break
      begun = true
      const library = await prepare?.().catch(() => undefined)
      const started = performance.now()
      while (waiting.size && performance.now() - started < SLICE_MS) {
        const element = near.values().next().value ?? waiting.keys().next().value
        const typeset = waiting.get(element)
        drop(element)
        typeset(library)
      }
    }
    running = false
  }

  // 返回取消函数，离开页面时调用。
  return function enqueue(element, typeset) {
    if (!observer) {
      let active = true
      Promise.resolve(prepare?.()).catch(() => undefined).then((library) => { if (active) typeset(library) })
      return () => { active = false }
    }
    waiting.set(element, typeset)
    observer.observe(element)
    if (ahead && !running) run()
    return () => drop(element)
  }
}
