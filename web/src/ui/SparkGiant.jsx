import { useEffect, useImperativeHandle, useLayoutEffect, useRef } from 'react'
import phoneUrl from '../assets/spark/giant-phone.webp'
import presbyopiaUrl from '../assets/spark/giant-presbyopia.webp'
import slamUrl from '../assets/spark/giant-slam.webp'
import sleepUrl from '../assets/spark/giant-sleep.webp'
import thumbUrl from '../assets/spark/giant-thumb.webp'
import gripUrl from '../assets/spark/giant-write-grip.webp'
import penUrl from '../assets/spark/giant-write-pen.webp'
import writeUrl from '../assets/spark/giant-write.webp'
import starUrl from '../assets/spark/mascot-star.webp'
import { createSparkGiant, GIANT_POSES } from '../motion/sparkGiant.js'

const IMAGES = {
  phone: { src: phoneUrl, w: 1018, h: 781 },
  write: { src: writeUrl, w: 949, h: 756 },
  thumb: { src: thumbUrl, w: 977, h: 771 },
  sleep: { src: sleepUrl, w: 956, h: 603 },
  slam: { src: slamUrl, w: 983, h: 761 },
  presbyopia: { src: presbyopiaUrl, w: 1128, h: 801 },
}

// 续火花扉页右侧的灭建国（D-140），和奶蛙轮班（见 SparkCast.jsx）。
// 心情由页面按真实状态给出，姿势和台词由 motion/sparkGiant.js 负责；ref 与奶蛙相同。
// 写作业那一张拆成三层：身体、笔、压在笔上的手指，只有笔在动。
export function SparkGiant({ mood, onLand, onLeave, enter = false, ref }) {
  const rootRef = useRef(null)
  const engineRef = useRef(null)
  const moodRef = useRef(mood)
  const onLandRef = useRef(onLand)
  const onLeaveRef = useRef(onLeave)
  const enterRef = useRef(enter)

  useEffect(() => {
    onLandRef.current = onLand
    onLeaveRef.current = onLeave
  }, [onLand, onLeave])

  useLayoutEffect(() => {
    const engine = createSparkGiant(rootRef.current, {
      onLand: (id) => onLandRef.current?.(id),
      onLeave: onLeaveRef.current ? () => onLeaveRef.current?.() : undefined,
      enter: enterRef.current,
    })
    engineRef.current = engine
    engine.setMood(moodRef.current, { first: true })
    return () => {
      engine.destroy()
      engineRef.current = null
    }
  }, [])

  useEffect(() => {
    moodRef.current = mood
    engineRef.current?.setMood(mood)
  }, [mood])

  useImperativeHandle(ref, () => ({
    cue: (kind, el, options) => engineRef.current?.cue(kind, el, options),
    cheer: (scene) => engineRef.current?.cheer(scene),
    deliver: (ids) => {
      if (engineRef.current) return engineRef.current.deliver(ids)
      ids.forEach((id) => onLandRef.current?.(id))
      return Promise.resolve()
    },
  }), [])

  return (
    <div className="sp-stage" data-cast="giant" ref={rootRef}>
      <button type="button" className="sp-giant" data-g="box" aria-label="戳一下灭建国">
        <span className="sp-g-jolt" data-g="jolt">
          <span className="sp-g-body">
            {Object.entries(GIANT_POSES).map(([key, pose]) => {
              const image = IMAGES[key]
              return (
                <span
                  key={key}
                  className="sp-g-pose"
                  data-g-pose={key}
                  style={{ insetInlineStart: `${pose.left}%`, inlineSize: `${pose.width}%` }}
                >
                  <img src={image.src} alt="" draggable="false" decoding="async" width={image.w} height={image.h} />
                  {key === 'write' && (
                    <>
                      <img className="sp-g-pen" src={penUrl} alt="" draggable="false" decoding="async" width={image.w} height={image.h} />
                      <img className="sp-g-grip" src={gripUrl} alt="" draggable="false" decoding="async" width={image.w} height={image.h} />
                    </>
                  )}
                </span>
              )
            })}
          </span>
        </span>
        <img className="sp-g-star" data-g="star" src={starUrl} alt="" draggable="false" />
        <span className="sp-m-zzz sp-g-zzz" data-g="zzz" aria-hidden="true">
          <span>z</span>
          <span>z</span>
          <span>Z</span>
        </span>
        <span className="sp-g-note" data-g="note" aria-hidden="true" />
      </button>
      <span className="sp-m-desk" data-g="desk-edge" aria-hidden="true" />
    </div>
  )
}
