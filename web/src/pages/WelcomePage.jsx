import { useLayoutEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { StoryHeader } from '../app/Shell.jsx'
import { useLatest } from '../data/useLatest.js'
import { useStory } from '../motion/useStory.js'
import { PostEntry } from '../ui/PostEntry.jsx'
import { CameraSticker, InkDropSticker } from '../ui/Primitives.jsx'
import '../styles/story.css'

import heroDesk from '../assets/story/hero-desk.jpg'
import heroDeskSmall from '../assets/story/hero-desk-1360.jpg'
import collageSolder from '../assets/story/collage-solder.jpg'
import collageCamera from '../assets/story/collage-camera.jpg'
import collageSketch from '../assets/story/collage-sketch.jpg'
import collageNight from '../assets/story/collage-night.jpg'
import collageWall from '../assets/story/collage-wall.jpg'
import collageWalk from '../assets/story/collage-walk.jpg'
import twoViewsDesk from '../assets/story/two-views-desk.jpg'
import filmCamera from '../assets/story/film-camera.jpg'
import filmShoot from '../assets/story/film-1-shoot.jpg'
import filmWrite from '../assets/story/film-2-write.jpg'
import filmKeep from '../assets/story/film-3-keep.jpg'
import filmRead from '../assets/story/film-4-read.jpg'
import trioMake from '../assets/story/trio-make.jpg'
import trioShoot from '../assets/story/trio-shoot.jpg'
import trioWrite from '../assets/story/trio-write.jpg'
import authorClay from '../assets/story/author-clay.jpg'

// 故事线、分镜与素材对应 docs/HOME.md（D-038）。
const BELIEF = '做出来的东西会被看见，做的过程却很快被忘掉。映墨留着那些照片、草稿和走过的弯路。'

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

function LatestArticles({ latest, onOpen }) {
  const { posts, hasMore, loading, error, loadNextPage } = latest
  const list = useRef(null)
  const focusAfterLoad = useRef(null)

  function loadMore(event) {
    if (loading) return
    if (event.detail === 0) focusAfterLoad.current = { button: event.currentTarget, index: posts.length }
    loadNextPage()
  }

  useLayoutEffect(() => {
    if (loading || !focusAfterLoad.current) return
    const { button, index } = focusAfterLoad.current
    focusAfterLoad.current = null
    const buttonRemoved = !button.isConnected
    const stillAtButton = document.activeElement === button || (buttonRemoved && document.activeElement === document.body)
    if (error || !stillAtButton) return

    const entries = list.current.querySelectorAll('.latest-entry')
    let target = entries[index]
    if (!target && buttonRemoved) target = entries[index - 1] ?? document.getElementById('latest-title')
    target?.focus({ preventScroll: true })
    target?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
  }, [loading, error, posts])

  return (
    <section className="ps-day latest-section" id="latest" aria-labelledby="latest-title">
      <div className="ps-container">
        <div className="ps-rule-head">
          <h2 className="ps-h2" id="latest-title" tabIndex={-1}>最近写的</h2>
        </div>
        <div className="latest-list" ref={list}>
          {posts.map((post) => <PostEntry key={post.id} post={post} onOpen={onOpen} />)}
          {loading && <p className="ps-body ps-muted latest-status" role="status">正在加载文章…</p>}
          {!loading && !error && posts.length === 0 && (
            <p className="ps-body ps-muted latest-status" role="status">还没有写完的文章。</p>
          )}
          {error && <p className="ps-body latest-status" role="alert">文章加载失败。{error.message}</p>}
          {(hasMore || error) && (
            <button type="button" className="ps-chip latest-action" aria-disabled={loading} onClick={loadMore}>
              {error ? '重试' : '再往前翻'}
            </button>
          )}
        </div>
      </div>
    </section>
  )
}

export default function WelcomePage() {
  const root = useRef(null)
  const navigate = useNavigate()
  const [returnPosition] = useState(() => window.history.state?.yingmoLatest)
  const latest = useLatest(returnPosition?.count)
  const { loading, error } = latest
  const restorePending = useRef(Boolean(returnPosition))

  useLayoutEffect(() => {
    if (returnPosition || window.location.hash === '#latest') {
      document.getElementById('latest')?.scrollIntoView({ behavior: 'instant' })
    } else if (!window.location.hash) window.scrollTo(0, 0)
  }, [returnPosition])

  useLayoutEffect(() => {
    if (!restorePending.current || loading || error) return
    restorePending.current = false
    const entry = root.current.querySelector(`[data-post-id="${returnPosition.postId}"]`)
    if (!entry) {
      document.getElementById('latest-title').focus({ preventScroll: true })
      return
    }
    const offset = Math.min(returnPosition.offset, window.innerHeight - 40)
    window.scrollBy({ top: entry.getBoundingClientRect().top - offset, behavior: 'instant' })
    entry.focus({ preventScroll: true })
  }, [returnPosition, loading, error])

  useStory(root, storyOptions)

  function rememberPost(event) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    const entry = event.currentTarget
    const position = {
      postId: entry.dataset.postId,
      offset: entry.getBoundingClientRect().top,
      count: latest.posts.length,
    }
    // 只把列表篇数和位置记在当前历史条目，返回时仍向后端读取文章。
    window.history.replaceState({ ...window.history.state, yingmoLatest: position }, '')
  }

  function goToLatest(event) {
    // 悬浮胶囊沿用引擎的昼夜反色与停靠，点击直接去列表。
    event.stopPropagation()
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()

    if (window.location.hash !== '#latest') navigate('#latest')
    document.getElementById('latest-title').focus({ preventScroll: true })
    document.getElementById('latest').scrollIntoView({
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    })
  }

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
            <feDisplacementMap in="SourceGraphic" in2="t" scale="0.9" xChannelSelector="R" yChannelSelector="G" />
          </filter>
        </defs>
      </svg>

      <StoryHeader />

      <a href="#latest" className="ps-pill ps-float latest-float" data-ps-float onClickCapture={goToLatest}>
        <span>读最新的文章</span><span className="ps-arrow" aria-hidden="true">→</span>
      </a>

      <main id="top">
        {/* ① 首屏：瑞士不对称两行锁排 */}
        <section className="ps-hero ps-day">
          <div className="ps-container">
            <div className="ps-hero-lockup">
              <div className="ps-hero-top">
                <h1 className="ps-display" aria-label="拍下来，再写清楚">拍下来</h1>
                <CameraSticker />
              </div>
              <div className="ps-hero-bottom">
                <p className="ps-hero-sub ps-fade-up">映墨是我的博客。做东西的时候随手拍几张，做完了，把过程写清楚。</p>
                <div className="ps-line-mask" aria-hidden="true">
                  <span className="ps-display ps-rise">再写清楚</span>
                </div>
              </div>
            </div>
            <div className="ps-media">
              <img src={heroDeskSmall} srcSet={`${heroDeskSmall} 1360w, ${heroDesk} 2800w`}
                sizes="(min-width: 1440px) 1328px, 92vw" width="2800" height="1575"
                alt="窗边的书桌放着相机和网页草图，一双手正在电脑前打字" data-ps-parallax fetchPriority="high" />
            </div>
          </div>
        </section>

        {/* ② 剧场一「留下来」：逐字点亮与拼贴 */}
        <section
          className="ps-stage ps-day"
          data-ps-stage
          data-ps-name="belief"
          data-ps-beats="空场:0-0.03, 第一句:0.03-0.28, 第二句:0.28-0.78, 停顿:0.78-1"
          style={{ '--ps-stage-length': '270vh' }}
        >
          <div className="ps-stage-viewport ps-stage-viewport--center">
            <div className="ps-collage" aria-hidden="true">
              <figure className="ps-snap" data-ps-at="0.06" data-ps-drift="-22" style={{ '--y': '15.5%', '--x': '6.5%', '--rot': '-4.5deg' }}><img src={collageSolder} alt="" /></figure>
              <figure className="ps-snap" data-ps-at="0.18" data-ps-drift="-30" style={{ '--y': '15%', '--r': '7%', '--w': 'clamp(96px,10.5vw,152px)', '--ratio': 1, '--rot': '3.5deg' }}><img src={collageCamera} alt="" /></figure>
              <figure className="ps-snap" data-ps-at="0.30" data-ps-drift="-16" data-ps-mobile="hide" style={{ '--y': '44%', '--x': '3%', '--w': 'clamp(94px,10.5vw,152px)', '--ratio': 1, '--rot': '2.5deg' }}><img src={collageSketch} alt="" /></figure>
              <figure className="ps-snap" data-ps-at="0.42" data-ps-drift="-26" data-ps-mobile="hide" style={{ '--y': '42%', '--r': '3.5%', '--w': 'clamp(108px,12.6vw,184px)', '--rot': '-3deg' }}><img src={collageNight} alt="" /></figure>
              <figure className="ps-snap" data-ps-at="0.54" data-ps-drift="-18" style={{ '--b': '9%', '--x': '14%', '--w': 'clamp(104px,11.8vw,168px)', '--ratio': '5/4', '--rot': '-2deg' }}><img src={collageWall} alt="" /></figure>
              <figure className="ps-snap" data-ps-at="0.66" data-ps-drift="-28" style={{ '--b': '8.5%', '--r': '13.5%', '--w': 'clamp(102px,11.5vw,166px)', '--ratio': '5/4', '--rot': '4deg' }}><img src={collageWalk} alt="" /></figure>
            </div>
            <Illuminated text={BELIEF} range="0.03,0.78" />
          </div>
        </section>

        {/* ③ 剧场二「看到的 / 记得的」：同一张照片，两种看法 */}
        <section
          className="ps-stage ps-day"
          data-ps-stage
          data-ps-name="two-views"
          data-ps-damping="0.13"
          data-ps-beats="入场:0-0.2, 读看到的:0.2-0.4, 交换:0.4-0.78, 读记得的:0.78-1"
          style={{ '--ps-stage-length': '300vh' }}
        >
          <div className="ps-stage-viewport">
            <div className="ps-container" style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
              <div className="ps-rule-head">
                <span className="ps-eyebrow">同一张照片，两种看法</span>
                <div className="ps-tabs" role="tablist" aria-label="看法">
                  <button type="button" className="ps-tab" role="tab" data-ps-dual-tab="0" aria-selected="true">看到的</button>
                  <button type="button" className="ps-tab" role="tab" data-ps-dual-tab="1" aria-selected="false">记得的</button>
                </div>
              </div>
              <div className="ps-dual">
                <div className="dual-photos">
                  <div className="ps-dual-card" data-ps-dual="a">
                    <img src={twoViewsDesk} alt="窗边书桌上的相机和笔记本电脑，屏幕显示映墨首页" />
                    <span className="ps-glass-tag" data-ps-dual="tag-a">上午 9:20 · 书桌 · 第一版上线</span>
                  </div>
                  <div className="ps-dual-card" data-ps-dual="b">
                    <img src={twoViewsDesk} alt="同一张书桌照片，蜡笔批注圈出改了七遍的标题，还记着深夜两点四十和五杯咖啡" />
                    <div className="ps-imagine-layer" aria-hidden="true">
                      <svg viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" fill="none" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" filter="url(#ps-crayon)">
                        <g stroke="var(--ps-crayon-yellow)" strokeWidth="2.75" opacity=".9">
                          <path d="M272 126C274 117 290 115 307 115C329 115 348 120 349 130C350 140 330 146 309 145C289 145 273 139 272 132" />
                          <path d="m356 118 5 5m-5 0 5-6m4-1 7-.6-4 10" />
                        </g>
                        <path d="M178 196C159 212 139 209 122 182m1 7-1-7 7 2" stroke="var(--ps-crayon-blue)" opacity=".72" />
                        <path d="M33 28c-5 1-7.2 5.1-5.1 8.9 1.7 3.4 6.2 4.2 9.4 1.9C32.1 38.2 29.7 32.7 33 28Z" stroke="var(--ps-crayon-yellow)" opacity=".85" />
                        <g stroke="var(--ps-crayon-red)" opacity=".8">
                          <path d="M42 33c.8-2.2 4.8-2.9 5-.4.2 2.3-3.6 4.2-5.4 6.6l5.9-.2m2.9-5.1h.1m-.3 3.6h.1m7.1-6.8-4.3 5.8 6.5-.5m-1.9-4.9.2 8.1m6.3-8.7c-3.1.2-3.5 8.3-.5 8.6 2.9.3 3.4-8.8.5-8.6Z" />
                          <path d="M183 108C184 89 222 88 241 103" strokeWidth="3" strokeDasharray="2 12" />
                        </g>
                        <path d="m101 139 .5 7m3.6-8 .6 7m3.5-8 .5 8m3.6-9 .6 8m-14.5.7 17-6.1" stroke="var(--ps-ink)" opacity=".72" />
                      </svg>
                    </div>
                    <span className="ps-glass-tag" data-ps-dual="tag-b">做的时候 · 三个星期</span>
                  </div>
                </div>
                <div className="ps-dual-copy" data-ps-dual="copy-a">
                  <p className="ps-caption">别人看到的，是一个打开就能读的网页。</p>
                </div>
                <div className="ps-dual-copy" data-ps-dual="copy-b">
                  <p className="ps-caption">我记得的，是改了七遍的字距和熬过的三个晚上。映墨把两种样子都写下来。</p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ④ 衬线换气段 */}
        <section className="ps-bridge ps-day">
          <div className="ps-container ps-reveal">
            <p className="ps-serif-bridge">每一篇都从一张照片开始。做的时候拍下来，做完以后写成文字。很久以后再翻，能看见自己是怎么一点点学会的。</p>
          </div>
        </section>

        {/* 夜章：为什么 → 认识映墨 → 做、拍、写 → 去读 */}
        <section className="ps-night" id="why">
          <InkDropSticker className="ps-sticker--boundary" tilt="8deg" />

          <div className="ps-container">
            <div className="ps-manifesto">
              <div className="ps-manifesto-row ps-reveal">
                <div className="ps-manifesto-label">为什么自己做</div>
                <div>
                  <h2 className="ps-h2">网站也是我做的东西。</h2>
                  <p className="ps-lede">映墨的每一页都是自己写的代码。<span className="ps-dim">没有平台，没有推荐，没有阅读数，</span>只有写完的文章和拍下的照片。</p>
                </div>
              </div>
              <div className="ps-manifesto-row ps-reveal">
                <div className="ps-manifesto-label">为什么公开</div>
                <div>
                  <h2 className="ps-h2">写给以后的自己，也写给路过的人。</h2>
                  <p className="ps-lede">踩过的坑写清楚，下一个人就能绕过去。谁都能读，不用登录。</p>
                </div>
              </div>
            </div>

            {/* 分镜短片：封面 → 展开播放 */}
            <div className="ps-film ps-reveal" data-ps-film>
              <div className="ps-film-cover">
                <img src={filmCamera} alt="" />
                <button type="button" className="ps-play" data-ps-film-open aria-label="播放《认识映墨》短片">
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style={{ transform: 'translateX(2px)' }}><path d="M7 5.2v13.6c0 .8.87 1.3 1.56.88l11.1-6.8a1.03 1.03 0 0 0 0-1.76L8.56 4.32A1.02 1.02 0 0 0 7 5.2z" /></svg>
                </button>
                <div className="ps-film-badge"><small>认识</small><strong>映墨</strong></div>
              </div>
              <div className="ps-film-stage">
                <canvas />
                <img data-ps-film-frame data-label="01 / 拍下来" data-dur="4.5" src={filmShoot} alt="" hidden />
                <img data-ps-film-frame data-label="02 / 写清楚" data-dur="5" src={filmWrite} alt="" hidden />
                <img data-ps-film-frame data-label="03 / 留下来" data-dur="4.5" src={filmKeep} alt="" hidden />
                <img data-ps-film-frame data-label="04 / 谁都能读" data-dur="4" src={filmRead} alt="" hidden />
                <div className="ps-film-bar">
                  <span className="ps-film-label" data-ps-film-label>01 / 拍下来</span>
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

            {/* 三栏不等宽：做 / 拍 / 写 */}
            <div className="ps-trio">
              <article className="ps-trio-card ps-reveal">
                <div className="ps-trio-media" style={{ '--ratio': '4/3' }}><img src={trioMake} alt="双手在工作台上组装一件小装置" /></div>
                <h3 className="ps-h3">做</h3>
                <p>一个周末做完的小东西，也有做了一年还没做完的。</p>
              </article>
              <article className="ps-trio-card ps-reveal">
                <div className="ps-trio-media" style={{ '--ratio': 1 }}><img src={trioShoot} alt="有人举起相机拍傍晚的街角" /></div>
                <h3 className="ps-h3">拍</h3>
                <p>做的时候拍下来：书桌、屏幕、回家的路。</p>
              </article>
              <article className="ps-trio-card ps-reveal">
                <div className="ps-trio-media" style={{ '--ratio': '3/3.8' }}><img src={trioWrite} alt="台灯下的笔记本电脑和手写笔记" /></div>
                <h3 className="ps-h3">写</h3>
                <p>把过程写清楚，代码、踩过的坑和改过的念头都在。</p>
              </article>
            </div>

            {/* 巨字收尾：胶囊本身就是排版的一部分 */}
            <div className="ps-monument-cta ps-reveal" data-ps-dock>
              <div className="ps-monument">去读</div>
              <div className="ps-capsule-row">
                <a className="ps-capsule closing-link" href="#latest" onClick={goToLatest}>
                  <span>最近写完的几篇</span>
                  <span className="ps-round" aria-hidden="true">→</span>
                </a>
              </div>
              <div className="ps-monument ps-right">映墨</div>
              <p className="ps-body ps-muted closing-note">不定期更新，写完一篇算一篇。写错的地方会在原文里改，并写明改了什么。</p>
            </div>
          </div>
        </section>

        <LatestArticles latest={latest} onOpen={rememberPost} />

        <section className="ps-day author-section">
          <div className="ps-container">
            <div className="ps-rule-head ps-reveal author-heading">
              <h2 className="ps-h2-pair">一个人。<span>慢慢做。</span></h2>
            </div>
            <article className="ps-reveal author-card">
              <img src={authorClay} alt="一只灰色黏土小家伙抱着肚子坐着，是作者的化身" width="1200" height="1200" loading="lazy" />
              <h3 className="ps-h3">映墨的作者</h3>
              <p className="ps-caption-kicker">写代码，也拍照片</p>
              <p className="ps-body">映墨原来是给几个朋友用的记录空间，做着做着发现，自己最想要的只是一个安静写字的地方。相信慢一点做出来的东西，更经得起重读。照片里这只黏土小家伙替我出镜。</p>
            </article>
          </div>
        </section>

        {/* 轮到你：手绘画板 */}
        <section className="ps-day" id="playground" style={{ paddingBlock: '24px 28px' }}>
          <div className="ps-container">
            <div className="ps-sketch" data-ps-sketch>
              <div className="ps-sketch-prompt">
                <p>画下你最近在做的东西。</p>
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

            <footer className="ps-footer">
              <div>© 映墨 2026</div>
              <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap' }}>
                <a href="#why">为什么</a>
                <a href="#latest" onClick={goToLatest}>最近写的</a>
              </div>
              <div>代码和字都是自己写的</div>
            </footer>
          </div>
        </section>
      </main>
    </div>
  )
}
