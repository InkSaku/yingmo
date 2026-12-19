// 同一只白鹭的三个瞬间。喙尖的一滴墨、书签和远处的太阳共用一处陶色。
function Writing() {
  return (
    <>
      {/* 长喙垂到纸面，脚下的水纹连成一笔。 */}
      <path d="M85 110q-9 4-15 11l12 10M106 113c-2 11 0 20 2 29l15-1" strokeWidth="3.1" />
      <path d="m71 122-8 1m45 19-7 3m8-3 11 2" strokeWidth="2.1" />
      <path d="M35 100c18-5 29-24 53-32 15-5 25-4 35-10 14-9 13-36 44-36 32 0 26 32 33 43 10 1 16 8 14 19" />
      <path d="M205 92c-16-1-21-16-22-32-1-11-4-21-14-21-15-1-16 18-20 36-5 26-20 39-46 38-14-1-29-5-40-12" />
      <path d="M125 74c-20 2-28 29-80 34l10-9-20 1" />
      <path fill="currentColor" stroke="none" d="M96 75c-17 0-25 17-49 21 32-1 29-16 49-21Zm111 13q4-4 9-5 3 23 2 51-9-29-11-46Z" />
      <circle cx="203" cy="77.5" r="2.9" fill="currentColor" stroke="none" />
      <path d="M19 145q20-2 39-1m6 14c32 0 73-5 91-17 14-10 8-18-2-9-15 14 1 23 19 19l28-6" strokeWidth="2.8" />
      <path d="M105 167q17-4 30-4M200 65q7 0 14-6" strokeWidth="1.9" />
      <circle className="published-spot" cx="219" cy="143" r="8.5" />
    </>
  )
}

function Reading() {
  return (
    <>
      {/* 鹭喙衔着一角纸页，书签落在书缝外。 */}
      <path d="M30 98c25-2 57 5 96 28 37-21 75-28 119-25l-13 38c-32-5-68 0-106 13-26-15-63-21-85-20Z" />
      <path d="M49 98c18-9 49-4 77 26m0 4-.6 22m10-27c21-17 57-29 89-27M28 111l8 29c34 0 68 7 88 18 38-11 71-16 112-11l9-26" strokeWidth="2.4" />
      <path d="M126 125c-12-20-33-37-59-43 14-13 35-20 56-23 3 21 7 43 3 66Z" fill="var(--book-stock)" />
      <path d="M165 75l.6 31M180 78l3 23" />
      <path d="M147 42c1-14 10-23 23-21 16 2 15 17 20 27 6 12 20 16 36 17-21 12-45 18-65 8-16-9-9-24-7-31" />
      <path d="M177 49c4 7 15 12 21 13-7 8-34 8-32-11" strokeWidth="2.5" />
      <path d="M170 21c8-1 16 1 22 5" strokeWidth="2" />
      <path d="M148 38l-26 21 31-14" fill="currentColor" strokeWidth="2.4" />
      <circle cx="158" cy="36" r="2.7" fill="currentColor" stroke="none" />
      <path d="M103 130c-6 7-8 16-21 25" strokeWidth="2.4" />
      <circle className="published-spot" cx="80" cy="157" r="8.5" />
    </>
  )
}

function Sailing() {
  return (
    <>
      {/* 纸船托住白鹭。 */}
      <circle className="published-spot" cx="203" cy="38" r="10" />
      <path d="M104 90q.5 8 0 19M115 87l.5 16" />
      <path d="M134 34c-3-9-15-13-23-8-12 7-5 23-15 34-10 11-25 14-41 16 19 14 51 21 66 7 13-13-5-34 7-42" />
      <path d="M111 26q-10 1-16 8" strokeWidth="2.4" />
      <path d="M131 33l36 6-38 2Z" fill="currentColor" strokeWidth="2.3" />
      <circle cx="121" cy="34" r="2.8" fill="currentColor" stroke="none" />
      <path d="M80 78c9 2 25 1 29-13" strokeWidth="2.5" />
      <path d="M39 100q44 12 98 20c34-6 68-16 101-29-14 19-28 34-45 49-35 4-75 6-110 4Z" />
      <path d="M101 112q25-20 53-36l32 32m-32-30q-6 17-16 41m-1 1-47 22m49-22 52 19" strokeWidth="3" />
      <path d="M17 147c22-1 40-4 61-3m119-5c19 0 32-3 60-3M72 156c16 1 30-2 52-1m27-2 35-2m-77 14 28-1" strokeWidth="2.7" />
    </>
  )
}

// 按稿件编号选画，改篇名、网址、可见范围都不换封面。
const scenes = [Sailing, Writing, Reading]

export function PublishedCoverArt({ id }) {
  const Scene = scenes[id % scenes.length] ?? Sailing
  return (
    <svg className="published-art" viewBox="0 0 270 184" fill="none" stroke="currentColor"
      strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <Scene />
    </svg>
  )
}
