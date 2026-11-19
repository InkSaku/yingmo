import { useEffect, useLayoutEffect, useRef } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useStory } from '../motion/useStory.js'
import { NotebookSticker } from '../ui/Primitives.jsx'
import '../styles/story.css'

// 图片暂用 paper-story-ui 自带的参考图，品牌照片（D-024）做好后逐张替换
import cardMake from '../assets/story/card-make.jpg'
import cardRead from '../assets/story/card-read.jpg'
import cardListen from '../assets/story/card-listen.jpg'
import crosswalk from '../assets/story/window-real-crosswalk.jpg'
import dragon from '../assets/story/blog-dragon.jpg'
import shoulders from '../assets/story/collage-1-shoulders.jpg'
import fountain from '../assets/story/collage-2-fountain.jpg'
import bicycle from '../assets/story/collage-3-bicycle.jpg'
import beachball from '../assets/story/collage-4-beachball.jpg'
import cutouts from '../assets/story/collage-6-cutouts.jpg'

/*
 * 游客首页 /（D-027）：照搬 paper-story-ui 的 starter 样板，只换成映墨的中文。
 * 唯一任务：让第一次来的人明白映墨是什么，并找到入口。
 * 首屏三样：锁排「把今天 / 放进时间里」+ 笔记本贴纸、一句副标题、主图；入口是常驻的「进入映墨」胶囊。
 * 其余：两个剧场（信念、那天 / 后来）、夜章（为什么、短片、三栏、巨字登录入口）、三种人、画板，随滚动可达。
 * 不含任何成员内容，不请求任何数据。
 */

const BELIEF = '小事总是最先被忘掉。映墨替你和朋友留着它们，等哪天想起来，再一起翻开。'

const storyOptions = { sound: false, sketchFileName: '映墨-画一笔.png' }

// 逐字点亮：中文按字切好交给引擎，React 只渲染一次，引擎只改颜色
function Illuminated({ text, range }) {
  return (
    <p className="ps-quote ps-stage-center-text" data-ps-illuminate={range} aria-label={text}>
      {Array.from(text).map((char, i) => (
        <span key={i} className="ps-word" aria-hidden="true">{char}</span>
      ))}
    </p>
  )
}

function ClayBust({ id, body, neck, head, extra }) {
  return (
    <svg viewBox="0 0 200 200" aria-hidden="true">
      <defs>
        <radialGradient id={id} cx="40%" cy="30%" r="80%">
          <stop offset="0" stopColor="#B9B6AE" />
          <stop offset="1" stopColor="#7E7B74" />
        </radialGradient>
      </defs>
      <rect width="200" height="200" fill="#fff" />
      <ellipse cx="112" cy="176" rx="64" ry="7" fill="#d9d6cf" />
      <path d={body} fill={`url(#${id})`} />
      <rect {...neck} rx="10" fill="#8f8c85" />
      <ellipse {...head} fill={`url(#${id})`} />
      {extra}
    </svg>
  )
}

export default function WelcomePage() {
  const root = useRef(null)
  const navigate = useNavigate()

  // 从别的页面进来时回到顶部；带 #锚点 时交给浏览器
  useLayoutEffect(() => {
    if (!window.location.hash) window.scrollTo(0, 0)
  }, [])

  useStory(root, storyOptions)

  // 巨字收尾里的胶囊：填好用户名或邮箱后进入登录页，并替用户填上
  useEffect(() => {
    const el = root.current
    const enter = (event) => navigate('/login', { state: { identifier: event.detail.value } })
    el.addEventListener('ps:submit', enter)
    return () => el.removeEventListener('ps:submit', enter)
  }, [navigate])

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
          <filter id="ps-crayon" x="-5%" y="-5%" width="110%" height="110%">
            <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="3" result="t" />
            <feDisplacementMap in="SourceGraphic" in2="t" scale="2.2" xChannelSelector="R" yChannelSelector="G" />
          </filter>
        </defs>
      </svg>

      {/* 边角页头：下滚收起，上滚带纱幕回来，压在夜章上自动反色 */}
      <header className="ps-header" data-ps-header>
        <a className="ps-logo" href="#top" aria-label="映墨首页">
          <span>映墨</span><span lang="en">yingmo</span><span>朋友记录</span>
        </a>
        <nav className="ps-nav" aria-label="主导航">
          <a className="ps-nav-link" href="#top" aria-current="page">首页</a>
          <a className="ps-nav-link" href="#why">为什么</a>
          <a className="ps-nav-link" href="#playground">画一笔</a>
        </nav>
      </header>

      {/* 全页唯一常驻的主入口：点一下滚到巨字收尾，打开登录胶囊 */}
      <button type="button" className="ps-pill ps-float" data-ps-float>
        <span>进入映墨</span><span className="ps-arrow" aria-hidden="true">→</span>
      </button>

      <main id="top">
        {/* ① 首屏：瑞士不对称两行锁排 */}
        <section className="ps-hero ps-day">
          <div className="ps-container">
            <div className="ps-hero-lockup">
              <div className="ps-hero-top">
                <h1 className="ps-display" aria-label="把今天放进时间里">把今天</h1>
                <NotebookSticker />
              </div>
              <div className="ps-hero-bottom">
                <p className="ps-hero-sub ps-fade-up">映墨是一个邀请制的朋友记录空间。写下今天的一件小事，朋友会读到，以后的你也会。</p>
                <div className="ps-line-mask" aria-hidden="true">
                  <span className="ps-display ps-rise">放进时间里</span>
                </div>
              </div>
            </div>
            <div className="ps-media">
              <img src={cardMake} alt="窗边的木桌上，一个孩子在剪纸人" data-ps-parallax fetchPriority="high" />
            </div>
          </div>
        </section>

        {/* ② 剧场一「信念」：逐字点亮 + 拼贴记忆。分镜：空场 → 第一句 → 第二句 → 停顿；网址加 ?ps-debug 看节拍 */}
        <section
          className="ps-stage ps-day"
          data-ps-stage
          data-ps-name="belief"
          data-ps-beats="空场:0-0.03, 第一句:0.03-0.28, 第二句:0.28-0.78, 停顿:0.78-1"
          style={{ '--ps-stage-length': '270vh' }}
        >
          <div className="ps-stage-viewport ps-stage-viewport--center">
            <div className="ps-collage" aria-hidden="true">
              <figure className="ps-snap" data-ps-at="0.06" data-ps-drift="-22" style={{ '--y': '15.5%', '--x': '6.5%', '--rot': '-4.5deg' }}><img src={shoulders} alt="" /></figure>
              <figure className="ps-snap" data-ps-at="0.18" data-ps-drift="-30" style={{ '--y': '15%', '--r': '7%', '--w': 'clamp(96px,10.5vw,152px)', '--ratio': 1, '--rot': '3.5deg' }}><img src={fountain} alt="" /></figure>
              <figure className="ps-snap" data-ps-at="0.30" data-ps-drift="-16" data-ps-mobile="hide" style={{ '--y': '44%', '--x': '3%', '--w': 'clamp(94px,10.5vw,152px)', '--ratio': 1, '--rot': '2.5deg' }}><img src={beachball} alt="" /></figure>
              <figure className="ps-snap" data-ps-at="0.42" data-ps-drift="-26" data-ps-mobile="hide" style={{ '--y': '42%', '--r': '3.5%', '--w': 'clamp(108px,12.6vw,184px)', '--rot': '-3deg' }}><img src={bicycle} alt="" /></figure>
              <figure className="ps-snap" data-ps-at="0.54" data-ps-drift="-18" style={{ '--b': '9%', '--x': '14%', '--w': 'clamp(104px,11.8vw,168px)', '--ratio': '5/4', '--rot': '-2deg' }}><img src={cutouts} alt="" /></figure>
              <figure className="ps-snap" data-ps-at="0.66" data-ps-drift="-28" style={{ '--b': '8.5%', '--r': '13.5%', '--w': 'clamp(102px,11.5vw,166px)', '--ratio': '5/4', '--rot': '4deg' }}><img src={cardListen} alt="" /></figure>
            </div>
            <Illuminated text={BELIEF} range="0.03,0.78" />
          </div>
        </section>

        {/* ③ 剧场二「那天 / 后来」：同一张照片，原样 → 加上后来的涂鸦。分镜：入场 → 读那天 → 沿弧线交换 → 读后来 */}
        <section
          className="ps-stage ps-day"
          data-ps-stage
          data-ps-name="two-views"
          data-ps-damping="0.13"
          data-ps-beats="入场:0-0.2, 读那天:0.2-0.4, 交换:0.4-0.78, 读后来:0.78-1"
          style={{ '--ps-stage-length': '300vh' }}
        >
          <div className="ps-stage-viewport">
            <div className="ps-container" style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
              <div className="ps-rule-head">
                <span className="ps-eyebrow">同一张照片，两个时刻</span>
                <div className="ps-tabs" role="tablist" aria-label="时刻">
                  <button type="button" className="ps-tab" role="tab" data-ps-dual-tab="0" aria-selected="true">那天</button>
                  <button type="button" className="ps-tab" role="tab" data-ps-dual-tab="1" aria-selected="false">后来</button>
                </div>
              </div>
              <div className="ps-dual">
                <div className="ps-dual-card" data-ps-dual="a">
                  <img src={crosswalk} alt="阳光下的路口，一个孩子抱着小玩偶过马路" />
                  <span className="ps-glass-tag" data-ps-dual="tag-a">早上 8:42 · 回家路上</span>
                </div>
                <div className="ps-dual-card" data-ps-dual="b">
                  <img src={crosswalk} alt="同一个路口，旁边多了一个蜡笔画的大个子朋友" />
                  {/* 后来：同一张照片 + 蜡笔涂鸦，保证“同一刻、两种看法” */}
                  <div className="ps-imagine-layer" aria-hidden="true">
                    <svg viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" fill="none" strokeLinecap="round" strokeLinejoin="round" filter="url(#ps-crayon)">
                      <circle cx="44" cy="40" r="17" fill="rgba(234,185,22,.35)" stroke="#EAB916" strokeWidth="4" />
                      <path d="M44 12V4M44 76V68M16 40H8M80 40H72M24 20l-6-6M64 60l6 6M64 20l6-6M24 60l-6 6" stroke="#EAB916" strokeWidth="3.5" />
                      <path d="M300 252C280 252 271 222 275 190C269 150 280 95 318 88C356 82 373 130 368 180C372 222 360 254 340 252" fill="rgba(41,104,216,.18)" stroke="#2968D8" strokeWidth="5" />
                      <path d="M298 252c-4 8 14 10 18 2M334 252c-2 9 16 9 18 1" stroke="#2968D8" strokeWidth="4.5" />
                      <circle cx="312" cy="124" r="8" fill="#FAF8F0" stroke="#141414" strokeWidth="2.5" /><circle cx="314" cy="125" r="3" fill="#141414" />
                      <circle cx="338" cy="122" r="8" fill="#FAF8F0" stroke="#141414" strokeWidth="2.5" /><circle cx="340" cy="123" r="3" fill="#141414" />
                      <path d="M313 146q12 11 25-1" stroke="#141414" strokeWidth="3" />
                      <path d="M280 176c-12-3-20-10-28-18" stroke="#2968D8" strokeWidth="5" />
                      <path d="M190 47l3-17 8 10 7-14 7 14 8-10 2 17z" fill="rgba(234,185,22,.4)" stroke="#EAB916" strokeWidth="3.5" />
                      <path d="M148 58l3 8 8 3-8 3-3 8-3-8-8-3 8-3zM384 46l2.5 6 6 2.5-6 2.5-2.5 6-2.5-6-6-2.5 6-2.5zM246 24l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="#DF3E2D" stroke="#DF3E2D" strokeWidth="1.5" />
                      <path d="M258 292C298 282 330 276 384 262" stroke="#DF3E2D" strokeWidth="3.5" strokeDasharray="2 12" />
                    </svg>
                  </div>
                  <span className="ps-glass-tag" data-ps-dual="tag-b">三年后 · 重读时</span>
                </div>
                <div className="ps-dual-copy" data-ps-dual="copy-a">
                  <p className="ps-caption">那天只是一次过马路：一个路口，一只小玩偶，一段很快会被忘掉的路。</p>
                </div>
                <div className="ps-dual-copy" data-ps-dual="copy-b">
                  <p className="ps-caption">后来再读，它长出了别的东西：朋友的回应，你补上的想象。映墨把两种样子都留着。</p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ④ 衬线换气段 */}
        <section className="ps-bridge ps-day">
          <div className="ps-container ps-reveal">
            <p className="ps-serif-bridge">映墨从一件小事开始。你写下一句话，放一张照片；朋友读到，回你一句。很多年后再翻开，它们连成了你们一起过的日子。</p>
          </div>
        </section>

        {/* ⑤ 夜章：为什么 → 认识它 → 能做什么 → 进入 */}
        <section className="ps-night" id="why">
          <span className="ps-sticker ps-sticker--boundary" aria-hidden="true">
            <svg viewBox="0 0 124 124" fill="none" filter="url(#ps-riso)">
              <path d="M62 4L74 33L103 18L90 48L120 60L90 73L105 103L74 89L62 120L50 89L19 103L34 73L4 60L34 48L21 18L50 33L62 4Z" fill="#FAF8F0" stroke="#141414" strokeWidth="2.8" strokeLinejoin="round" />
              <path d="M62 16L71 39L94 28L83 51L106 60L83 70L94 92L71 82L62 105L53 82L30 92L41 70L18 60L41 51L30 28L53 39L62 16Z" fill="#181817" />
              <path d="M62 16L71 39L94 28L83 51L106 60L83 70L94 92L71 82L62 105L53 82L30 92L41 70L18 60L41 51L30 28L53 39L62 16Z" fill="url(#ps-stipple)" />
              <circle cx="62" cy="60.5" r="7.5" fill="#FAF8F0" />
            </svg>
          </span>

          <div className="ps-container">
            <div className="ps-manifesto">
              <div className="ps-manifesto-row ps-reveal">
                <div className="ps-manifesto-label">为什么只给朋友</div>
                <div>
                  <h2 className="ps-h2">写给认识的人，不写给陌生人。</h2>
                  <p className="ps-lede">映墨只接受邀请。<span className="ps-dim">没有推荐，没有热度，没有点赞数，</span>只有几个彼此认识的人，慢慢写，慢慢读。</p>
                </div>
              </div>
              <div className="ps-manifesto-row ps-reveal">
                <div className="ps-manifesto-label">两件事，<br />一个来回</div>
                <div>
                  <h2 className="ps-h2">今天写下，以后重读。</h2>
                  <p className="ps-lede">时间流里读到朋友的近况，合集把一段共同的日子收在一起。一个人写，或者和朋友一起写。</p>
                </div>
              </div>
            </div>

            {/* 分镜短片：封面 → 展开播放 */}
            <div className="ps-film ps-reveal" data-ps-film>
              <div className="ps-film-cover">
                <img src={cardMake} alt="" />
                <button type="button" className="ps-play" data-ps-film-open aria-label="播放《认识映墨》短片">
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style={{ transform: 'translateX(2px)' }}><path d="M7 5.2v13.6c0 .8.87 1.3 1.56.88l11.1-6.8a1.03 1.03 0 0 0 0-1.76L8.56 4.32A1.02 1.02 0 0 0 7 5.2z" /></svg>
                </button>
                <div className="ps-film-badge"><small>认识</small><strong>映墨</strong></div>
              </div>
              <div className="ps-film-stage">
                <canvas />
                <img data-ps-film-frame data-label="01 / 写下今天" data-dur="4.5" src={cardMake} alt="" hidden />
                <img data-ps-film-frame data-label="02 / 路上看见的" data-dur="5" src={crosswalk} alt="" hidden />
                <img data-ps-film-frame data-label="03 / 后来想起的" data-dur="4.5" src={dragon} alt="" hidden />
                <img data-ps-film-frame data-label="04 / 和朋友一起读" data-dur="4" src={cardRead} alt="" hidden />
                <div className="ps-film-bar">
                  <span className="ps-film-label" data-ps-film-label>01 / 写下今天</span>
                  <button type="button" className="ps-chip" data-ps-film-close>关闭 ×</button>
                </div>
                <div className="ps-film-bar ps-film-bar--bottom">
                  <button type="button" className="ps-chip" data-ps-film-play>暂停</button>
                  <input type="range" className="ps-film-scrub" min="0" max="1000" defaultValue="0" aria-label="短片进度" data-ps-film-scrub />
                  <button type="button" className="ps-chip" data-ps-film-sound>声音：开</button>
                  <span className="ps-film-time" data-ps-film-time>0:00 / 0:18</span>
                </div>
              </div>
            </div>

            {/* 三栏不等宽：写下来 / 一起留存 / 日后重读 */}
            <div className="ps-trio">
              <article className="ps-trio-card ps-reveal">
                <div className="ps-trio-media" style={{ '--ratio': '4/3' }}><img src={cardRead} alt="大人和孩子靠在床头读一本绘本" /></div>
                <h3 className="ps-h3">写下来</h3>
                <p>一句话的随记，或者一篇长文章。配几张照片，写完就发。</p>
              </article>
              <article className="ps-trio-card ps-reveal">
                <div className="ps-trio-media" style={{ '--ratio': 1 }}><img src={cardListen} alt="两个孩子并排躺在草地上" /></div>
                <h3 className="ps-h3">一起留存</h3>
                <p>和朋友建一个合集，把一段共同的日子收在一起。</p>
              </article>
              <article className="ps-trio-card ps-reveal">
                <div className="ps-trio-media" style={{ '--ratio': '3/3.8' }}><img src={cutouts} alt="桌上摆着剪好的纸人" /></div>
                <h3 className="ps-h3">日后重读</h3>
                <p>一年后、五年后，再翻到今天写下的这一页。</p>
              </article>
            </div>

            {/* 巨字收尾：胶囊本身就是排版的一部分 */}
            <div className="ps-monument-cta ps-reveal" data-ps-dock>
              <div className="ps-monument">进入</div>
              <div className="ps-capsule-row">
                <div
                  className="ps-capsule"
                  data-ps-capsule
                  data-ps-capsule-thanks="正在打开登录页…"
                  data-ps-capsule-invalid="先写下你的用户名或邮箱。"
                >
                  <button type="button" className="ps-capsule-trigger">
                    <span>已经有账号了？从这里登录</span>
                    <span className="ps-round" aria-hidden="true">→</span>
                  </button>
                  <form className="ps-capsule-form" noValidate>
                    <input type="text" name="identifier" placeholder="用户名或邮箱" aria-label="用户名或邮箱" autoComplete="username" autoCapitalize="none" spellCheck={false} required />
                    <button type="submit" className="ps-round" aria-label="继续登录">→</button>
                  </form>
                  <div className="ps-capsule-done">
                    <span data-ps-capsule-msg>正在打开登录页…</span>
                  </div>
                </div>
              </div>
              <div className="ps-capsule-error" data-ps-capsule-error aria-live="polite" />
              <div className="ps-monument ps-right">映墨</div>
              <p className="ps-body ps-muted" style={{ marginTop: 'clamp(28px,4vw,52px)', maxWidth: 390 }}>映墨现在只在几个朋友之间用着。想加入，请向邀请你的朋友要一个邀请码。</p>
            </div>
          </div>
        </section>

        {/* ⑥ 三种人：哑光黏土半身像（占位，白底图 + multiply） */}
        <section className="ps-day" style={{ paddingBlock: 'clamp(88px,11vw,152px) clamp(64px,8vw,110px)' }}>
          <div className="ps-container">
            <div className="ps-rule-head ps-reveal" style={{ paddingTop: 18, marginBottom: 'clamp(44px,6vw,80px)' }}>
              <h2 className="ps-h2-pair">三种人。<span>一个慢慢来的地方。</span></h2>
            </div>
            <div className="ps-people">
              <article className="ps-person ps-reveal">
                <div className="ps-person-bust">
                  <ClayBust id="clay1" body="M58 176c2-30 18-44 42-48 24 4 40 18 42 48z" neck={{ x: 88, y: 104, width: 24, height: 28 }} head={{ cx: 100, cy: 82, rx: 27, ry: 33 }} />
                </div>
                <h3 className="ps-person-name">写的人</h3>
                <div className="ps-person-role">每天一句，或者一年一篇</div>
                <p className="ps-person-bio">有人每天发一句话的随记，有人一年只写一篇长文章。两种都好，映墨不催你更新。</p>
              </article>
              <article className="ps-person ps-reveal">
                <div className="ps-person-bust">
                  <ClayBust id="clay2" body="M54 176c2-32 20-46 46-50 26 4 44 18 46 50z" neck={{ x: 87, y: 102, width: 26, height: 30 }} head={{ cx: 100, cy: 80, rx: 28, ry: 32 }} />
                </div>
                <h3 className="ps-person-name">读的人</h3>
                <div className="ps-person-role">很少写，但每篇都读</div>
                <p className="ps-person-bio">有人不太写，却总是第一个读到。回一句，或者什么都不说，都算来过。</p>
              </article>
              <article className="ps-person ps-reveal">
                <div className="ps-person-bust">
                  <ClayBust id="clay3" body="M60 176c2-28 18-42 40-46 22 4 38 18 40 46z" neck={{ x: 89, y: 104, width: 22, height: 28 }} head={{ cx: 100, cy: 82, rx: 25, ry: 31 }} extra={<ellipse cx="124" cy="96" rx="9" ry="12" fill="#8f8c85" />} />
                </div>
                <h3 className="ps-person-name">做它的人</h3>
                <div className="ps-person-role">站长，也是第一个用户</div>
                <p className="ps-person-bio">一个人写代码、修毛病、发邀请。会做错，做错了会在这里说。</p>
              </article>
            </div>
          </div>
        </section>

        {/* ⑦ 轮到你：手绘画板 */}
        <section className="ps-day" id="playground" style={{ paddingBlock: '24px 28px' }}>
          <div className="ps-container">
            <div className="ps-sketch" data-ps-sketch>
              <div className="ps-sketch-prompt">
                <p>画下最近让你多看了一眼的东西。</p>
                <small>在这里按住拖动，就能画</small>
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

            <footer className="ps-footer">
              <div>© 映墨 2026</div>
              <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap' }}>
                <Link to="/about">关于</Link>
                <Link to="/login">登录</Link>
                <a href="#why">为什么</a>
                <a href="#playground">画一笔</a>
              </div>
              <div>慢慢写，一起留着</div>
            </footer>
          </div>
        </section>
      </main>
    </div>
  )
}
