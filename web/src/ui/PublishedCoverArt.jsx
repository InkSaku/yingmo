// 「截稿」：句号刚落下，猫爪就伸过来了。猫身留给夜纸本身。
function CatchingDot() {
  return (
    <svg className="published-art" viewBox="0 0 270 184" fill="none" stroke="currentColor"
      strokeWidth="3.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <g transform="rotate(5 134 74) translate(2 -4)">
        <path d="M68 108q-4-16 0-32c-4-17-5-47 1-48 3-1 22 9 34 21 18-5 43-4 58 1 10-8 26-20 33-19 5 1 5 25 1 44q5 10 2 23" />
        <path d="M76 86q-15-6-34-7m35 15q-17 0-34 4m142-13q18-6 33-5m-32 12 32 2" strokeWidth="2.5" />
        <g fill="currentColor" stroke="none">
          <ellipse cx="110" cy="78" rx="11" ry="13" />
          <ellipse cx="152" cy="79" rx="11" ry="13" />
          <path d="M126 92q5-2 11 0-5 8-11 0" />
        </g>
        <g fill="var(--cover-paper)" stroke="none">
          <ellipse cx="112" cy="83" rx="6" ry="7" />
          <ellipse cx="149" cy="84" rx="6" ry="7" />
        </g>
      </g>
      <path d="M28 106q28-1 47 0m31 0q31 1 65-1m39-1 26 1" strokeWidth="3" />
      <path d="M75 109c0-21 31-20 31-2 0 14-30 15-31 2zm10 9v-6m10 6v-6" />
      <path d="M175 104c-4 7-13 11-24 14-19 6-21 29 0 30 22 1 50-20 57-45" />
      <path d="M143 146q-1-6 3-10m6 11q-1-5 3-9" strokeWidth="2.6" />
      <path d="M29 148c19-1 41-15 39-25-2-10-26 20-12 24 7 2 19-12 23-13-11 22 8 3 19 8" strokeWidth="3" />
      <circle className="published-spot" cx="121" cy="143" r="9" />
    </svg>
  )
}

export function PublishedCoverArt({ night }) {
  if (night) return <CatchingDot />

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
