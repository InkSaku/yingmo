import { useLayoutEffect, useRef } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { StoryHeader } from '../app/Shell.jsx'
import { useAuth } from '../app/auth/use-auth.js'
import { useStory } from '../motion/useStory.js'
import { BeliefBurstRays, BeliefSparks } from '../ui/BeliefSparks.jsx'
import { BlackboxInspector } from '../ui/BlackboxInspector.jsx'
import { EditorialFilm } from '../ui/EditorialFilm.jsx'
import { HeroPen } from '../ui/HeroPen.jsx'
import { InkDropSticker } from '../ui/Primitives.jsx'
import { SiteFooter } from '../ui/SiteFooter.jsx'
import '../styles/story.css'

import heroStudy from '../assets/story/ink/hero-study.webp'
import heroStudySmall from '../assets/story/ink/hero-study-1360.webp'
import collageEraser from '../assets/story/ink/collage-1.webp'
import collagePaperclip from '../assets/story/ink/collage-2.webp'
import collageStopwatch from '../assets/story/ink/collage-3.webp'
import collageMug from '../assets/story/ink/collage-4.webp'
import collageClothespin from '../assets/story/ink/collage-5.webp'
import collageArchive from '../assets/story/ink/collage-6.webp'
import closedBox from '../assets/story/ink/two-views-a-surface.webp'
import openedBox from '../assets/story/ink/two-views-b-inside.webp'
import filmCover from '../assets/story/ink/film-cover-blackbox.webp'
import filmVideo from '../assets/story/ink/yingmo-reel.mp4'
import trioRead from '../assets/story/ink/trio-1-read.webp'
import trioCode from '../assets/story/ink/trio-2-code.webp'
import trioWrite from '../assets/story/ink/trio-3-write.webp'
import authorClay from '../assets/story/author-clay.jpg'
import authorClayCode from '../assets/story/author-clay-code.jpg'
import authorClayDone from '../assets/story/author-clay-done.jpg'

// 故事线、分镜与素材对应 docs/HOME.md（D-041 全暖纸透明实体物件版）。
const BELIEF = '跑通的实验和写完的代码只是结果，背后推过的式子、走过的弯路和改了又改的念头，很少被看见。'
const TRAILING_PUNCTUATION = new Set(['，', '。', '、', '；', '：', '！', '？'])

const AUTHOR_STATES = [
  {
    src: authorClay,
    alt: '一只哑光灰泥塑小家伙正面坐着，右手搭在肚子上，是映墨作者的化身',
    name: '映墨的作者',
    role: '计算机在读研究生 · 替我出镜的化身',
    bio: '映墨最初是几个朋友共用的记录空间，后来索性留成自己的自习室。不放照片，就让这只灰泥小家伙替我待在这里。',
  },
  {
    src: authorClayCode,
    alt: '同一只哑光灰泥塑小家伙戴着头戴式耳机，双手放在笔记本键盘上敲代码',
    name: '戴上耳机',
    role: '读论文 · 敲代码 · 改这个站',
    bio: '大多数时候是在看推导、查报错、把一行行代码写通。这个博客从前后端到排版也这样慢慢磨出来，卡住的地方一起记着。',
  },
  {
    src: authorClayDone,
    alt: '同一只哑光灰泥塑小家伙站着竖起大拇指，右上方浮着一颗饱满的泥塑小星星',
    name: '跑通留档',
    role: '验证过 · 写清楚 · 留给以后',
    bio: '写字和做实验一样，很难一次跑对。好不容易走通一条路，就趁还没忘写明白、存进档里，给过几个月的自己和路过的人翻。',
  },
]

const storyOptions = { sound: false, sketchFileName: '映墨-画一笔.png' }

// 逐字点亮：后置中文标点并入前字 span，避免行首掉出孤立标点
function splitIlluminatedTokens(text) {
  const tokens = []
  for (const char of Array.from(text)) {
    if (TRAILING_PUNCTUATION.has(char) && tokens.length > 0) {
      tokens[tokens.length - 1] += char
    } else {
      tokens.push(char)
    }
  }
  return tokens
}

function Illuminated({ text, range }) {
  return (
    <p className="ps-quote ps-stage-center-text" data-ps-illuminate={range} aria-label={text}>
      {splitIlluminatedTokens(text).map((token, i) => (
        <span key={i} className="ps-word" data-punct={token.length > 1 ? 'true' : undefined} aria-hidden="true">{token}</span>
      ))}
    </p>
  )
}

export default function WelcomePage() {
  const root = useRef(null)
  const hero = useRef(null)
  const { status } = useAuth()
  const signedIn = status === 'authenticated'
  const readingLink = signedIn ? '/posts' : '/login'
  const { hash } = useLocation()
  const navigate = useNavigate()
  const previousHash = useRef(null)

  useLayoutEffect(() => {
    const previous = previousHash.current
    previousHash.current = hash

    if (hash === '#latest') {
      void navigate('/posts', { replace: true })
      return
    }
    if (previous === null) {
      if (!hash) window.scrollTo({ top: 0, behavior: 'instant' })
      else document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: 'instant' })
      return
    }
    if (previous === hash) return

    if (!hash || hash === '#top') {
      window.scrollTo({ top: 0, behavior: 'instant' })
    } else {
      document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: 'instant' })
    }
  }, [hash, navigate])

  useStory(root, storyOptions)

  return (
    <div className="story" ref={root}>
      {/* 共享贴纸与涂鸦滤镜（只放一次） */}
      <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true" focusable="false">
        <defs>
          <filter id="ps-riso" x="-12%" y="-12%" width="124%" height="124%">
            <feTurbulence type="fractalNoise" baseFrequency="1.15" numOctaves="3" seed="7" result="noise" />
            <feColorMatrix in="noise" type="matrix" values="0 0 0 0 0.08  0 0 0 0 0.08  0 0 0 0 0.07  0 0 0 0.24 0" result="grain" />
            <feComposite operator="in" in="grain" in2="SourceGraphic" result="clipped" />
            <feBlend mode="multiply" in="SourceGraphic" in2="clipped" />
          </filter>
          <pattern id="ps-stipple" width="4" height="4" patternUnits="userSpaceOnUse">
            <circle cx="1.2" cy="1.2" r=".65" fill="rgba(245,243,235,.26)" />
            <circle cx="3.2" cy="3.0" r=".45" fill="rgba(245,243,235,.18)" />
          </pattern>
        </defs>
      </svg>

      <StoryHeader />

      <Link to={readingLink} className="ps-pill ps-float latest-float" data-ps-float>
        <span>{signedIn ? '读最近的文章' : '登录阅读'}</span><span className="ps-arrow" aria-hidden="true">→</span>
      </Link>

      <main id="top" tabIndex={-1}>
        {/* ① 首屏：瑞士不对称两行锁排 */}
        <section className="ps-hero ps-day hero-pen-page" ref={hero}>
          <div className="ps-container">
            <div className="ps-hero-lockup">
              <div className="ps-hero-top">
                <h1 className="ps-display" aria-label="拆开看，再写清楚"><span data-pen-note="circle">拆开看</span></h1>
                <HeroPen heroRef={hero} />
              </div>
              <div className="ps-hero-bottom">
                <p className="ps-hero-sub ps-fade-up">映墨是我的博客。记录一个计算机专业研究生的<span data-pen-note="under">学习过程</span>，把<span data-pen-note="under">想明白</span>和<span data-pen-note="circle">没想明白</span>的都写下来。</p>
                <div className="ps-line-mask" aria-hidden="true">
                  <span className="ps-display ps-rise"><span data-pen-note="wave">再写清楚</span></span>
                </div>
              </div>
            </div>
            <div className="ps-media hero-object" data-illustration="true">
              <img src={heroStudySmall} srcSet={`${heroStudySmall} 1080w, ${heroStudy} 1600w`}
                sizes="(min-width: 1440px) 1328px, 92vw" width="1600" height="720"
                alt="一排并立的厚重黑墨书脊从中央缓缓推开，露出亮蓝印刷字符纹理的通道，一个安静的独行剪影正迈步走入深处"
                fetchPriority="high" />
            </div>
          </div>
        </section>

        {/* ② 剧场一「留下来」：逐字点亮与思维星爆拼贴 */}
        <section
          className="ps-stage ps-day"
          data-ps-stage
          data-ps-name="belief"
          data-ps-beats="蓄力:0-0.25, 迸发:0.25-0.72, 悬停:0.72-1"
          style={{ '--ps-stage-length': '270vh' }}
        >
          <div className="ps-stage-viewport ps-stage-viewport--center">
            <div className="ps-collage" data-ps-burst="true" aria-hidden="true">
              <BeliefBurstRays />
              <figure className="ps-snap" data-illustration="true" data-ps-at="0.26" data-ps-dur="0.28" data-ps-drift="-14" data-ps-spin="-16" style={{ '--y': '14.5%', '--x': '6.5%', '--w': 'clamp(104px,11.4vw,164px)', '--rot': '-5deg', '--my': '10%', '--mx': '5%', '--mw': '88px' }}><img src={collageEraser} alt="" /></figure>
              <figure className="ps-snap" data-illustration="true" data-ps-at="0.28" data-ps-dur="0.28" data-ps-drift="-18" data-ps-spin="16" style={{ '--y': '14%', '--r': '7%', '--w': 'clamp(96px,10.2vw,148px)', '--ratio': 1, '--rot': '4deg', '--my': '9.5%', '--mr': '6%', '--mw': '82px' }}><img src={collagePaperclip} alt="" /></figure>
              <figure className="ps-snap" data-illustration="true" data-ps-at="0.30" data-ps-dur="0.28" data-ps-drift="-10" data-ps-spin="-18" data-ps-mobile="hide" style={{ '--y': '44%', '--x': '3.5%', '--w': 'clamp(92px,10vw,144px)', '--ratio': 1, '--rot': '2.5deg' }}><img src={collageStopwatch} alt="" /></figure>
              <figure className="ps-snap" data-illustration="true" data-ps-at="0.32" data-ps-dur="0.28" data-ps-drift="-16" data-ps-spin="14" data-ps-mobile="hide" style={{ '--y': '43%', '--r': '3.5%', '--w': 'clamp(104px,11.8vw,170px)', '--rot': '-3deg' }}><img src={collageMug} alt="" /></figure>
              <figure className="ps-snap" data-illustration="true" data-ps-at="0.34" data-ps-dur="0.28" data-ps-drift="-12" data-ps-spin="-15" style={{ '--b': '10%', '--x': '11.5%', '--w': 'clamp(100px,11vw,158px)', '--ratio': '5/4', '--rot': '-3deg', '--mb': '13.5%', '--mx': '7%', '--mw': '88px' }}><img src={collageClothespin} alt="" /></figure>
              <figure className="ps-snap" data-illustration="true" data-ps-at="0.36" data-ps-dur="0.28" data-ps-drift="-16" data-ps-spin="16" style={{ '--b': '9.5%', '--r': '11%', '--w': 'clamp(98px,10.8vw,156px)', '--ratio': '5/4', '--rot': '4.5deg', '--mb': '13%', '--mr': '7%', '--mw': '86px' }}><img src={collageArchive} alt="" /></figure>
              <BeliefSparks />
            </div>
            <Illuminated text={BELIEF} range="0.03,0.78" />
          </div>
        </section>

        {/* ③ 剧场二「表面看到 / 拆开记住」：原地 X 光透视 + 滚动拆解 + 三处批注 */}
        <section
          className="ps-stage ps-day"
          data-ps-stage
          data-ps-name="two-views"
          data-ps-damping="0.14"
          data-ps-beats="入场:0-0.18, 表面看到:0.18-0.38, 拆开:0.38-0.76, 内部结构:0.76-1"
          style={{ '--ps-stage-length': '280vh' }}
        >
          <div className="ps-stage-viewport">
            <div className="ps-container" style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
              <div className="ps-rule-head">
                <span className="ps-eyebrow">同一个问题，两种样子</span>
                <div className="ps-tabs" role="tablist" aria-label="黑盒对照视角">
                  <button type="button" className="ps-tab" role="tab" data-ps-dual-tab="0" aria-selected="true">表面看到</button>
                  <button type="button" className="ps-tab" role="tab" data-ps-dual-tab="1" aria-selected="false">拆开记住</button>
                </div>
              </div>
              <BlackboxInspector closedBox={closedBox} openedBox={openedBox} />
            </div>
          </div>
        </section>

        {/* ④ 衬线换气段 */}
        <section className="ps-bridge ps-day">
          <div className="ps-container ps-reveal">
            <p className="ps-serif-bridge">读懂一篇论文或一段代码，往往只在一瞬间；但从模糊到写清楚，要走过很多页草稿。写下来，是为了很久以后还能顺着当时是怎么想明白的。</p>
          </div>
        </section>

        {/* 主体纸面章节：为什么 → 拆开映墨 → 读、算、写 → 去读（D-041 全暖纸） */}
        <section className="ps-day story-chapter" id="why">
          <InkDropSticker className="ps-sticker--boundary" tilt="8deg" />

          <div className="ps-container">
            <div className="ps-manifesto">
              <div className="ps-manifesto-row ps-reveal">
                <div className="ps-manifesto-label">为什么写下来</div>
                <div>
                  <h2 className="ps-h2">写给自己看的说明书。</h2>
                  <p className="ps-lede">从论文、公式到实现细节，把当时怎么推过去、在哪里卡住写清楚。<span className="ps-dim">不追热点，不搬运速成清单，</span>只记真正动手拆过、验证过的东西。</p>
                </div>
              </div>
              <div className="ps-manifesto-row ps-reveal">
                <div className="ps-manifesto-label">网站本身</div>
                <div>
                  <h2 className="ps-h2">这里也是一份自留代码。</h2>
                  <p className="ps-lede">从界面排版到后端渲染都自己写，留给以后的自己翻，也留给顺路找答案的人。</p>
                </div>
              </div>
            </div>

            {/* 品牌短片 + 出版物检片台：望远镜封面 → 展开播放 15.5s 动态版画成片 */}
            <EditorialFilm videoSrc={filmVideo} spyglassImg={filmCover} readingLink={readingLink} signedIn={signedIn} />

            {/* 三栏不等宽：读 / 算 / 写 */}
            <div className="ps-trio">
              <article className="ps-trio-card ps-reveal">
                <div className="ps-trio-media" data-illustration="true" style={{ '--ratio': '4/3' }}><img src={trioRead} alt="木梯搭进翻开的厚书，书页沿着书脊向上叠成阶梯" /></div>
                <h3 className="ps-h3">读</h3>
                <p>论文、源码与老教材，一层一层往里翻。</p>
              </article>
              <article className="ps-trio-card ps-reveal">
                <div className="ps-trio-media" data-illustration="true" style={{ '--ratio': 1 }}><img src={trioCode} alt="缠在一起的墨线穿过木梳，从另一侧理成四道平行线" /></div>
                <h3 className="ps-h3">算</h3>
                <p>把绕在一起的线头理顺，写代码、改错、再重跑一遍。</p>
              </article>
              <article className="ps-trio-card ps-reveal">
                <div className="ps-trio-media" data-illustration="true" style={{ '--ratio': '3/3.8' }}><img src={trioWrite} alt="钢笔垂下的一滴墨连进书脊，铺开成亮蓝的印字书页" /></div>
                <h3 className="ps-h3">写</h3>
                <p>从一滴墨开始，把直觉、推导和踩过的坑落在纸上。</p>
              </article>
            </div>

            {/* 巨字收尾：胶囊本身就是排版的一部分 */}
            <div className="ps-monument-cta ps-reveal" data-ps-dock>
              <div className="ps-monument">去读</div>
              <div className="ps-capsule-row">
                <Link className="ps-capsule closing-link" to={readingLink}>
                  <span>{signedIn ? '最近写完的几篇' : '登录后读文章'}</span>
                  <span className="ps-round" aria-hidden="true">→</span>
                </Link>
              </div>
              <div className="ps-monument ps-right">映墨</div>
              <p className="ps-body ps-muted closing-note">不定期更新，写完一篇算一篇。写错的推导和代码会在原文里直接修正，并写明改了什么。</p>
            </div>
          </div>
        </section>

        <section className="ps-day author-section">
          <div className="ps-container">
            <div className="ps-rule-head ps-reveal author-heading">
              <h2 className="ps-h2-pair">一个人。<span>三种状态。</span></h2>
            </div>
            <div className="ps-people">
              {AUTHOR_STATES.map((item) => (
                <article key={item.name} className="ps-person ps-reveal">
                  <div className="ps-person-bust">
                    <img src={item.src} alt={item.alt} width="1200" height="1200" loading="lazy" />
                  </div>
                  <h3 className="ps-person-name">{item.name}</h3>
                  <div className="ps-person-role">{item.role}</div>
                  <p className="ps-person-bio">{item.bio}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* 轮到你：手绘画板 */}
        <section className="ps-day" id="playground" style={{ paddingBlock: '24px 28px' }}>
          <div className="ps-container">
            <div className="ps-sketch" data-ps-sketch>
              <svg className="ps-sketch-watermark" viewBox="0 0 360 220" fill="none" aria-hidden="true">
                <path d="M180 18C196 68 248 42 232 88C284 82 268 134 316 142C264 158 282 198 226 176C214 214 180 182 162 212C152 174 102 198 122 156C68 158 92 114 48 98C102 88 88 44 140 68C152 28 172 52 180 18Z" stroke="rgba(20,20,20,0.08)" strokeWidth="1.4" />
                <ellipse cx="180" cy="114" rx="112" ry="52" transform="rotate(-11 180 114)" stroke="rgba(20,20,20,0.055)" strokeWidth="1.1" strokeDasharray="4 5" />
              </svg>
              <div className="ps-sketch-prompt">
                <p>画下你最近在拆解的模型、架构或草稿。</p>
                <small>按住拖动就能画，保存只存在你自己的电脑上。</small>
              </div>
              <canvas aria-label="画板" />
              <div className="ps-sketch-tools">
                <div role="radiogroup" aria-label="铅笔颜色" style={{ display: 'inline-flex', gap: 7, paddingRight: 6, borderRight: '1px solid rgba(245,243,235,.16)' }}>
                  <button type="button" className="ps-swatch" data-ps-swatch style={{ '--c': '#141414' }} aria-label="黑色" />
                  <button type="button" className="ps-swatch" data-ps-swatch style={{ '--c': '#DF3E2D' }} aria-label="红色" />
                  <button type="button" className="ps-swatch" data-ps-swatch style={{ '--c': '#2968D8' }} aria-label="蓝色" />
                  <button type="button" className="ps-swatch" data-ps-swatch style={{ '--c': '#23884C' }} aria-label="绿色" />
                  <button type="button" className="ps-swatch" data-ps-swatch style={{ '--c': '#EAB916' }} aria-label="黄色" />
                </div>
                <button type="button" className="ps-tool-btn ps-tool-btn--soft" data-ps-undo>撤销</button>
                <button type="button" className="ps-tool-btn" data-ps-download>保存</button>
                <button type="button" className="ps-tool-btn ps-tool-btn--soft" data-ps-clear aria-label="清空画板">×</button>
              </div>
            </div>

            <SiteFooter extra={<a href="#why">为什么</a>} />
          </div>
        </section>
      </main>
    </div>
  )
}
