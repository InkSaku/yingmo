import { useEffect, useRef, useState } from 'react'
import { readSparkCast, saveSparkCast, SPARK_CAST } from '../data/sparkCast.js'
import { GIANT_IMAGE_URLS, giantImagesFor, SparkGiant } from './SparkGiant.jsx'
import { MASCOT_IMAGE_URLS, SparkMascot } from './SparkMascot.jsx'

const other = (value) => (value === 'giant' ? 'frog' : 'giant')
// 换班最多等这么久；网再慢也先换上，图到了自己显出来。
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
    warmed.set(src, ready.catch(() => {}))
  }
  return warmed.get(src)
}
// 新角色眼下要用的那几张图先取到并解码，再请他上场，免得桌后空着。
function warmCast(value, mood) {
  const first = value === 'giant' ? giantImagesFor(mood) : MASCOT_IMAGE_URLS
  const ready = Promise.all(first.map(warmImage))
  if (value === 'giant') ready.then(() => GIANT_IMAGE_URLS.forEach(warmImage))
  return ready
}

// 续火花扉页右侧的值班角色（D-140）：奶蛙或灭建国，一次只上一位。
// 舞台右上角的值班表由用户自己选，选择记在这台设备上；
// 连戳八下把值班的气跑了，另一位顶班，只算这一次打开，不改用户的选择。
// 换班时旧角色留在桌后，等新角色的图到齐再交接；连戳到第五下、指到值班表时就开始取图。
// ref 交给正在值班的那一位，页面照旧调用 cue、cheer、deliver。
export function SparkCast({ mood, onLand, ref }) {
  const [duty, setDuty] = useState(readSparkCast)
  const [coming, setComing] = useState(null)
  const [swapped, setSwapped] = useState(false)
  const [focusNext, setFocusNext] = useState(false)
  const castRef = useRef(null)
  const moodRef = useRef(mood)
  const dutyRef = useRef(duty)
  const callRef = useRef(0)

  useEffect(() => {
    moodRef.current = mood
    dutyRef.current = duty
  }, [mood, duty])

  function bringOn(value) {
    const call = ++callRef.current
    setComing(value)
    const timeout = new Promise((resolve) => { window.setTimeout(resolve, WARM_TIMEOUT) })
    Promise.race([warmCast(value, moodRef.current), timeout]).then(() => {
      if (callRef.current !== call) return
      const active = document.activeElement
      const keepFocus = Boolean(active && castRef.current?.contains(active) && active.matches('.sp-mascot, .sp-giant'))
      setComing(null)
      setDuty(value)
      setSwapped(true)
      setFocusNext(keepFocus)
    })
  }
  function choose(value) {
    saveSparkCast(value)
    if (value === dutyRef.current) {
      callRef.current += 1
      setComing(null)
      return
    }
    bringOn(value)
  }
  const warmOther = () => { void warmCast(other(dutyRef.current), moodRef.current) }
  const handleLeave = () => bringOn(other(dutyRef.current))

  const actor = {
    ref,
    mood,
    onLand,
    onLeave: handleLeave,
    onRestless: warmOther,
    enter: swapped,
    autoFocus: focusNext,
  }
  const shown = coming ?? duty

  return (
    <div className="sp-cast" ref={castRef}>
      {duty === 'giant'
        ? <SparkGiant key="giant" {...actor} />
        : <SparkMascot key="frog" {...actor} />}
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
