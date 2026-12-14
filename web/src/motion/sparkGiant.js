import { inView } from './sparkMascot.js'

// 灭建国（D-140）：续火花的第二位值班角色。大块头挤在小学生课桌后面，
// 用全部的严肃对付最小的事；笑点是冷面反差，脸上不演情绪。
// 他没有可动的眼睛，靠六张姿势照轮换着演。接口与奶蛙（motion/sparkMascot.js）相同：
// setMood、cue、deliver、cheer(scene)、destroy。

// left / width：姿势照在画框里的横向位置与宽度（画框宽的百分比），底边都贴桌线；
// 各姿势按课桌中心对齐。head：头的左上角（画框的百分比），台词从这里往左上方长。
export const GIANT_POSES = {
  phone: { left: 4.81, width: 98.83, head: [52.5, 14.65] },
  write: { left: 4.2, width: 100.38, head: [52.0, 11.22] },
  thumb: { left: -1.14, width: 107.8, head: [44.25, 5.19] },
  sleep: { left: 4.11, width: 92.8, head: [51.5, 34.67] },
  slam: { left: 4.6, width: 98.52, head: [42.8, 15.06] },
  presbyopia: { left: -3.61, width: 109.53, head: [53.8, 12.6] },
}

// 刷手机（待发）、写作业（发送中）、竖拇指（都续上了）、趴桌睡（深夜、暂停）、砸桌（出错）。
export const giantPoseFor = (mood) => MOOD_POSE[mood] || 'phone'
const MOOD_POSE = {
  welcome: 'phone',
  armed: 'phone',
  working: 'write',
  kept: 'thumb',
  night: 'sleep',
  error: 'slam',
  paused: 'sleep',
}

// 台词由维护者定稿（D-140）。数组按次数往下走；RANDOM 里的随机取一句。
const LINES = {
  bind: '嗯，是你。',
  poke: ['干嘛。', '你是扎啤吧？', '别戳，在等点呢。', '再戳我告老师了。'],
  keptPoke: ['都续上了，满意了？', '扎啤吧，还点呢。', '手挺闲啊，扎啤。', '再点告尼克主任了。'],
  error: ['这下可惨了……', '网断了，尼克主任拔的？', '先重连吧扎啤。'],
  rub: ['嗯？别摸光头。', '行吧，算你懂事。'],
  poke8: '不跟你们玩了，告老师去！',
  keptPoke5: '真是个扎啤！',
  keptPoke8: '行，最扎啤的一集，走了！',
  phew: '吓我一跳，差点打响指。',
  pickup: '捡回来了，这下不惨了。',
  pause: '先歇会儿，我爸喊吃饭。',
  nightWake: '……都续上了，灭建国也得睡。',
  pausePoke: '扫后院呢，别催。',
  kept: '全续上了，最扎啤的一集！',
  check: '检查通过！这下不惨了。',
  sync: '名单理好了，都是扎啤。',
  auto: '交给我，包续上的。',
}
const RANDOM = {
  poke5: ['你们这是八零！', '你个扎啤！'],
  busy: ['别闹，整上加攻速的了。', '嘘，正续着呢。'],
  wake: ['坏了，被发现了！', '我没睡！在写作业！'],
}
// 连戳一到四下按次数往下说，第五下砸桌、第八下气跑，各个心情都一样。
// 深夜就是今天都续上了、他趴着睡：第一下说梦话，接着戳照已续上的台词往下数。
// 暂停时只有一句专属台词，后面借平时的，第四下照样预告要告状。
const POKE_LINES = {
  welcome: [LINES.poke[0], LINES.poke[1], '别戳，在值班呢。', LINES.poke[3]],
  armed: LINES.poke,
  kept: LINES.keptPoke,
  night: [LINES.nightWake, ...LINES.keptPoke.slice(1)],
  error: LINES.error,
  paused: [LINES.pausePoke, LINES.poke[1], LINES.keptPoke[2], LINES.poke[3]],
}
const CHEER_SCENES = new Set(['bind', 'check', 'sync', 'auto'])

const HEAVY = 'cubic-bezier(.5, 0, .2, 1)'
const SETTLE = 'cubic-bezier(.22, 1, .36, 1)'
// 被戳时沉下去的位置：块头大，只沉一点。
const SUNK = 'translateY(.6%) scale(1.004, .992)'
// 角色不在屏幕上时错过的竖拇指，回来后多久之内还补演。
const CHEER_REPLAY_MS = 30000

const reduceQuery = typeof window !== 'undefined' && window.matchMedia
  ? window.matchMedia('(prefers-reduced-motion: reduce)')
  : null
const reduced = () => Boolean(reduceQuery?.matches)
const pickOne = (list) => list[Math.floor(Math.random() * list.length)]

export function createSparkGiant(root, { onLand, onLeave, onRestless, enter = false } = {}) {
  const pick = (name) => root.querySelector(`[data-g="${name}"]`)
  const n = {
    box: pick('box'),
    jolt: pick('jolt'),
    star: pick('star'),
    zzz: pick('zzz'),
    note: pick('note'),
    desk: pick('desk-edge'),
  }
  const poses = [...root.querySelectorAll('[data-g-pose]')]

  const S = {
    mood: null,
    pose: null,
    cue: null,
    dozing: false,
    away: false,
    cheering: false,
    flying: 0,
    pokes: 0,
    lastPoke: 0,
    lastActive: performance.now(),
    wokeAt: -Infinity,
    pressAt: -Infinity,
    wakeGuard: 0,
    tantrumLine: '',
    missedCheer: null,
    rub: { x: 0, dir: 0, turns: 0, at: 0, praised: -Infinity },
    visible: true,
    seen: true,
  }

  let destroyed = false
  let chain = Promise.resolve()
  const queue = []
  let draining = null
  let inFlight = null
  const timers = new Set()
  const flights = new Set()

  function later(fn, ms) {
    const id = window.setTimeout(() => {
      timers.delete(id)
      if (!destroyed) fn()
    }, ms)
    timers.add(id)
    return id
  }
  function cancelLater(id) {
    if (!id) return
    window.clearTimeout(id)
    timers.delete(id)
  }
  // wait 是真实的停顿（台词要看得清）；sleep 是动画节拍，减弱动态时几乎不等。
  const wait = (ms) => new Promise((resolve) => later(resolve, ms))
  const sleep = (ms) => wait(reduced() ? Math.min(ms, 40) : ms)

  function anim(node, frames, opts) {
    if (!node || destroyed) return Promise.resolve()
    const a = node.animate(frames, { ...opts, duration: reduced() ? 1 : opts.duration })
    return a.finished.catch(() => {})
  }
  function dropScripted(node) {
    node?.getAnimations().forEach((a) => {
      if (typeof CSSAnimation === 'undefined' || !(a instanceof CSSAnimation)) a.cancel()
    })
  }

  // ───────── 台词：挂在头的左上方往左长，在逗号、感叹号、问号后面换行 ─────────
  let noteTimer = 0
  function placeNote(pose) {
    const [x, y] = GIANT_POSES[pose].head
    n.note.style.insetInlineEnd = `${101 - x}%`
    n.note.style.insetBlockEnd = `${98 - y}%`
    n.note.style.maxInlineSize = `${x - 3}%`
  }
  // 稍后才说的话（换心情、移开「立即发送」）排在这里；先说了别的就作废。
  let lineTimer = 0
  function sayLater(text, ms) {
    cancelLater(lineTimer)
    lineTimer = later(() => {
      lineTimer = 0
      if (!S.away) say(text)
    }, ms)
  }
  function hideNote() {
    cancelLater(lineTimer)
    lineTimer = 0
    cancelLater(noteTimer)
    delete n.note.dataset.on
  }
  function say(text, ms) {
    if (!text || !n.note) return
    cancelLater(lineTimer)
    lineTimer = 0
    const parts = text.match(/[^，！？]+[，！？]?/g) || [text]
    n.note.replaceChildren(...parts.map((part) => {
      const span = document.createElement('span')
      span.textContent = part
      return span
    }))
    n.note.dataset.on = 'true'
    cancelLater(noteTimer)
    noteTimer = later(() => { delete n.note.dataset.on }, ms || Math.min(3400, 1300 + text.length * 150))
  }

  // ───────── 姿势 ─────────
  function setPose(pose) {
    if (S.pose === pose) return
    S.pose = pose
    n.box.dataset.pose = pose
    for (const el of poses) el.toggleAttribute('data-on', el.dataset.gPose === pose)
    placeNote(pose)
  }
  const moodAsleep = () => S.mood === 'night' || S.mood === 'paused'
  function setZzz(on) {
    if (on) n.zzz.dataset.on = 'true'
    else delete n.zzz.dataset.on
  }
  // 回到这个心情该有的样子；悬停「立即发送」时仍举着手机眯眼看。
  function restPose() {
    const nervous = S.cue === 'nervous' && (S.mood === 'armed' || S.mood === 'kept')
    const curious = S.cue === 'hopeful' && S.mood === 'welcome'
    setPose(nervous || curious ? 'presbyopia' : MOOD_POSE[S.mood] || 'phone')
    setZzz(moodAsleep())
  }

  // 块头大，被戳只往下沉一下。按下就沉，松手回弹；连戳时从当前位置接着动，不回原位重来。
  const joltNow = () => {
    const value = getComputedStyle(n.jolt).transform
    return !value || value === 'none' ? 'none' : value
  }
  let pressing = null
  function pressDown(event) {
    if (!event.isPrimary || event.button > 0) return
    S.pressAt = performance.now()
    if (S.away || reduced()) return
    const from = joltNow()
    dropScripted(n.jolt)
    pressing = n.jolt.animate([{ transform: from }, { transform: SUNK }], { duration: 70, easing: 'ease-out', fill: 'forwards' })
  }
  function pressUp() {
    if (!pressing) return
    const from = joltNow()
    pressing.cancel()
    pressing = null
    anim(n.jolt, [{ transform: from }, { transform: 'none' }], { duration: 300, easing: SETTLE })
  }
  function thud() {
    const from = joltNow()
    dropScripted(n.jolt)
    anim(n.jolt, [
      { transform: from, easing: 'ease-out' },
      { transform: SUNK, offset: 0.2, easing: SETTLE },
      { transform: 'none' },
    ], { duration: 380 })
  }
  // 换上竖拇指时落定一下。
  function settle() {
    anim(n.jolt, [
      { transform: 'none' },
      { transform: 'translateY(.8%) scale(1.004, .99)', offset: 0.4 },
      { transform: 'none' },
    ], { duration: 640, easing: SETTLE })
  }
  // 一拳：人往下一顿，桌线跟着震。
  function slam() {
    if (reduced()) return
    anim(n.jolt, [
      { transform: 'translateY(0)' },
      { transform: 'translateY(-1.2%)', offset: 0.14 },
      { transform: 'translateY(.9%) scale(1.01, .985)', offset: 0.26 },
      { transform: 'translateY(-.3%)', offset: 0.46 },
      { transform: 'none' },
    ], { duration: 420, easing: HEAVY })
    anim(n.desk, [
      { transform: 'translateY(0)' },
      { transform: 'translateY(2px)', offset: 0.18 },
      { transform: 'translateY(-1px)', offset: 0.36 },
      { transform: 'translateY(1px)', offset: 0.6 },
      { transform: 'translateY(0)' },
    ], { duration: 420, easing: HEAVY })
  }

  // ───────── 打盹：闲久了、或切走标签页再回来，趴在桌上睡着 ─────────
  let wakeTimer = 0
  function doze({ guard = 0 } = {}) {
    S.dozing = true
    S.wakeGuard = guard ? performance.now() + guard : 0
    setPose('sleep')
    setZzz(true)
  }
  function wake() {
    if (!S.dozing) return
    S.dozing = false
    S.wakeGuard = 0
    cancelLater(wakeTimer)
    wakeTimer = 0
    S.wokeAt = performance.now()
    S.lastActive = S.wokeAt
    restPose()
    anim(n.jolt, [
      { transform: 'none' },
      { transform: 'translateY(-1.2%)', offset: 0.35 },
      { transform: 'none' },
    ], { duration: 420, easing: SETTLE })
    say(pickOne(RANDOM.wake))
  }

  // ───────── 心情 ─────────
  let holdTimer = 0
  function clearTransient() {
    cancelLater(holdTimer)
    cancelLater(wakeTimer)
    holdTimer = 0
    wakeTimer = 0
    S.cheering = false
    hideNote()
    S.dozing = false
    S.wakeGuard = 0
    S.cue = null
    dropScripted(n.jolt)
  }
  function flightsIdle() {
    return draining || Promise.resolve()
  }

  async function applyMood(mood, first) {
    if (destroyed || S.mood === mood) return
    const prev = S.mood
    S.mood = mood
    n.box.dataset.mood = mood
    clearTransient()
    if (mood === 'kept' || mood === 'night') await flightsIdle()
    if (destroyed || S.mood !== mood) return
    if (!S.away) restPose()
    S.lastActive = performance.now()
    if (first || !prev || S.away) {
      if (mood === 'error') {
        await sleep(520)
        if (S.mood === 'error') slam()
      }
      return
    }
    if (mood === 'kept') settle()
    const line = prev === 'error' ? LINES.pickup
      : mood === 'paused' ? LINES.pause
        : mood === 'kept' ? LINES.kept
          : ''
    if (line) sayLater(line, 360)
    if (mood === 'error') {
      await sleep(380)
      if (S.mood === 'error') slam()
    }
  }

  // ───────── 送达：星星从手机上方飞进名单 ─────────
  async function flyStar(target) {
    const from = n.star
    const a = from.getBoundingClientRect()
    const b = target.getBoundingClientRect()
    const star = document.createElement('img')
    star.src = from.currentSrc || from.src
    star.alt = ''
    star.className = 'sp-m-flying'
    star.setAttribute('aria-hidden', 'true')
    star.style.left = `${a.left + window.scrollX}px`
    star.style.top = `${a.top + window.scrollY}px`
    star.style.inlineSize = `${a.width}px`
    document.body.append(star)
    flights.add(star)
    thud()
    const dx = b.left + b.width / 2 - (a.left + a.width / 2)
    const dy = b.top + b.height / 2 - (a.top + a.height / 2)
    const s = Math.max(0.2, b.width / Math.max(1, a.width))
    const lift = Math.min(-90, dy * 0.25 - 120)
    await anim(star, [
      { transform: 'translate(0, 0) scale(1) rotate(0)', opacity: 0 },
      { transform: `translate(${dx * 0.06}px, ${lift * 0.3}px) scale(1.1) rotate(40deg)`, opacity: 1, offset: 0.12 },
      { transform: `translate(${dx * 0.18}px, ${lift}px) scale(1.25) rotate(120deg)`, offset: 0.32, easing: 'ease-in' },
      { transform: `translate(${dx}px, ${dy}px) scale(${s}) rotate(340deg)`, opacity: 1 },
    ], { duration: 1000, easing: 'cubic-bezier(.3,.1,.3,1)' })
    star.remove()
    flights.delete(star)
  }

  async function drain() {
    while (queue.length && !destroyed) {
      const id = queue.shift()
      inFlight = id
      // 名单里的星槽看得见就飞进去；名单在屏幕外（多半是手机）就飞向扉页上的送达计数。
      const slot = document.querySelector(`[data-spark-slot="${CSS.escape(String(id))}"]`)
      const tally = root.ownerDocument.querySelector('[data-spark-tally]')
      const target = inView(slot, true) ? slot : inView(tally, true) ? tally : null
      const canFly = target && !reduced() && S.visible && !S.away && inView(n.star)
      if (canFly) {
        S.flying += 1
        await flyStar(target)
        S.flying -= 1
      }
      if (destroyed) return
      inFlight = null
      onLand?.(id)
      if (canFly) await sleep(220)
    }
  }
  function deliver(ids) {
    for (const id of ids) if (!queue.includes(id) && id !== inFlight) queue.push(id)
    if (!draining) {
      draining = drain().finally(() => { draining = null })
    }
    return draining
  }

  // ───────── 竖拇指：用户亲手做成一件事的时候 ─────────
  // 两秒多后自己回位；期间换了心情（比如刚开启又暂停）就立刻按新心情来。
  // 他不在屏幕上时（页面滚去看执行记录了）先记着，回到屏幕上再补演。
  function doCheer(line) {
    if (destroyed || S.away || S.flying) return
    const mood = S.mood
    if (!mood || mood === 'working' || mood === 'error') return
    if (!S.seen || document.hidden) {
      S.missedCheer = { line, mood, at: performance.now() }
      return
    }
    S.missedCheer = null
    if (reduced()) {
      say(line, 2600)
      return
    }
    clearTransient()
    S.cheering = true
    setZzz(false)
    setPose('thumb')
    settle()
    say(line, 2800)
    holdTimer = later(() => {
      holdTimer = 0
      S.cheering = false
      if (S.away) return
      restPose()
      S.lastActive = performance.now()
    }, 2900)
  }
  function replayCheer() {
    const missed = S.missedCheer
    if (!missed) return
    S.missedCheer = null
    if (missed.mood !== S.mood || performance.now() - missed.at > CHEER_REPLAY_MS) return
    later(() => {
      if (S.mood === missed.mood && S.seen && !document.hidden) doCheer(missed.line)
    }, 450)
  }

  // 摸一摸：鼠标在他身上来回蹭，三下开口，蹭够了竖个拇指。
  function onRub(x, now) {
    const R = S.rub
    if (now - R.at > 450) {
      R.turns = 0
      R.dir = 0
    }
    const dx = x - R.x
    R.x = x
    R.at = now
    if (Math.abs(dx) < 3) return
    const dir = Math.sign(dx)
    if (R.dir && dir !== R.dir) R.turns += 1
    R.dir = dir
    if (S.dozing || moodAsleep() || S.away || S.cheering || S.flying || S.cue || S.mood === 'working') return
    if (R.turns === 3) say(LINES.rub[0], 1600)
    if (R.turns >= 7 && now - R.praised > 15000) {
      R.praised = now
      R.turns = 0
      chain = chain.then(() => doCheer(LINES.rub[1])).catch(() => {})
    }
  }

  // ───────── 按钮暗示：悬停「立即发送」时眯眼把手机举远了看 ─────────
  // 第二个参数是按钮元素，奶蛙用它看过去；灭建国低头看手机，不用。
  function cue(kind, ...rest) {
    const quiet = Boolean(rest[1]?.quiet)
    if (destroyed || kind === S.cue) return
    const prev = S.cue
    S.cue = kind
    if (kind) {
      if (S.away || S.cheering) return
      if (S.dozing) {
        S.dozing = false
        S.wakeGuard = 0
        cancelLater(wakeTimer)
        wakeTimer = 0
        S.wokeAt = performance.now()
      }
      S.lastActive = performance.now()
      if (!holdTimer) restPose()
      return
    }
    if (S.pose !== 'presbyopia') return
    restPose()
    if (prev === 'nervous' && !quiet) sayLater(LINES.phew, 150)
  }

  // ───────── 戳他 ─────────
  function holdSlam() {
    cancelLater(holdTimer)
    holdTimer = later(() => {
      holdTimer = 0
      if (!S.away && !S.cheering) restPose()
    }, 2700)
  }
  function tantrum(kept) {
    setZzz(false)
    setPose('slam')
    slam()
    S.tantrumLine = kept ? LINES.keptPoke5 : pickOne(RANDOM.poke5)
    say(S.tantrumLine, 2600)
    holdSlam()
    onRestless?.()
  }
  // 砸完桌接着戳：还在气头上，同一句话再撂一遍，姿势不回去。
  function fume() {
    setZzz(false)
    setPose('slam')
    say(S.tantrumLine || pickOne(RANDOM.poke5), 2600)
    holdSlam()
  }

  async function leave(kept) {
    cancelLater(holdTimer)
    holdTimer = 0
    S.away = true
    S.pokes = 0
    say(kept ? LINES.keptPoke8 : LINES.poke8, 2600)
    await wait(2300)
    if (destroyed) return
    await anim(n.box, [
      { opacity: 1, transform: 'none' },
      { opacity: 0, transform: 'translateX(14%)' },
    ], { duration: 700, easing: 'ease-in', fill: 'forwards' })
    if (destroyed) return
    if (onLeave) {
      onLeave()
      return
    }
    // 没人顶班时，过一会儿自己回来。
    await wait(6000)
    if (destroyed) return
    dropScripted(n.box)
    S.away = false
    restPose()
    await arrive()
  }

  function onPoke() {
    const now = performance.now()
    S.lastActive = now
    if (S.away) return
    // 按下鼠标时已经把他吵醒了，这一下不再算戳。
    if (now - S.wokeAt < 500) return
    // 鼠标和触屏在按下时已经沉过了；键盘戳才在这里沉一下。
    if (now - S.pressAt > 800) thud()
    if (S.dozing) {
      wake()
      return
    }
    if (S.cheering) return
    if (S.mood === 'working') {
      say(pickOne(RANDOM.busy))
      return
    }
    S.pokes = now - S.lastPoke > 3500 ? 1 : S.pokes + 1
    S.lastPoke = now
    const kept = S.mood === 'kept' || S.mood === 'night'
    if (S.pokes === 5) {
      tantrum(kept)
      return
    }
    if (S.pokes >= 8) {
      leave(kept)
      return
    }
    if (S.pokes > 5) {
      fume()
      return
    }
    const lines = POKE_LINES[S.mood] || POKE_LINES.armed
    say(lines[Math.min(S.pokes, lines.length) - 1])
  }

  // ───────── 闲着的时候 ─────────
  function tick() {
    if (destroyed || !S.visible || document.hidden) return
    if (S.dozing || S.away || S.cue || S.flying || S.cheering || holdTimer) return
    const mood = S.mood
    if (!mood || mood === 'working' || moodAsleep()) return
    const dozeAfter = mood === 'error' ? 30000 : 16000
    if (performance.now() - S.lastActive > dozeAfter) doze()
  }

  function onActivity(event) {
    const now = performance.now()
    S.lastActive = now
    if (event?.type === 'pointermove' && event.pointerType === 'mouse' && event.target instanceof Node && n.box.contains(event.target)) {
      onRub(event.clientX, now)
    }
    if (!S.dozing) return
    // 刚切回页面时让人先看清他在睡，再被吵醒。
    if (now < S.wakeGuard) {
      if (!wakeTimer) {
        wakeTimer = later(() => {
          wakeTimer = 0
          wake()
        }, S.wakeGuard - now)
      }
      return
    }
    wake()
  }
  const onScroll = () => onActivity(null)

  // ───────── 生命周期 ─────────
  // visible：舞台在屏幕附近，闲着的小动作和飞星照常；seen：真的露出了一截，庆祝才演给人看。
  const io = 'IntersectionObserver' in window
    ? new IntersectionObserver(([entry]) => {
      S.visible = entry.isIntersecting
      S.seen = entry.isIntersecting && entry.intersectionRatio >= 0.3
      if (S.seen) replayCheer()
    }, { threshold: [0, 0.3] })
    : null
  io?.observe(root)
  let hiddenAt = 0
  const onVisibility = () => {
    if (document.hidden) {
      hiddenAt = performance.now()
      return
    }
    const gone = hiddenAt ? performance.now() - hiddenAt : 0
    hiddenAt = 0
    if (S.seen) replayCheer()
    const sleepy = S.mood === 'welcome' || S.mood === 'armed' || S.mood === 'kept'
    if (gone > 5000 && sleepy && S.visible && !S.dozing && !S.away && !S.cue && !S.flying && !S.cheering && !holdTimer && !reduced()) {
      doze({ guard: 1600 })
    }
  }

  // 换班上来：从桌后慢慢坐稳。
  function arrive() {
    return anim(n.box, [
      { opacity: 0, transform: 'translateY(3%)' },
      { opacity: 1, transform: 'none' },
    ], { duration: 640, easing: SETTLE })
  }

  window.addEventListener('pointermove', onActivity, { passive: true })
  window.addEventListener('pointerdown', onActivity, { passive: true })
  window.addEventListener('keydown', onScroll)
  window.addEventListener('scroll', onScroll, { passive: true })
  document.addEventListener('visibilitychange', onVisibility)
  n.box.addEventListener('click', onPoke)
  n.box.addEventListener('pointerdown', pressDown)
  n.box.addEventListener('pointerup', pressUp)
  n.box.addEventListener('pointercancel', pressUp)
  n.box.addEventListener('pointerleave', pressUp)
  const tickTimer = window.setInterval(tick, 400)

  if (enter) arrive()

  return {
    setMood(mood, { first = false } = {}) {
      chain = chain.then(() => applyMood(mood, first)).catch(() => {})
      return chain
    },
    cue,
    deliver,
    cheer(scene) {
      if (!CHEER_SCENES.has(scene)) return chain
      chain = chain.then(() => doCheer(LINES[scene])).catch(() => {})
      return chain
    },
    destroy() {
      destroyed = true
      window.clearInterval(tickTimer)
      for (const id of timers) window.clearTimeout(id)
      timers.clear()
      for (const star of flights) star.remove()
      flights.clear()
      // 换班时还没飞完的星星直接落地，名单和计数不会卡住。
      const pending = inFlight === null ? [...queue] : [inFlight, ...queue]
      queue.length = 0
      inFlight = null
      io?.disconnect()
      window.removeEventListener('pointermove', onActivity)
      window.removeEventListener('pointerdown', onActivity)
      window.removeEventListener('keydown', onScroll)
      window.removeEventListener('scroll', onScroll)
      document.removeEventListener('visibilitychange', onVisibility)
      n.box.removeEventListener('click', onPoke)
      n.box.removeEventListener('pointerdown', pressDown)
      n.box.removeEventListener('pointerup', pressUp)
      n.box.removeEventListener('pointercancel', pressUp)
      n.box.removeEventListener('pointerleave', pressUp)
      for (const node of [n.box, n.jolt, n.desk]) node?.getAnimations().forEach((a) => a.cancel())
      delete n.zzz.dataset.on
      delete n.note.dataset.on
      pending.forEach((id) => onLand?.(id))
    },
  }
}
