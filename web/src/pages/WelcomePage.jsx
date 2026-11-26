import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { StoryHeader } from '../app/Shell.jsx'
import { useAuth } from '../app/auth/use-auth.js'
import { needsContainFit } from '../data/albumLayout.js'
import { photoSourceTitle, postTime } from '../data/feedFormat.js'
import {
  formatHomeDate,
  formatHomeExcerpt,
  formatHomeMonth,
  homePostKicker,
  latestUpdateDate,
  useHomeShowcase,
} from '../data/useHomeShowcase.js'
import { PublicImage } from '../media/PublicImage.jsx'
import { useHomeMotion } from '../motion/useHomeMotion.js'
import { HeroPen } from '../ui/HeroPen.jsx'
import { HomeDarkroomStage } from '../ui/HomeDarkroomStage.jsx'
import { InkArrow } from '../ui/InkArrow.jsx'
import '../styles/home.css'

import heroStudy from '../assets/story/ink/hero-study.webp'
import heroStudySmall from '../assets/story/ink/hero-study-1360.webp'
import closedBox from '../assets/story/ink/two-views-a-surface.webp'
import openedBox from '../assets/story/ink/two-views-b-inside.webp'
import filmCover from '../assets/story/ink/film-cover-blackbox.webp'
import filmVideo from '../assets/story/ink/yingmo-reel.mp4'
import trioRead from '../assets/story/ink/trio-1-read.webp'
import trioCode from '../assets/story/ink/trio-2-code.webp'
import trioWrite from '../assets/story/ink/trio-3-write.webp'

const TRIO_IMAGES = [trioRead, trioCode, trioWrite]

const GUEST_CATALOG_PREVIEW = [
  { num: '01', topic: '论文与公式拆解', note: '从原始定义、推导变形到直觉解释，不跳过中间步骤。' },
  { num: '02', topic: '最小代码复现', note: '把黑盒模块写成干净可运行的最小实现，记下真实踩坑。' },
  { num: '03', topic: '随记与暗房胶片', note: '日常片段与不裁切的原比例底片，按月成卷归档。' },
]

const GUEST_PLATES = ['01', '02', '03', '04', '05']

const reducedMotion = () =>
  typeof window !== 'undefined' && (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false)

export default function WelcomePage() {
  const root = useRef(null)
  const hero = useRef(null)
  const progressRef = useRef(null)
  const heroArtRef = useRef(null)
  const { status } = useAuth()
  const signedIn = status === 'authenticated'
  const readingLink = signedIn ? '/posts' : '/login'
  const albumLink = signedIn ? '/album' : '/login'
  const { hash } = useLocation()
  const navigate = useNavigate()
  const previousHash = useRef(null)

  const [filmOpen, setFilmOpen] = useState(false)
  const { posts, photos, loading, error, reload } = useHomeShowcase(signedIn)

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

  useHomeMotion(root, progressRef)

  const handleOpenFilmFromHero = useCallback(() => {
    setFilmOpen(true)
    const section = document.getElementById('why')
    if (section) {
      section.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'center' })
    }
  }, [])

  const handleHeroPlateMove = useCallback((event) => {
    if (reducedMotion() || event.pointerType !== 'mouse') return
    const img = heroArtRef.current
    if (!img) return
    const rect = event.currentTarget.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    const nx = ((event.clientX - rect.left) / rect.width - 0.5) * 2
    const ny = ((event.clientY - rect.top) / rect.height - 0.5) * 2
    img.style.transform = `translate3d(${(nx * -4.5).toFixed(1)}px, ${(ny * -3).toFixed(1)}px, 0)`
  }, [])

  const handleHeroPlateLeave = useCallback(() => {
    if (heroArtRef.current) heroArtRef.current.style.transform = ''
  }, [])

  const updatedLabel = signedIn ? latestUpdateDate(posts, photos) : ''
  const firstPhoto = signedIn ? photos[0] || null : null

  return (
    <div className="story home-page" ref={root}>
      {/* 共享版画滤镜（供 NibSticker / HeroPen 复用） */}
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

      {/* 顶部 2px 电光蓝阅读进度细轨 */}
      <div className="home-progress-track" aria-hidden="true">
        <div className="home-progress-bar" ref={progressRef} />
      </div>

      <StoryHeader>
        {!signedIn && (
          <Link to="/login" className="home-header-cta">
            <span>登录阅读</span>
            <InkArrow size={13} />
          </Link>
        )}
      </StoryHeader>

      <main id="top" tabIndex={-1}>
        {/* ① 首屏：连续 1px 建筑发丝网格 + 宋体大标 + 双色墨度简介 + 提笔批注 + 书墙题画 */}
        <section className="home-hero hero-pen-page" ref={hero} aria-label="映墨封面">
          <div className="home-wrap">
            <div className="home-hero-grid">
              <div className="home-hero-left">
                <div className="home-hero-kicker home-fade">
                  <span className="home-kicker-live">
                    <span className="home-blue-dot" aria-hidden="true" />
                    <span lang="en">PERSONAL ARCHIVE · 2026</span>
                  </span>
                  <span lang="en">
                    {signedIn
                      ? (updatedLabel ? `UPDATED ${updatedLabel}` : 'CS NOTES · FILM')
                      : 'CS NOTES · CODE · FILM'}
                  </span>
                </div>

                <div className="home-hero-headline">
                  <h1 className="home-title" aria-label="拆开看，再写清楚。">
                    <span className="home-mask-line">
                      <span><span className="home-pen-word" data-pen-note="circle">拆开看</span>，</span>
                    </span>
                    <span className="home-mask-line home-mask-line--d2">
                      <span><span className="home-pen-word" data-pen-note="wave">再写清楚</span>。</span>
                    </span>
                  </h1>
                  <p className="home-title-en home-mask-line home-mask-line--d3" lang="en">
                    <span>Dissect the black box, write the manual.</span>
                  </p>
                </div>

                <p className="home-dual-bio home-fade home-fade--d3">
                  映墨是一个<strong>计算机研究生</strong>的自习室与暗房。把读过的<strong>论文推导</strong>、跑通的<strong>最小代码实现</strong>、<span className="home-hl-swipe home-pen-word" data-pen-note="under">没想明白的弯路</span>，连同路上拍下的
                  <span className="home-dotted-wrap">
                    <Link to={albumLink} className="home-dotted-link">胶片照片</Link>
                    <span className="home-dotted-pop" aria-hidden="true">
                      {firstPhoto ? (
                        <>
                          <span className="home-dotted-thumb">
                            <PublicImage media={firstPhoto} thumbnailOnly alt="" />
                          </span>
                          <span className="home-dotted-cap">
                            <b>01A</b>
                            <span>{formatHomeMonth(firstPhoto.created_at) || '进入暗房'}</span>
                          </span>
                        </>
                      ) : (
                        <span className="home-dotted-note">
                          <b>DARKROOM · 0PX</b>
                          <span>原比例胶片印样 · {signedIn ? '点此进入相册' : '登录后解锁相册'}</span>
                        </span>
                      )}
                    </span>
                  </span>
                  ，整理成过几个月依然能顺着读懂的说明书。
                </p>

                <div className="home-hero-actions home-fade home-fade--d4">
                  <div className="home-hero-btns">
                    <Link to={readingLink} className="home-btn-solid">
                      <span>{signedIn ? '读最近的文章' : '登录阅读'}</span>
                      <span className="home-btn-arrow" aria-hidden="true"><InkArrow size={14} /></span>
                    </Link>
                    <button type="button" className="home-btn-ghost" onClick={handleOpenFilmFromHero}>
                      <span className="home-play-tri" aria-hidden="true">▸</span>
                      <span>00:15 短片</span>
                    </button>
                  </div>
                  <HeroPen heroRef={hero} variant="compact" />
                </div>
              </div>

              <div
                className="home-hero-right home-fade home-fade--d5"
                onPointerMove={handleHeroPlateMove}
                onPointerLeave={handleHeroPlateLeave}
              >
                <div className="home-plate-head" lang="en">
                  <span>PLATE 01 · OPENING THRESHOLD</span>
                  <span>INK ON CREAM · 1600×720</span>
                </div>
                <div className="home-hero-art-mat">
                  <img
                    ref={heroArtRef}
                    className="home-hero-art"
                    src={heroStudySmall}
                    srcSet={`${heroStudySmall} 1080w, ${heroStudy} 1600w`}
                    sizes="(min-width: 1200px) 680px, 92vw"
                    width="1600"
                    height="720"
                    alt="一排并立的厚重黑墨书脊从中央缓缓推开，露出亮蓝印刷字符纹理的通道，一个安静的独行剪影正迈步走入深处"
                    fetchPriority="high"
                    draggable="false"
                  />
                </div>
                <div className="home-plate-foot">
                  <span className="home-plate-en" lang="en">Fig. 01 — Stepping through the spine of black boxes</span>
                  <span>推开书墙，看清里面的连线</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ② 炭黑夜章：X 光黑盒透视 + 原地 4 幕短片检片台 + 版画暗房三联卡（读 / 算 / 写） */}
        <HomeDarkroomStage
          closedBox={closedBox}
          openedBox={openedBox}
          filmCover={filmCover}
          filmVideo={filmVideo}
          trioImages={TRIO_IMAGES}
          readingLink={readingLink}
          signedIn={signedIn}
          filmOpen={filmOpen}
          onOpenFilm={() => setFilmOpen(true)}
          onCloseFilm={() => setFilmOpen(false)}
        />

        {/* ③ 非对称发丝网格「最近写作」（@GotinGeorgiG + @gola99，严格遵守 D-040） */}
        <section className="home-writing home-reveal" id="writing" aria-labelledby="home-writing-heading">
          <div className="home-wrap">
            <div className="home-writing-grid">
              <div className="home-writing-left">
                <div>
                  <div className="home-writing-head">
                    <h2 id="home-writing-heading">最近写作</h2>
                    <sup lang="en">/02</sup>
                  </div>
                  <p className="home-writing-note">
                    不追热点，不搬运速成清单。只记亲手拆开、验证过的推导与实现；写错的地方会在原文直接修订并留痕。
                  </p>
                </div>
                <Link to={readingLink} className="home-btn-solid home-writing-cta">
                  <span>{signedIn ? '浏览全部文章' : '登录后解锁目录'}</span>
                  <span className="home-btn-arrow" aria-hidden="true"><InkArrow size={14} /></span>
                </Link>
              </div>

              <div className="home-writing-right">
                {!signedIn ? (
                  <div className="home-sealed-panel">
                    <p className="home-sealed-kicker" lang="en">SEALED ARCHIVE · 读者登录后可见</p>
                    <h3>写给自己看的说明书，登录后直接翻开。</h3>
                    <p className="home-sealed-desc">
                      映墨的正文归档与实拍照片仅面向注册登录的读者开放。登录后，这里会直接亮出最新写完的笔记与随记。
                    </p>
                    <ul className="home-sealed-list">
                      {GUEST_CATALOG_PREVIEW.map((row) => (
                        <li key={row.num}>
                          <span className="home-sealed-num" lang="en">{row.num}</span>
                          <strong>{row.topic}</strong>
                          <span>{row.note}</span>
                        </li>
                      ))}
                    </ul>
                    <div className="home-sealed-actions">
                      <Link to="/login" className="home-btn-solid">
                        <span>登录阅读</span>
                        <span className="home-btn-arrow" aria-hidden="true"><InkArrow size={14} /></span>
                      </Link>
                      <Link to="/register" className="home-inline-underline">没有账号？用邮箱注册</Link>
                    </div>
                  </div>
                ) : loading && !posts.length ? (
                  <div className="home-essay-grid" aria-busy="true" aria-label="正在加载最近文章">
                    {[0, 1, 2, 3].map((slot) => (
                      <div key={slot} className="home-essay-cell home-essay-cell--skeleton">
                        <span className="home-skel home-skel--meta" />
                        <span className="home-skel home-skel--title" />
                        <span className="home-skel home-skel--body" />
                      </div>
                    ))}
                  </div>
                ) : error && !posts.length ? (
                  <div className="home-empty-panel">
                    <p>暂时读不到最近的文章。</p>
                    <button type="button" className="home-btn-ghost" onClick={reload}>重新加载</button>
                  </div>
                ) : posts.length > 0 ? (
                  <div className="home-essay-grid">
                    {posts.slice(0, 4).map((post, idx) => {
                      const excerpt = formatHomeExcerpt(post.content_excerpt)
                      const title = post.title || '没有标题的文章'
                      const time = postTime(post)
                      return (
                        <Link
                          key={post.id}
                          to={post.url}
                          className={idx === 0 ? 'home-essay-cell is-featured' : 'home-essay-cell'}
                        >
                          <div className="home-essay-top">
                            <div className="home-essay-meta">
                              <span className="home-essay-cat">{homePostKicker(post)}</span>
                              <time dateTime={time || undefined}>{formatHomeDate(time)}</time>
                            </div>
                            <h3 className="home-essay-title">{title}</h3>
                            {excerpt && <p className="home-essay-excerpt">{excerpt}</p>}
                          </div>
                          <span className="home-essay-read">
                            <span>阅读全文</span>
                            <span className="home-essay-arrow" aria-hidden="true">→</span>
                          </span>
                        </Link>
                      )
                    })}
                  </div>
                ) : (
                  <div className="home-empty-panel">
                    <p>还没有公开发表的文章，第一篇写完后会出现在这里。</p>
                    <Link to="/posts" className="home-inline-underline">前往文章归档 →</Link>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* ④ 5 列 0px 直角无框「暗房印样」（@berlickfold，严格遵守 D-040） */}
        <section className="home-darkroom home-reveal" id="darkroom" aria-labelledby="home-darkroom-heading">
          <div className="home-wrap">
            <div className="home-darkroom-head">
              <div className="home-darkroom-head-left">
                <h2 id="home-darkroom-heading">暗房印样</h2>
                <span className="home-darkroom-sub" lang="en">03 / ARCHIVAL PLATES · ZERO-CROP ROLLS</span>
              </div>
              <Link to={albumLink} className="home-inline-underline">
                {signedIn ? '打开完整相册 →' : '登录后解锁相册 →'}
              </Link>
            </div>

            {!signedIn ? (
              <div className="home-plates-grid">
                {GUEST_PLATES.map((num) => (
                  <Link key={num} to="/login" className="home-plate-card home-plate-card--sealed">
                    <div className="home-plate-frame home-plate-frame--sealed">
                      <span className="home-plate-cross" aria-hidden="true" />
                      <span className="home-plate-lock-label" lang="en">ROLL {num}</span>
                    </div>
                    <div className="home-plate-caption">
                      <b lang="en">{num}</b>
                      <span>登录后查看</span>
                    </div>
                  </Link>
                ))}
              </div>
            ) : loading && !photos.length ? (
              <div className="home-plates-grid" aria-busy="true" aria-label="正在加载暗房印样">
                {GUEST_PLATES.map((num) => (
                  <div key={num} className="home-plate-card">
                    <div className="home-plate-frame home-plate-frame--wait" />
                    <div className="home-plate-caption"><b lang="en">{num}</b><span>…</span></div>
                  </div>
                ))}
              </div>
            ) : photos.length > 0 ? (
              <div className="home-plates-grid">
                {photos.slice(0, 5).map((photo, idx) => {
                  const num = String(idx + 1).padStart(2, '0')
                  const contain = needsContainFit(photo)
                  const sourceTitle = photoSourceTitle(photo.post)
                  return (
                    <Link key={photo.id} to="/album" className="home-plate-card">
                      <div className={contain ? 'home-plate-frame is-contain' : 'home-plate-frame'}>
                        <PublicImage
                          media={photo}
                          thumbnailOnly
                          alt={photo.alt_text || photo.caption || sourceTitle}
                          className="home-plate-img"
                        />
                        <span className="home-plate-roll">{sourceTitle}</span>
                      </div>
                      <div className="home-plate-caption">
                        <b lang="en">{num}</b>
                        <time dateTime={photo.created_at || undefined}>{formatHomeMonth(photo.created_at)}</time>
                      </div>
                    </Link>
                  )
                })}
              </div>
            ) : (
              <div className="home-empty-panel home-empty-panel--inline">
                <p>暗房里还没有底片，拍下第一卷后会自动按月成卷排在这里。</p>
                <Link to="/album" className="home-inline-underline">查看相册 →</Link>
              </div>
            )}
          </div>
        </section>
      </main>

      {/* ⑤ 全宽炭黑巨幅字标 Colophon 尾页（@jmdsgn + @gola99） */}
      <footer className="home-footer ps-night home-reveal" data-home-ink="true">
        <div className="home-wrap">
          <div className="home-footer-cols">
            <div>
              <p className="home-footer-kicker" lang="en">COLOPHON · 关于映墨</p>
              <p className="home-footer-bio">
                这里也是一个人的自留代码库：从 Flask 接口、安全渲染到前端纸面排版全部手写。保留原始推导过程与胶片比例，留给以后的自己翻，也留给顺路找答案的人。
              </p>
            </div>

            <div>
              <p className="home-footer-kicker" lang="en">INDEX · 站内目录</p>
              <ul className="home-footer-list">
                {signedIn ? (
                  <>
                    <li><Link to="/posts"><span>最新文章</span><code lang="en">/posts</code></Link></li>
                    <li><Link to="/notes"><span>短记片段</span><code lang="en">/notes</code></Link></li>
                    <li><Link to="/album"><span>暗房相册</span><code lang="en">/album</code></Link></li>
                    <li><Link to="/archive"><span>年月归档</span><code lang="en">/archive</code></Link></li>
                    <li><Link to="/categories"><span>分类索引</span><code lang="en">/categories</code></Link></li>
                    <li><Link to="/tags"><span>标签索引</span><code lang="en">/tags</code></Link></li>
                    <li><Link to="/search"><span>全文搜索</span><code lang="en">/search</code></Link></li>
                    <li><Link to="/about"><span>关于映墨</span><code lang="en">/about</code></Link></li>
                  </>
                ) : (
                  <>
                    <li><a href="#why"><span>黑盒与方法</span><code lang="en">#why</code></a></li>
                    <li><Link to="/login"><span>读者登录</span><code lang="en">/login</code></Link></li>
                    <li><Link to="/register"><span>注册读者账号</span><code lang="en">/register</code></Link></li>
                  </>
                )}
              </ul>
            </div>

            <div>
              <p className="home-footer-kicker" lang="en">SPEC · 制作说明</p>
              <ul className="home-footer-list home-footer-list--static">
                <li><span>字体</span><code lang="en">Songti · Instrument Serif</code></li>
                <li><span>配色</span><code lang="en">#F5F3EB · #141414 · #0085FC</code></li>
                <li><span>更新方式</span><code>不定期 · 勘误留痕</code></li>
              </ul>
            </div>
          </div>

          <div className="home-wordmark" aria-hidden="true">
            <span className="home-wordmark-zh">映墨</span>
            <span className="home-wordmark-en" lang="en">Yingmo.</span>
          </div>

          <div className="home-footer-micro">
            <span>© 映墨 2026 · 代码和字都是自己写的</span>
            <div className="home-footer-right">
              {updatedLabel && <span lang="en">LAST UPDATED: {updatedLabel}</span>}
              <button
                type="button"
                className="home-back-top"
                onClick={() => window.scrollTo({ top: 0, behavior: reducedMotion() ? 'auto' : 'smooth' })}
              >
                <span lang="en">BACK TO TOP</span> ↑
              </button>
            </div>
          </div>
        </div>
      </footer>
    </div>
  )
}
