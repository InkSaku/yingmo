// 「山灯」随编辑器一起加载，保存修改时封面只停留 125 毫秒。
import mountainNight from '../assets/illustration/studio-mountain-night.svg?inline'

export function PublishedCoverArt({ night }) {
  if (night) return <img className="published-art" src={mountainNight} alt="" />

  // 「过水」，白鹭乘纸船，远处一轮落日。
  return (
    <svg className="published-art" viewBox="0 0 270 184" fill="none" stroke="currentColor"
      strokeWidth="3.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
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
    </svg>
  )
}
