import assert from 'node:assert/strict'
import test from 'node:test'
import { deriveRhythmDays } from '../../src/data/spark.js'
import {
  createPlushSpring,
  createRubDetector,
  createWakePokeController,
  planStarBatch,
  smoothStep,
} from '../../src/motion/sparkCastCore.js'

function simulateRubStrokes(detector, { startX = 200, strokePx = 40, stepPx = 2, strokes = 9, dtMs = 12 } = {}) {
  let x = startX
  let now = 1000
  const events = []
  detector.move(x, now)
  for (let s = 0; s < strokes; s += 1) {
    const dir = s % 2 === 0 ? 1 : -1
    const steps = Math.max(1, Math.round(strokePx / stepPx))
    const delta = (strokePx / steps) * dir
    for (let i = 0; i < steps; i += 1) {
      x += delta
      now += dtMs
      const evt = detector.move(x, now)
      if (evt) events.push({ evt, stroke: s + 1, now })
    }
  }
  return events
}

test('慢速 2px/次、快速 8px/次 的 40px 来回抚摸都能稳定触发，5px 抖动不误触', () => {
  const slow = createRubDetector()
  const slowEvents = simulateRubStrokes(slow, { strokePx: 40, stepPx: 2, strokes: 9 })
  assert.deepEqual(slowEvents.map((item) => item.evt), ['tickle', 'praise'])

  const fast = createRubDetector()
  const fastEvents = simulateRubStrokes(fast, { strokePx: 40, stepPx: 8, strokes: 9 })
  assert.deepEqual(fastEvents.map((item) => item.evt), ['tickle', 'praise'])

  const jitter = createRubDetector()
  const jitterEvents = simulateRubStrokes(jitter, { strokePx: 5, stepPx: 5, strokes: 30 })
  assert.deepEqual(jitterEvents, [])

  // 先滑过一段再原地 5px 抖动，同样不能触发换向。
  const afterSlide = createRubDetector()
  afterSlide.move(100, 1000)
  afterSlide.move(132, 1020)
  const postJitter = []
  for (let i = 0; i < 20; i += 1) {
    const evt = afterSlide.move(i % 2 === 0 ? 127 : 132, 1040 + i * 20)
    if (evt) postJitter.push(evt)
  }
  assert.deepEqual(postJitter, [])
})

test('移出角色、停顿超时与冷却时间会正确重置抚摸状态', () => {
  const rub = createRubDetector({ resetMs: 650, cooldownMs: 15000 })
  // 划 3 段建立 2 次换向后离开角色，再回来从零起算。
  simulateRubStrokes(rub, { strokePx: 40, stepPx: 8, strokes: 3 })
  assert.equal(rub.turns, 2)
  rub.reset()
  assert.equal(rub.turns, 0)

  // 停顿超过 resetMs 后重新起算。
  rub.move(100, 1000)
  rub.move(140, 1020)
  rub.move(100, 1040)
  assert.equal(rub.turns, 1)
  rub.move(140, 2000)
  assert.equal(rub.turns, 0)

  // 15 秒冷却内再次连续抚摸不会重复触发 praise。
  const first = simulateRubStrokes(rub, { strokePx: 40, stepPx: 8, strokes: 9 })
  assert.deepEqual(first.map((item) => item.evt), ['tickle', 'praise'])
  const again = []
  let now = first[first.length - 1].now + 1000
  let x = 200
  rub.move(x, now)
  for (let s = 0; s < 10; s += 1) {
    x += s % 2 === 0 ? 40 : -40
    now += 40
    const evt = rub.move(x, now)
    if (evt) again.push(evt)
  }
  assert.deepEqual(again, ['tickle'])
})

test('唤醒当次按下不计入连戳，下次独立按压立即计数，且键盘 Enter/Space 规则一致', () => {
  const ctrl = createWakePokeController()

  // 轻触唤醒：pointerdown 唤醒并标记仅吞掉这一次 click。
  assert.deepEqual(ctrl.onPointerDown({ isSleeping: true, isDeep: false, onTarget: true }), {
    action: 'wake',
    bypassGuard: true,
  })
  assert.equal(ctrl.onClick({ isSleeping: false, isAway: false, isCheering: false, isBusy: false, now: 1000 }).action, 'wake-suppressed')
  assert.equal(ctrl.pokes, 0)

  // 紧接着 60ms 内快速轻触三次，应立即计为 1、2、3（不再被 500ms 吞掉）。
  for (let expected = 1; expected <= 3; expected += 1) {
    assert.equal(ctrl.onPointerDown({ isSleeping: false, isDeep: false, onTarget: true }).action, 'none')
    const click = ctrl.onClick({ isSleeping: false, isAway: false, isCheering: false, isBusy: false, now: 1000 + expected * 60 })
    assert.deepEqual(click, { action: 'poke', pokes: expected })
  }

  // 键盘 Enter 唤醒：同样只忽略唤醒这次合成 click，下一次 Enter 立即计数。
  const kb = createWakePokeController()
  assert.deepEqual(kb.onKeyDown({ key: 'Enter', repeat: false, isSleeping: true, isDeep: false, onTarget: true }), {
    action: 'wake',
    bypassGuard: true,
  })
  assert.equal(kb.onClick({ isSleeping: false, isAway: false, isCheering: false, isBusy: false, now: 2000 }).action, 'wake-suppressed')
  assert.equal(kb.onKeyDown({ key: 'Enter', repeat: false, isSleeping: false, isDeep: false, onTarget: true }).action, 'none')
  assert.deepEqual(kb.onClick({ isSleeping: false, isAway: false, isCheering: false, isBusy: false, now: 2080 }), {
    action: 'poke',
    pokes: 1,
  })

  // 键盘 Space 唤醒同理；第 5 下触发 restless，第 8 下触发 leave 并归零。
  const sp = createWakePokeController()
  assert.equal(sp.onKeyDown({ key: ' ', repeat: false, isSleeping: true, isDeep: false, onTarget: true }).action, 'wake')
  assert.equal(sp.onClick({ isSleeping: false, isAway: false, isCheering: false, isBusy: false, now: 3000 }).action, 'wake-suppressed')
  const seq = []
  for (let i = 1; i <= 8; i += 1) {
    sp.onKeyDown({ key: ' ', repeat: false, isSleeping: false, isDeep: false, onTarget: true })
    seq.push(sp.onClick({ isSleeping: false, isAway: false, isCheering: false, isBusy: false, now: 3000 + i * 120 }).action)
  }
  assert.deepEqual(seq, ['poke', 'poke', 'poke', 'poke', 'restless', 'poke', 'poke', 'leave'])
  assert.equal(sp.pokes, 0)

  // 点舞台外唤醒，再点角色应立即算第 1 下。
  const outside = createWakePokeController()
  assert.deepEqual(outside.onPointerDown({ isSleeping: true, isDeep: false, onTarget: false }), {
    action: 'wake',
    bypassGuard: false,
  })
  assert.deepEqual(outside.onClick({ isSleeping: false, isAway: false, isCheering: false, isBusy: false, now: 4050 }), {
    action: 'poke',
    pokes: 1,
  })
})

test('奶蛙毛绒弹簧：按下立即压缩、按住保持、连戳继承形变且越压越扁、松手自然回弹', () => {
  const spring = createPlushSpring()
  let now = 0

  // 按下第一帧即产生明显压缩，且持续按住 160ms 保持压扁不回弹。
  spring.pressDown(now)
  now += 16
  const first = spring.step(16, now)
  assert.ok(first.active && first.q > 0.05 && first.sx > 1 && first.sy < 1)

  let held = first
  for (let i = 0; i < 10; i += 1) {
    now += 16
    held = spring.step(16, now)
  }
  assert.ok(held.q > 0.75 && held.sy < 0.91, `expected held squish, got q=${held.q} sy=${held.sy}`)

  // 松手后回弹并出现柔软过冲（q < 0, sy > 1），最终自然归零。
  spring.pressUp(now)
  let minQ = held.q
  let beforeSecondPress = held
  for (let i = 0; i < 6; i += 1) {
    now += 16
    beforeSecondPress = spring.step(16, now)
    minQ = Math.min(minQ, beforeSecondPress.q)
  }
  // 96ms 时仍在回弹途中，此时再戳必须继承当前形变（不能跳回 scale(1)），且压得比单次更深。
  const qBefore = beforeSecondPress.q
  assert.ok(Math.abs(qBefore) > 0.05)
  spring.pressDown(now)
  now += 16
  const rightAfter = spring.step(16, now)
  assert.ok(Math.abs(rightAfter.q - qBefore) < 0.35, 'should inherit deformation instead of snapping to 0')

  let maxComboQ = rightAfter.q
  for (let i = 0; i < 12; i += 1) {
    now += 16
    maxComboQ = Math.max(maxComboQ, spring.step(16, now).q)
  }
  assert.ok(maxComboQ > held.q + 0.05, `expected deeper combo squish (${maxComboQ} > ${held.q})`)

  // 松手完整模拟直至自然落定，应有轻微向上过冲并最终归于静止。
  spring.pressUp(now)
  let settled = false
  for (let i = 0; i < 120; i += 1) {
    now += 16
    const s = spring.step(16, now)
    minQ = Math.min(minQ, s.q)
    if (!s.active) {
      settled = true
      assert.equal(s.transform, '')
      break
    }
  }
  assert.ok(minQ < -0.1, `expected buoyant rebound overshoot, got minQ=${minQ}`)
  assert.ok(settled, 'spring should settle cleanly to rest')

  // 极短点击（5ms 按下抬起）也应产生可见压缩。
  const quick = createPlushSpring()
  quick.pressDown(0)
  quick.pressUp(5)
  let peak = 0
  for (let t = 16; t <= 160; t += 16) {
    peak = Math.max(peak, quick.step(16, t).q)
  }
  assert.ok(peak > 0.35, `expected short tap compression, got peak=${peak}`)
})

test('批量飞星排程：单人保持约 1 秒，8 人错峰在约 2 秒内落定，大批量不丢 ID', () => {
  const single = planStarBatch([42])
  assert.equal(single.length, 1)
  assert.deepEqual(single[0], { ids: [42], delayMs: 0, durationMs: 960 })

  const eight = planStarBatch([1, 2, 3, 4, 5, 6, 7, 8])
  assert.equal(eight.length, 8)
  assert.deepEqual(eight.flatMap((step) => step.ids), [1, 2, 3, 4, 5, 6, 7, 8])
  assert.ok(eight[1].delayMs > 0 && eight[1].delayMs < 250)
  const totalEightMs = eight[eight.length - 1].delayMs + eight[eight.length - 1].durationMs
  assert.ok(totalEightMs <= 2100, `expected 8 stars to finish <= 2100ms, got ${totalEightMs}ms`)

  const many = planStarBatch(Array.from({ length: 25 }, (_, i) => i + 1))
  assert.equal(many.length, 10)
  assert.deepEqual(many.flatMap((step) => step.ids), Array.from({ length: 25 }, (_, i) => i + 1))
  const totalManyMs = many[many.length - 1].delayMs + many[many.length - 1].durationMs
  assert.ok(totalManyMs <= 2100, `expected 25 stars to finish <= 2100ms, got ${totalManyMs}ms`)
})

test('帧间隔缓动在不同刷新率下保持一致速度，且近七日刻度跟随显示进度', () => {
  const one60 = smoothStep(0.16, 16.6667)
  const half120 = smoothStep(0.16, 8.33335)
  const two120 = 1 - (1 - half120) ** 2
  assert.ok(Math.abs(one60 - two120) < 1e-6)

  const sampleData = { local_day: '2026-12-14', session_status: 'ready', contacts: [], jobs: [] }
  const sampleDelivery = { tally: { selected: 8, delivered: 8, hasAnyUncertainToday: false } }
  const midFlight = deriveRhythmDays(sampleData, sampleDelivery, { deliveredToday: 2 })
  const landedAll = deriveRhythmDays(sampleData, sampleDelivery, { deliveredToday: 8 })
  assert.equal(midFlight.days[6].state, 'pending')
  assert.equal(landedAll.days[6].state, 'done')
})
