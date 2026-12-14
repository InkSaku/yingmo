import { useEffect, useId, useImperativeHandle, useLayoutEffect, useRef } from 'react'
import deskUrl from '../assets/spark/mascot-desk.webp'
import standUrl from '../assets/spark/mascot-stand.webp'
import starUrl from '../assets/spark/mascot-star.webp'
import { createSparkMascot, eyeLidShape, lidLook, MASCOT_POSES } from '../motion/sparkMascot.js'

export const SPARK_STAR_URL = starUrl
export const MASCOT_IMAGE_URLS = [deskUrl, standUrl, starUrl]

// 两个 #rrggbb 按比例混色：眼皮的高光、睫毛线和眼睑边缘都从周围的毛色里取。
function mixHex(a, b, t) {
  const pa = a.match(/\w\w/g).map((h) => parseInt(h, 16))
  const pb = b.match(/\w\w/g).map((h) => parseInt(h, 16))
  return `#${pa.map((v, i) => Math.round(v + (pb[i] - v) * t).toString(16).padStart(2, '0')).join('')}`
}

// 睫毛线和眼睑边缘在两个眼角淡出，免得像帽檐。
function EdgeFade({ id, color, from, to }) {
  return (
    <linearGradient id={id} gradientUnits="userSpaceOnUse" x1={from} y1="0" x2={to} y2="0">
      <stop offset="0" stopColor={color} stopOpacity="0" />
      <stop offset=".24" stopColor={color} />
      <stop offset=".76" stopColor={color} />
      <stop offset="1" stopColor={color} stopOpacity="0" />
    </linearGradient>
  )
}

// 一只眼睛的瞳孔、高光和上下眼皮。眼皮用这只眼睛周围的真实毛色做成一团绒毛鼓包，
// 边缘羽化进脸里；盖下来的那条边有睫毛线和一道受光的眼睑边，眼球上落一道软影。
// 闭到下半时，眼球和脸之间出现接触阴影。几何与透明度见 motion/sparkMascot.js 的 lidLook。
function Eye({ eye, index, id }) {
  const [cx, cy, rx, ry, tilt = 0] = eye.iris
  const [top, bottom] = eye.fur
  const lid = eyeLidShape(eye)
  const look = lidLook(lid, 0, 0)
  const [px, py, prx, pry] = eye.pupil
  const glint = Math.max(1.6, prx * 0.2)
  const turn = `rotate(${tilt} ${cx} ${cy})`
  const reach = Math.max(lid.rx, lid.ry) + 8
  const lashColor = mixHex(bottom, '#2a2106', 0.6)
  const rimColor = mixHex(top, '#ffffff', 0.4)
  const d = look.d
  const o = look.opacity
  return (
    <g data-eye={index}>
      <defs>
        <clipPath id={`${id}i`}>
          <ellipse cx={cx} cy={cy} rx={rx - 0.5} ry={ry - 0.5} transform={turn} />
        </clipPath>
        <filter id={`${id}b`} x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation={lid.feather} />
        </filter>
        <mask id={`${id}m`} maskUnits="userSpaceOnUse" x={cx - reach} y={cy - reach} width={reach * 2} height={reach * 2}>
          <ellipse cx={cx} cy={cy} rx={lid.rx} ry={lid.ry} transform={turn} fill="#fff" filter={`url(#${id}b)`} />
        </mask>
        <radialGradient id={`${id}g`} gradientUnits="userSpaceOnUse" cx={cx - rx * 0.16} cy={cy - ry * 0.3} r={Math.max(rx, ry) * 1.6}>
          <stop offset="0" stopColor={mixHex(top, '#ffffff', 0.07)} />
          <stop offset=".4" stopColor={top} />
          <stop offset=".78" stopColor={bottom} />
          <stop offset="1" stopColor={mixHex(bottom, '#000000', 0.08)} />
        </radialGradient>
        <linearGradient
          id={`${id}c`}
          gradientUnits="userSpaceOnUse"
          gradientTransform={`rotate(${-tilt} ${cx} ${cy})`}
          x1={cx}
          y1={cy - ry}
          x2={cx}
          y2={cy + ry}
        >
          <stop offset=".35" stopColor="#4a3c0c" stopOpacity="0" />
          <stop offset="1" stopColor="#4a3c0c" stopOpacity=".6" />
        </linearGradient>
        <EdgeFade id={`${id}x`} color={lashColor} from={cx - lid.chord} to={cx + lid.chord} />
        <EdgeFade id={`${id}r`} color={rimColor} from={cx - lid.chord} to={cx + lid.chord} />
        <filter id={`${id}n`} x="-10%" y="-10%" width="120%" height="120%" colorInterpolationFilters="sRGB">
          <feTurbulence type="fractalNoise" baseFrequency="0.5 0.32" numOctaves="3" seed={index + 3} result="t" />
          <feColorMatrix in="t" type="matrix" values="1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 0 0 0 0 1" result="g0" />
          <feGaussianBlur in="g0" stdDeviation=".45" result="g" />
          <feComposite in="SourceGraphic" in2="g" operator="arithmetic" k1="0" k2="1" k3=".07" k4="-.035" result="mix" />
          <feComposite in="mix" in2="SourceGraphic" operator="in" />
        </filter>
        <filter id={`${id}s`} x="-20%" y="-40%" width="140%" height="180%">
          <feGaussianBlur stdDeviation={lid.shade * 0.7} />
        </filter>
        <filter id={`${id}l`} x="-10%" y="-60%" width="120%" height="220%">
          <feGaussianBlur stdDeviation={(lid.lash * 0.22).toFixed(2)} />
        </filter>
        <filter id={`${id}k`} x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation={(lid.lash * 0.7).toFixed(2)} />
        </filter>
      </defs>
      <g clipPath={`url(#${id}i)`}>
        <ellipse data-part="pupil" cx={px} cy={py} rx={prx} ry={pry} fill="#141310" />
        <circle data-part="glint" cx={px - prx * 0.34} cy={py - pry * 0.38} r={glint} fill="rgb(255 255 255 / 74%)" />
        <circle data-part="glint2" cx={px + prx * 0.3} cy={py + pry * 0.32} r={glint * 0.42} fill="rgb(255 255 255 / 42%)" />
        <path
          data-part="lid-top-shadow"
          d={d['lid-top-shadow']}
          opacity={o['lid-top-shadow']}
          transform={`translate(0 ${lid.shade})`}
          fill="rgb(36 32 8)"
          filter={`url(#${id}s)`}
        />
      </g>
      <g mask={`url(#${id}m)`}>
        <path data-part="lid-bottom" d={d['lid-bottom']} fill={`url(#${id}g)`} filter={`url(#${id}n)`} />
        <path
          data-part="lid-bottom-rim"
          d={d['lid-bottom-rim']}
          opacity={o['lid-bottom-rim']}
          transform={`translate(0 ${lid.lash * 0.9})`}
          fill="none"
          stroke={`url(#${id}r)`}
          strokeWidth={lid.lash * 0.8}
          strokeLinecap="round"
          filter={`url(#${id}l)`}
        />
        <path
          data-part="lid-bottom-edge"
          d={d['lid-bottom-edge']}
          opacity={o['lid-bottom-edge']}
          fill="none"
          stroke={`url(#${id}x)`}
          strokeWidth={lid.lash * 0.7}
          strokeLinecap="round"
          filter={`url(#${id}l)`}
        />
        <path data-part="lid-top" d={d['lid-top']} fill={`url(#${id}g)`} filter={`url(#${id}n)`} />
        <path
          data-part="lid-top-rim"
          d={d['lid-top-rim']}
          opacity={o['lid-top-rim']}
          transform={`translate(0 ${-lid.lash * 0.95})`}
          fill="none"
          stroke={`url(#${id}r)`}
          strokeWidth={lid.lash * 0.8}
          strokeLinecap="round"
          filter={`url(#${id}l)`}
        />
        <path
          data-part="lid-top-edge"
          d={d['lid-top-edge']}
          opacity={o['lid-top-edge']}
          fill="none"
          stroke={`url(#${id}x)`}
          strokeWidth={lid.lash}
          strokeLinecap="round"
          filter={`url(#${id}l)`}
        />
      </g>
      <ellipse
        data-part="lid-crease"
        opacity={o['lid-crease']}
        cx={cx}
        cy={cy}
        rx={lid.rx - lid.lash * 0.4}
        ry={lid.ry - lid.lash * 0.4}
        transform={turn}
        fill="none"
        stroke={`url(#${id}c)`}
        strokeWidth={lid.lash * 1.5}
        filter={`url(#${id}k)`}
      />
    </g>
  )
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
      {pose.eyes.map((eye, index) => (
        <Eye key={index} eye={eye} index={index} id={`${uid}${name}${index}`} />
      ))}
    </svg>
  )
}

// 续火花扉页右侧的奶蛙（D-134），和灭建国轮班（D-140，见 SparkCast.jsx）。
// 心情由页面按真实状态给出，其余小动作由 motion/sparkMascot.js 负责。
// ref 暴露 cue(kind, el)、cheer(scene) 与 deliver(ids)：按钮悬停时紧张或期待，
// 用户做成一件事时站起来比拇指，好友送达时星星飞进名单。连戳八下气跑时调用 onLeave 换班。
export function SparkMascot({ mood, onLand, onLeave, onLeaveRequest, onRestless, enter = false, autoFocus = false, ref }) {
  const rootRef = useRef(null)
  const engineRef = useRef(null)
  const moodRef = useRef(mood)
  const onLandRef = useRef(onLand)
  const onLeaveRef = useRef(onLeave)
  const onLeaveRequestRef = useRef(onLeaveRequest)
  const onRestlessRef = useRef(onRestless)
  const enterRef = useRef(enter)
  const autoFocusRef = useRef(autoFocus)
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '')

  useEffect(() => {
    onLandRef.current = onLand
    onLeaveRef.current = onLeave
    onLeaveRequestRef.current = onLeaveRequest
    onRestlessRef.current = onRestless
  }, [onLand, onLeave, onLeaveRequest, onRestless])

  useLayoutEffect(() => {
    const engine = createSparkMascot(rootRef.current, {
      onLand: (id) => onLandRef.current?.(id),
      onLeave: onLeaveRef.current ? () => onLeaveRef.current?.() : undefined,
      onLeaveRequest: onLeaveRequestRef.current ? () => onLeaveRequestRef.current?.() : undefined,
      onRestless: () => onRestlessRef.current?.(),
      enter: enterRef.current,
    })
    engineRef.current = engine
    engine.setMood(moodRef.current, { first: true })
    // 用键盘连戳把上一位气跑时，焦点跟着交到新上来的这位身上。
    if (autoFocusRef.current) rootRef.current.querySelector('.sp-mascot')?.focus({ preventScroll: true })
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
    cancelLeave: () => engineRef.current?.cancelLeave(),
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
      <button type="button" className="sp-mascot" data-m="mascot" aria-label="戳一下奶蛙">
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
