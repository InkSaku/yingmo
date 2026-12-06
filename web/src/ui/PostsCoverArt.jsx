import {
  BRAND_HAND_PATH,
  BRAND_ORB_PATH,
  BRAND_WATERLINE_PATH,
  BRAND_WAVES_PATH,
  OAT_BOOK_BASE_STROKE,
  OAT_BOOK_STROKES,
  OAT_LEFT_PAGE,
  OAT_RIGHT_PAGE,
} from './postsCoverArt/brandPaths.js'

export const COVER_VARIANTS = ['slate', 'olive', 'clay', 'oat']

const CUBE_CENTER = [306, 252]
const CUBE_RADIUS = 82
const CUBE_TILT = (-5 * Math.PI) / 180
const CUBE_OUTER = Array.from({ length: 6 }, (_, index) => {
  const angle = ((-90 + index * 60) * Math.PI) / 180 + CUBE_TILT
  return [
    Number((CUBE_CENTER[0] + CUBE_RADIUS * Math.cos(angle)).toFixed(1)),
    Number((CUBE_CENTER[1] + CUBE_RADIUS * Math.sin(angle)).toFixed(1)),
  ]
})
const CUBE_FRONT_EDGES = [
  [CUBE_OUTER[0], CUBE_OUTER[1]],
  [CUBE_OUTER[1], CUBE_OUTER[2]],
  [CUBE_OUTER[2], CUBE_OUTER[3]],
  [CUBE_OUTER[3], CUBE_OUTER[4]],
  [CUBE_OUTER[4], CUBE_OUTER[5]],
  [CUBE_OUTER[5], CUBE_OUTER[0]],
  [CUBE_CENTER, CUBE_OUTER[1]],
  [CUBE_CENTER, CUBE_OUTER[3]],
  [CUBE_CENTER, CUBE_OUTER[5]],
]
const CUBE_BACK_EDGES = [
  [CUBE_CENTER, CUBE_OUTER[0]],
  [CUBE_CENTER, CUBE_OUTER[2]],
  [CUBE_CENTER, CUBE_OUTER[4]],
]

const TREE_BRANCHES = [
  { d: 'M278 332 C278 292 276 250 278 206 C279 168 273 140 264 112', w: 11 },
  { d: 'M277 272 C248 260 222 246 196 226', w: 9.5 },
  { d: 'M232 251 C228 228 223 212 214 192', w: 8 },
  { d: 'M277 208 C254 192 238 174 220 148', w: 9 },
  { d: 'M277 242 C306 232 332 222 356 206', w: 9.5 },
  { d: 'M314 228 C322 204 328 186 332 162', w: 8 },
  { d: 'M277 294 C304 288 326 280 344 268', w: 8.5 },
]
const TREE_NODES = [
  [278, 330, 14.5],
  [264, 110, 15],
  [220, 146, 13],
  [214, 190, 11],
  [194, 224, 14],
  [332, 160, 11.5],
  [358, 204, 14.5],
  [346, 267, 11.5],
]

const OAT_NODES = [
  [186, 286, 11.5, 'var(--cov-ink)'],
  [248, 246, 11.5, 'var(--cov-ink)'],
  [336, 274, 11.5, 'var(--cov-ink)'],
  [408, 224, 13, 'var(--cov-accent)'],
]

function hashVariantIndex(key) {
  const text = String(key ?? '')
  let hash = 2166136261
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0) % COVER_VARIANTS.length
}

export function pickFallbackVariant(article) {
  return COVER_VARIANTS[hashVariantIndex(article?.slug || article?.id)]
}

/**
 * 为大屏轮播位分配四色融合品牌封面：
 * - 单篇按 slug/id 稳定映射，刷新不跳色；
 * - 同一大屏组内的无实拍篇目自动错开，切换 01/02/03 绝不撞色；
 * - 有实拍的篇目也记录其稳定回退色，照片加载失败时体面降级。
 */
export function buildFallbackVariantMap(articles, hasRealPhoto) {
  const map = new Map()
  const used = new Set()
  for (const article of articles || []) {
    if (!article?.id) continue
    const preferred = hashVariantIndex(article.slug || article.id)
    if (hasRealPhoto?.(article)) {
      map.set(article.id, COVER_VARIANTS[preferred])
      continue
    }
    let chosen = COVER_VARIANTS[preferred]
    for (let step = 0; step < COVER_VARIANTS.length; step += 1) {
      const candidate = COVER_VARIANTS[(preferred + step) % COVER_VARIANTS.length]
      if (!used.has(candidate)) {
        chosen = candidate
        break
      }
    }
    used.add(chosen)
    map.set(article.id, chosen)
  }
  return map
}

function WaterSignature() {
  return (
    <g transform="translate(-52,-46) scale(0.7)">
      <path d={BRAND_WAVES_PATH} fill="var(--cov-wave)" fillRule="evenodd" />
      <path d={BRAND_WATERLINE_PATH} fill="var(--cov-ink)" fillRule="evenodd" />
    </g>
  )
}

function BrandHand({ transform = 'translate(-52,-46) scale(0.7)' }) {
  return (
    <g transform={transform}>
      <path d={BRAND_HAND_PATH} fill="var(--cov-ink)" fillRule="evenodd" />
    </g>
  )
}

function SlateArtwork() {
  return (
    <>
      <g transform="translate(-52,-46) scale(0.7)">
        <path d={BRAND_ORB_PATH} fill="var(--cov-cutout)" fillRule="evenodd" />
      </g>
      <WaterSignature />
      <BrandHand />
    </>
  )
}

function OliveArtwork() {
  return (
    <>
      <g fill="none" stroke="var(--cov-cutout)" strokeLinecap="round" strokeLinejoin="round">
        {TREE_BRANCHES.map((branch, index) => (
          <path key={index} d={branch.d} strokeWidth={branch.w} />
        ))}
      </g>
      <g fill="var(--cov-cutout)">
        {TREE_NODES.map(([cx, cy, r], index) => (
          <circle key={index} cx={cx} cy={cy} r={r} />
        ))}
      </g>
      <BrandHand transform="translate(50,-56) scale(0.59)" />
      <WaterSignature />
    </>
  )
}

function ClayArtwork() {
  return (
    <>
      <g stroke="var(--cov-cutout)" strokeLinecap="round" strokeLinejoin="round" fill="none">
        <g strokeWidth="5.2" opacity="0.52">
          {CUBE_BACK_EDGES.map(([a, b], index) => (
            <line key={index} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} />
          ))}
        </g>
        <g strokeWidth="9.2">
          {CUBE_FRONT_EDGES.map(([a, b], index) => (
            <line key={index} x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} />
          ))}
        </g>
      </g>
      <g fill="var(--cov-cutout)">
        {CUBE_OUTER.map(([cx, cy], index) => (
          <circle key={index} cx={cx} cy={cy} r="13.5" />
        ))}
        <circle cx={CUBE_CENTER[0]} cy={CUBE_CENTER[1]} r="14.5" />
      </g>
      <BrandHand />
      <WaterSignature />
    </>
  )
}

function OatArtwork() {
  return (
    <>
      <path d={OAT_LEFT_PAGE} fill="var(--cov-cutout)" />
      <path d={OAT_RIGHT_PAGE} fill="var(--cov-cutout-dim)" />
      <g fill="none" stroke="var(--cov-ink)" strokeLinecap="round" strokeLinejoin="round">
        {OAT_BOOK_STROKES.map((d, index) => (
          <path key={index} d={d} strokeWidth="6.8" />
        ))}
        <path d={OAT_BOOK_BASE_STROKE} strokeWidth="4.4" />
        <polyline points="186,286 248,246 336,274 408,224" strokeWidth="7" />
      </g>
      <g>
        {OAT_NODES.map(([cx, cy, r, fill], index) => (
          <circle key={index} cx={cx} cy={cy} r={r} fill={fill} />
        ))}
      </g>
      <BrandHand transform="translate(134,-46) scale(0.49)" />
      <WaterSignature />
    </>
  )
}

const ARTWORK_RENDERERS = {
  slate: SlateArtwork,
  olive: OliveArtwork,
  clay: ClayArtwork,
  oat: OatArtwork,
}

export function PostsCoverArt({ activeVariant }) {
  return (
    <>
      {COVER_VARIANTS.map((variant) => {
        const Artwork = ARTWORK_RENDERERS[variant]
        const visible = activeVariant === variant
        return (
          <svg
            key={variant}
            className={`posts-cinema-art${visible ? ' is-visible' : ''}`}
            data-variant={variant}
            viewBox="0 0 640 560"
            preserveAspectRatio="xMidYMid meet"
            aria-hidden="true"
          >
            <Artwork />
          </svg>
        )
      })}
    </>
  )
}
