import { useEffect, useImperativeHandle, useRef, useState } from 'react'
import { saveSparkCast, SPARK_CAST } from '../data/sparkCast.js'
import { GIANT_IMAGE_URLS, giantImagesFor, SparkGiant } from './SparkGiant.jsx'
import { MASCOT_IMAGE_URLS, SparkMascot } from './SparkMascot.jsx'

const other = (value) => (value === 'giant' ? 'frog' : 'giant')
// 换班最多等这么久；网再慢也先请走上一位，新的一位图到了再出来。
const WARM_TIMEOUT = 5000

const warmed = new Map()
function warmImage(src) {
  if (!warmed.has(src)) {
    const img = new Image()
    img.decoding = 'async'
    img.src = src
    const ready = typeof img.decode === 'function'
      ? img.decode()
      : new Promise((resolve, reject) => {
        img.onload = resolve
        img.onerror = reject
      })
    warmed.set(src, ready.then(() => true, () => {
      warmed.delete(src)
      return false
    }))
  }
  return warmed.get(src)
}
// 眼下要用的那几张图先取到并解码，再请他上场。身体那张没取到时返回 false。
function warmCast(value, mood) {
  const first = value === 'giant' ? giantImagesFor(mood) : MASCOT_IMAGE_URLS
  const ready = Promise.all(first.map(warmImage))
  if (value === 'giant') ready.then(() => GIANT_IMAGE_URLS.forEach(warmImage))
  return ready.then(([body]) => body)
}

// 续火花首次连接与工作台共用的值班角色（D-140）：奶蛙或灭建国，一次只上一位。
// 值班表统一管理交接：手动选择始终优先并写入设备偏好；
// 连戳八下触发的临时顶班只管这一次打开，不改设备偏好；
// 下一位主图到齐前原角色留在台上，期间点回原角色可立即取消退场并恢复可点击状态。
export function SparkCast({ duty, onDutyChange, mood, onLand, ref }) {
  // 图已经到齐、站到桌后的那一位。眼睛是代码画的，先上场会只有一双眼珠飘在半空（D-200）。
  const [onStage, setOnStage] = useState(null)
  const [coming, setComing] = useState(null)
  const [swapped, setSwapped] = useState(false)
  const [focusNext, setFocusNext] = useState(false)
  const castRef = useRef(null)
  const actorRef = useRef(null)
  const moodRef = useRef(mood)
  const dutyRef = useRef(duty)
  const callRef = useRef(0)
  const abortWarmRef = useRef(null)

  useEffect(() => {
    moodRef.current = mood
    dutyRef.current = duty
  }, [mood, duty])

  useEffect(() => {
    if (onStage === duty) return undefined
    let current = true
    void warmCast(duty, moodRef.current).then((arrived) => { if (current && arrived) setOnStage(duty) })
    return () => { current = false }
  }, [duty, onStage])

  useEffect(() => () => {
    callRef.current += 1
    abortWarmRef.current?.()
    abortWarmRef.current = null
  }, [])

  useImperativeHandle(ref, () => ({
    cue: (kind, el, options) => actorRef.current?.cue(kind, el, options),
    cheer: (scene) => actorRef.current?.cheer(scene),
    deliver: (ids) => {
      if (actorRef.current) return actorRef.current.deliver(ids)
      ids.forEach((id) => onLand?.(id))
      return Promise.resolve()
    },
  }), [onLand])

  function clearPendingWarm() {
    abortWarmRef.current?.()
    abortWarmRef.current = null
  }

  function warmWithCancel(value) {
    clearPendingWarm()
    let settled = false
    let resolveReady
    const ready = new Promise((resolve) => { resolveReady = resolve })
    const finish = (arrived) => {
      if (settled) return
      settled = true
      window.clearTimeout(timer)
      abortWarmRef.current = null
      resolveReady(arrived)
    }
    const timer = window.setTimeout(() => finish(false), WARM_TIMEOUT)
    abortWarmRef.current = () => finish(false)
    void warmCast(value, moodRef.current).then(finish)
    return ready
  }

  function commitSwitch(value, arrived) {
    const active = document.activeElement
    const keepFocus = Boolean(active && castRef.current?.contains(active) && active.matches('.sp-mascot, .sp-giant'))
    setComing(null)
    onDutyChange(value)
    if (arrived) setOnStage(value)
    setSwapped(true)
    setFocusNext(keepFocus)
  }

  function bringOn(value) {
    const call = ++callRef.current
    setComing(value)
    void warmWithCancel(value).then((arrived) => {
      if (callRef.current !== call) return
      commitSwitch(value, arrived)
    })
  }

  function handleLeaveRequest() {
    const next = other(dutyRef.current)
    const call = ++callRef.current
    setComing(next)
    let arrived = false
    const ready = warmWithCancel(next).then((value) => { arrived = value })
    return {
      ready,
      isCancelled: () => callRef.current !== call,
      commit: () => {
        if (callRef.current !== call) return
        commitSwitch(next, arrived)
      },
    }
  }

  function choose(value) {
    saveSparkCast(value)
    if (value === dutyRef.current) {
      callRef.current += 1
      clearPendingWarm()
      setComing(null)
      actorRef.current?.cancelLeave()
      return
    }
    bringOn(value)
  }

  const warmOther = () => { void warmCast(other(dutyRef.current), moodRef.current) }

  const actor = {
    ref: actorRef,
    mood,
    onLand,
    onLeaveRequest: handleLeaveRequest,
    onRestless: warmOther,
    enter: swapped,
    autoFocus: focusNext,
  }
  const shown = coming ?? duty

  return (
    <div className="sp-cast" ref={castRef} data-first={swapped ? undefined : 'true'}>
      {onStage !== duty && (
        <div className="sp-stage" aria-hidden="true"><span className="sp-m-desk" /></div>
      )}
      {onStage === duty && (duty === 'giant'
        ? <SparkGiant key="giant" {...actor} />
        : <SparkMascot key="frog" {...actor} />)}
      <div className="sp-duty" role="group" aria-label="值班角色" aria-busy={coming ? 'true' : undefined}>
        <span className="sp-duty-label" aria-hidden="true">值班</span>
        {SPARK_CAST.map((item) => (
          <button
            key={item.value}
            type="button"
            className="sp-duty-pick"
            aria-pressed={shown === item.value}
            onPointerEnter={item.value === duty ? undefined : warmOther}
            onFocus={item.value === duty ? undefined : warmOther}
            onClick={() => choose(item.value)}
          >
            {item.label}
          </button>
        ))}
      </div>
    </div>
  )
}
