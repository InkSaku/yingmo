import assert from 'node:assert/strict'
import test from 'node:test'
import { wheelDestination, wheelDigits } from '../../src/motion/timeWheel.js'

test('时、分各自循环，跨过零点和多圈仍显示两位', () => {
  assert.equal(wheelDigits(24, 24), '00')
  assert.equal(wheelDigits(-1, 24), '23')
  assert.equal(wheelDigits(-121, 60), '59')
  assert.equal(wheelDigits(184, 60), '04')
})

test('按住再松手和慢拖都取中线最近的数，临界位置与确认读数相同', () => {
  for (const position of [59.49, 59.51, -.4, -.6, 29]) {
    for (const speed of [-.3, 0, .3]) {
      assert.equal(wheelDigits(wheelDestination(position, speed, 60), 60), wheelDigits(position, 60))
    }
  }
  assert.equal(wheelDigits(59.51, 60), '00')
  assert.equal(wheelDigits(-.6, 60), '59')
})

test('快拨随速度增加滑行距离，正反方向对称，惯性最多走半圈', () => {
  const moderate = wheelDestination(0, 1, 60)
  const fast = wheelDestination(0, 2, 60)
  assert.ok(moderate > 1 && fast > moderate && fast >= 10)
  assert.equal(wheelDestination(0, -2, 60), -fast)
  for (const size of [24, 60]) {
    assert.equal(wheelDestination(5, 50, size), 5 + size / 2)
    assert.equal(wheelDestination(5, -50, size), 5 - size / 2)
  }
})
