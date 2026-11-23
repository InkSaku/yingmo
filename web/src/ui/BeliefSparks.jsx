// 首页剧场一（belief）的思维草稿星爆碎片与放射墨痕（D-041 延续）
// 全部为纯装饰内联 SVG / 笔记碎片，不设矩形卡片框，直接落在暖纸上。

export function BeliefBurstRays() {
  return (
    <svg
      className="belief-burst-rays"
      data-ps-burst-rays="0.24,0.48"
      viewBox="0 0 800 500"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      {/* 12 道不规则木刻感放射短墨线，绕开中央句子区域 */}
      <path d="M254 132L218 96" stroke="#141414" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M324 102L308 58" stroke="#141414" strokeWidth="2.1" strokeLinecap="round" />
      <path d="M402 92L400 44" stroke="#141414" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M484 104L504 60" stroke="#141414" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M558 138L600 100" stroke="#141414" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M622 204L674 188" stroke="#141414" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M632 288L686 304" stroke="#141414" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M562 362L604 402" stroke="#141414" strokeWidth="2.3" strokeLinecap="round" />
      <path d="M466 396L486 442" stroke="#141414" strokeWidth="2.1" strokeLinecap="round" />
      <path d="M338 398L318 444" stroke="#141414" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M244 360L202 398" stroke="#141414" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M174 268L120 278" stroke="#141414" strokeWidth="2.2" strokeLinecap="round" />

      {/* 6 颗手绘飞墨微点（4 颗炭黑，2 颗电光蓝呼应 ink-wit-poster 点睛） */}
      <circle cx="176" cy="176" r="3" fill="#141414" />
      <circle cx="358" cy="76" r="2.6" fill="#0085FC" />
      <circle cx="644" cy="146" r="2.8" fill="#141414" />
      <circle cx="646" cy="348" r="2.6" fill="#0085FC" />
      <circle cx="404" cy="432" r="2.8" fill="#141414" />
      <circle cx="154" cy="322" r="2.4" fill="#141414" />
    </svg>
  )
}

export function BeliefSparks() {
  return (
    <>
      <div
        className="ps-snap belief-spark"
        data-ps-tier="spark"
        data-ps-at="0.31"
        data-ps-dur="0.24"
        data-ps-drift="-10"
        data-ps-spin="-20"
        style={{ '--y': '16%', '--x': '27%', '--rot': '-5deg', '--my': '25.5%', '--mx': '15%' }}
      >
        <span className="belief-spark-math">
          <span>∇L(θ)</span>
          <svg className="belief-spark-underline" viewBox="0 0 84 16" fill="none" aria-hidden="true" focusable="false">
            <path d="M4 10C26 4 54 5 73 9" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
            <circle cx="78" cy="10" r="2.6" fill="#0085FC" />
          </svg>
        </span>
      </div>

      <div
        className="ps-snap belief-spark"
        data-ps-tier="spark"
        data-ps-at="0.33"
        data-ps-dur="0.24"
        data-ps-drift="-14"
        data-ps-spin="22"
        style={{ '--y': '15.5%', '--r': '25.5%', '--rot': '5deg', '--my': '24.5%', '--mr': '14%' }}
      >
        <svg className="belief-spark-loop" viewBox="0 0 112 58" fill="none" aria-hidden="true" focusable="false">
          <path
            d="M8 44C20 44 30 34 28 21C26 9 14 10 15 22C16 36 42 40 56 26C69 13 55 5 51 17C47 30 74 37 101 20"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M91 15L103 19L96 31"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>

      <div
        className="ps-snap belief-spark"
        data-ps-tier="spark"
        data-ps-at="0.35"
        data-ps-dur="0.25"
        data-ps-drift="-8"
        data-ps-spin="-18"
        data-ps-mobile="hide"
        style={{ '--y': '30%', '--x': '17.5%', '--rot': '-6.5deg' }}
      >
        <span className="belief-spark-revision">
          <span className="belief-spark-struck">
            O(n²)
            <svg viewBox="0 0 54 24" fill="none" aria-hidden="true" focusable="false">
              <path d="M3 18C18 13 35 8 51 5" stroke="#141414" strokeWidth="2.3" strokeLinecap="round" />
            </svg>
          </span>
          <span>→ n log n</span>
        </span>
      </div>

      <div
        className="ps-snap belief-spark"
        data-ps-tier="spark"
        data-ps-at="0.37"
        data-ps-dur="0.25"
        data-ps-drift="-12"
        data-ps-spin="18"
        data-ps-mobile="hide"
        style={{ '--y': '29.5%', '--r': '17.5%', '--rot': '4.5deg' }}
      >
        <span className="belief-spark-oval">
          <span>∑ αᵢ vᵢ</span>
          <svg viewBox="0 0 116 52" fill="none" aria-hidden="true" focusable="false">
            <path
              d="M96 14C78 4 28 5 11 19C-2 30 14 45 48 47C84 49 112 36 109 21C107 12 92 7 73 7"
              stroke="currentColor"
              strokeWidth="2.1"
              strokeLinecap="round"
            />
          </svg>
        </span>
      </div>

      <div
        className="ps-snap belief-spark"
        data-ps-tier="spark"
        data-ps-at="0.39"
        data-ps-dur="0.25"
        data-ps-drift="-10"
        data-ps-spin="-24"
        data-ps-mobile="hide"
        style={{ '--b': '25.5%', '--x': '15%', '--rot': '-8deg' }}
      >
        <svg className="belief-spark-q" viewBox="0 0 64 72" fill="none" aria-hidden="true" focusable="false">
          <path d="M16 14L11 6M32 10V2M47 14L53 6" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" />
          <path
            d="M21 29C21 20 39 18 41 28C43 37 31 39 31 48"
            stroke="currentColor"
            strokeWidth="3.2"
            strokeLinecap="round"
          />
          <circle cx="31" cy="59" r="2.7" fill="currentColor" />
        </svg>
      </div>

      <div
        className="ps-snap belief-spark"
        data-ps-tier="spark"
        data-ps-at="0.41"
        data-ps-dur="0.25"
        data-ps-drift="-12"
        data-ps-spin="20"
        data-ps-mobile="hide"
        style={{ '--b': '26%', '--r': '16%', '--rot': '4deg' }}
      >
        <span className="belief-spark-comment">
          <svg viewBox="0 0 26 22" fill="none" aria-hidden="true" focusable="false">
            <path d="M4 18C6 10 13 6 22 6" stroke="#0085FC" strokeWidth="2.4" strokeLinecap="round" />
            <path d="M17 2L23 6L17 11" stroke="#0085FC" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span>// why?</span>
        </span>
      </div>

      <div
        className="ps-snap belief-spark"
        data-ps-tier="spark"
        data-ps-at="0.43"
        data-ps-dur="0.24"
        data-ps-drift="-14"
        data-ps-spin="-16"
        style={{ '--b': '14.5%', '--x': '33%', '--rot': '-3.5deg', '--mb': '31%', '--mx': '10%' }}
      >
        <span className="belief-spark-matrix">
          <svg viewBox="0 0 12 34" fill="none" aria-hidden="true" focusable="false">
            <path d="M10 3L4 3.5L3.5 30.5L10 31" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span>Q · Kᵀ</span>
          <svg viewBox="0 0 12 34" fill="none" aria-hidden="true" focusable="false">
            <path d="M2 3L8.5 3.5L8 30.5L2 31" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
      </div>

      <div
        className="ps-snap belief-spark"
        data-ps-tier="spark"
        data-ps-at="0.45"
        data-ps-dur="0.24"
        data-ps-drift="-12"
        data-ps-spin="22"
        style={{ '--b': '14%', '--r': '32%', '--rot': '5.5deg', '--mb': '31.5%', '--mr': '10%' }}
      >
        <span className="belief-spark-star">
          <svg viewBox="0 0 46 46" fill="none" aria-hidden="true" focusable="false">
            <path d="M23 5V16M23 30V41M7 14L16 20M30 26L39 32M39 14L30 20M16 26L7 32" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
            <circle cx="23" cy="23" r="3" fill="#0085FC" />
            <circle cx="38" cy="23" r="1.8" fill="currentColor" />
          </svg>
          <span>v3</span>
        </span>
      </div>
    </>
  )
}
