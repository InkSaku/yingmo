import { Fragment, useEffect, useId, useImperativeHandle, useLayoutEffect, useRef } from 'react'
import deskUrl from '../assets/spark/mascot-desk.webp'
import standUrl from '../assets/spark/mascot-stand.webp'
import starUrl from '../assets/spark/mascot-star.webp'
import { createSparkMascot, eyeLidShape, MASCOT_POSES } from '../motion/sparkMascot.js'

export const SPARK_STAR_URL = starUrl

const LID_EDGE = '#776628'
const LID_SHADOW = '#b29c47'

// 两个 #rrggbb 按比例混色，用来给眼皮的球面高光取色。
function mixHex(a, b, t) {
  const pa = a.match(/\w\w/g).map((h) => parseInt(h, 16))
  const pb = b.match(/\w\w/g).map((h) => parseInt(h, 16))
  return `#${pa.map((v, i) => Math.round(v + (pb[i] - v) * t).toString(16).padStart(2, '0')).join('')}`
}

function EyeLayer({ name, uid }) {
  const pose = MASCOT_POSES[name]
  return (
    <svg
      className="sp-m-eyes"
      viewBox={`0 0 ${pose.w} ${pose.h}`}
      aria-hidden="true"
      focusable="false"
      data-eyes={name}
    >
      <defs>
        {pose.eyes.map((eye, index) => {
          const [cx, cy, rx, ry] = eye.iris
          const id = `${uid}${name}${index}`
          return (
            <Fragment key={id}>
              <clipPath id={`${id}i`}>
                <ellipse cx={cx} cy={cy} rx={rx - 0.5} ry={ry - 0.5} />
              </clipPath>
              <clipPath id={`${id}l`}>
                <ellipse cx={cx} cy={cy} rx={rx + 2.2} ry={ry + 2.2} />
              </clipPath>
              {/* 眼皮盖在凸出的眼球上：按眼球取球面明暗，高光在左上 */}
              <radialGradient
                id={`${id}s`}
                gradientUnits="userSpaceOnUse"
                cx={cx - rx * 0.3}
                cy={cy - ry * 0.42}
                r={Math.max(rx, ry) * 1.42}
              >
                <stop offset="0" stopColor={mixHex(eye.lid, '#ffffff', 0.42)} />
                <stop offset=".5" stopColor={eye.lid} />
                <stop offset="1" stopColor={LID_SHADOW} />
              </radialGradient>
              <filter id={`${id}f`} x="-30%" y="-30%" width="160%" height="160%">
                <feGaussianBlur stdDeviation={(ry * 0.09).toFixed(2)} />
              </filter>
            </Fragment>
          )
        })}
      </defs>
      {pose.eyes.map((eye, index) => {
        const id = `${uid}${name}${index}`
        const lid = eyeLidShape(eye)
        const [px, py, prx, pry] = eye.pupil
        const glint = Math.max(1.6, prx * 0.2)
        return (
          <g key={id} data-eye={index}>
            <g clipPath={`url(#${id}i)`}>
              <ellipse data-part="pupil" cx={px} cy={py} rx={prx} ry={pry} fill="#141310" />
              <circle data-part="glint" cx={px - prx * 0.34} cy={py - pry * 0.38} r={glint} fill="rgb(255 255 255 / 74%)" />
              <circle data-part="glint2" cx={px + prx * 0.3} cy={py + pry * 0.32} r={glint * 0.42} fill="rgb(255 255 255 / 42%)" />
              <ellipse
                data-part="lid-shade"
                cx={lid.cx}
                cy={lid.top - lid.ry + lid.shade}
                rx={lid.rx}
                ry={lid.ry}
                fill="rgb(52 44 12 / 34%)"
                filter={`url(#${id}f)`}
              />
            </g>
            <g clipPath={`url(#${id}l)`}>
              <ellipse
                data-part="lid-top"
                cx={lid.cx}
                cy={lid.top - lid.ry}
                rx={lid.rx}
                ry={lid.ry}
                fill={`url(#${id}s)`}
                stroke={LID_EDGE}
                strokeOpacity=".78"
                strokeWidth={lid.lash}
              />
              <ellipse
                data-part="lid-bottom"
                cx={lid.cx}
                cy={lid.bottom + lid.ry}
                rx={lid.rx}
                ry={lid.ry}
                fill={`url(#${id}s)`}
                stroke={LID_EDGE}
                strokeOpacity=".32"
                strokeWidth={lid.lash * 0.7}
              />
            </g>
          </g>
        )
      })}
    </svg>
  )
}

// 续火花扉页右侧的小怪物（D-134）。心情由页面按真实状态给出，其余小动作由 motion/sparkMascot.js 负责。
// ref 暴露 cue(kind, el) 与 deliver(ids)：按钮悬停时紧张或期待，好友送达时星星飞进名单。
export function SparkMascot({ mood, onLand, ref }) {
  const rootRef = useRef(null)
  const engineRef = useRef(null)
  const moodRef = useRef(mood)
  const onLandRef = useRef(onLand)
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '')

  useEffect(() => {
    onLandRef.current = onLand
  }, [onLand])

  useLayoutEffect(() => {
    const engine = createSparkMascot(rootRef.current, {
      onLand: (id) => onLandRef.current?.(id),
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
    cheer: (text) => engineRef.current?.cheer(text),
    deliver: (ids) => {
      if (engineRef.current) return engineRef.current.deliver(ids)
      ids.forEach((id) => onLandRef.current?.(id))
      return Promise.resolve()
    },
  }), [])

  return (
    <div className="sp-stage" ref={rootRef}>
      <img className="sp-m-head-star" data-m="head-star" src={starUrl} alt="" draggable="false" />
      <img className="sp-m-lap-star" data-m="lap-star" src={starUrl} alt="" draggable="false" />
      <button type="button" className="sp-mascot" data-m="mascot" aria-label="戳一下小怪物">
        <span className="sp-m-slide" data-m="slide">
          <span className="sp-m-shadow" data-m="shadow" aria-hidden="true" />
          <span className="sp-m-turn" data-m="turn">
            <span className="sp-m-lean" data-m="lean">
              <span className="sp-m-swap" data-m="swap">
                <span className="sp-m-squash" data-m="squash">
                  <span className="sp-m-idle" data-m="idle">
                    <span className="sp-m-pose sp-m-pose--desk">
                      <img src={deskUrl} alt="" draggable="false" width="702" height="505" />
                      {/* 同一张图只露出两只爪子，打字时单独动，身体和电脑不跟着抖 */}
                      <img className="sp-m-paw sp-m-paw--l" src={deskUrl} alt="" draggable="false" width="702" height="505" />
                      <img className="sp-m-paw sp-m-paw--r" src={deskUrl} alt="" draggable="false" width="702" height="505" />
                      <EyeLayer name="desk" uid={uid} />
                    </span>
                    <span className="sp-m-pose sp-m-pose--stand">
                      <img src={standUrl} alt="" draggable="false" width="409" height="582" />
                      <EyeLayer name="stand" uid={uid} />
                    </span>
                  </span>
                </span>
              </span>
            </span>
          </span>
        </span>
      </button>
      <svg className="sp-m-sweat" data-m="sweat" viewBox="0 0 12 18" aria-hidden="true" focusable="false">
        <path d="M6 1 C 6 1 1 8 1 11.5 A 5 5 0 0 0 11 11.5 C 11 8 6 1 6 1 Z" />
        <path className="sp-m-sweat-hi" d="M3.6 10.4 Q 3.8 8.6 5 7.2" />
      </svg>
      <div className="sp-m-zzz" data-m="zzz" aria-hidden="true">
        <span>z</span>
        <span>z</span>
        <span>Z</span>
      </div>
      <p className="sp-m-note" data-m="note" aria-hidden="true" />
      <span className="sp-m-desk" data-m="desk-edge" aria-hidden="true" />
    </div>
  )
}
