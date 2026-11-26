import { useLayoutEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import '@fontsource/instrument-serif/latin-400-italic.css'
import { Header } from '../app/Shell.jsx'
import defaultAvatar from '../assets/about-avatar.webp'
import { useAuthorProfile } from '../data/useAuthorProfile.js'
import { useImage } from '../data/useImage.js'
import { PublicImage } from '../media/PublicImage.jsx'
import { useReveal, useSettle } from '../motion/usePaperMotion.js'
import { EmptySpread } from '../ui/EmptySpread.jsx'
import { InkArrow } from '../ui/InkArrow.jsx'
import { PeelStickerStage } from '../ui/PeelStickerStage.jsx'
import { SiteFooter } from '../ui/SiteFooter.jsx'
import '../styles/about.css'

const SITE_SPECS = [
  { label: '写什么', value: '计算机学习笔记、拆解与踩坑、日常随记与胶片照片' },
  { label: '日历时区', value: '北京时间（Asia/Shanghai，UTC+8）' },
  { label: '阅读方式', value: '读者登录后阅读，没有评论、点赞与追踪脚本' },
  { label: '照片隐私', value: '公开展示图重新编码并移除 EXIF 与定位信息' },
]

export default function AboutPage() {
  const root = useRef(null)
  const { profile, loading, error, retry } = useAuthorProfile()

  const nickname = profile?.nickname?.trim() || '映墨的作者'
  const bio = profile?.bio?.trim() || ''
  const avatar = profile?.avatar_media || null
  const liveAvatar = useImage(avatar?.display_url || avatar?.thumbnail_url || null)
  const stickerAvatarSrc = liveAvatar?.url || defaultAvatar

  useSettle(root)
  useReveal(root)

  useLayoutEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [])

  return (
    <div className="paper" ref={root}>
      <Header navigation />
      <main className="ps-container about-page" id="main" tabIndex={-1}>
        <header className="about-head">
          <div className="about-head-main">
            <p className="about-kicker" lang="en">Colophon · About</p>
            <h1 className="about-title">关于映墨</h1>
            <p className="about-sub">一个人的博客：拍下来，拆开看，再老老实实写清楚。</p>
          </div>
        </header>

        <section className="about-spread" aria-label="藏书票贴纸、作者资料与站点说明">
          <div className="about-exlibris-col">
            <PeelStickerStage avatarSrc={stickerAvatarSrc} />

            <aside className="about-author-strip" aria-label="作者资料">
              {loading && (
                <p className="ps-body ps-muted" role="status">正在读取作者资料…</p>
              )}

              {!loading && error && (
                <EmptySpread
                  tone="error"
                  compact
                  eyebrow="Profile Unavailable"
                  title={error.status === 404 ? '作者资料暂不可用。' : '作者资料没连上。'}
                  description={error.status === 404 ? '站点尚未配置公开作者简介，文章和照片就在隔壁。' : error.message}
                  actions={error.status !== 404 ? (
                    <button type="button" className="wood-tool-btn wood-save-btn" onClick={retry}>
                      再试一次
                    </button>
                  ) : null}
                />
              )}

              {!loading && !error && profile && (
                <div className="about-author-inner">
                  <div className="about-avatar-frame">
                    {avatar ? (
                      <PublicImage media={avatar} eager alt={`${nickname}的头像`} className="about-avatar-img" />
                    ) : (
                      <img
                        src={defaultAvatar}
                        alt={`${nickname}的头像`}
                        width="720"
                        height="720"
                        decoding="async"
                        className="about-avatar-default"
                      />
                    )}
                  </div>
                  <div className="about-author-text">
                    <div className="about-author-top">
                      <h2 className="about-author-name">{nickname}</h2>
                      <span className="wood-stamp-tag is-accent">作者</span>
                    </div>
                    {bio ? (
                      <p className="about-author-bio">{bio}</p>
                    ) : (
                      <p className="about-author-bio is-muted">作者暂时还没有写下个人简介，文章和照片就在隔壁。</p>
                    )}
                  </div>
                </div>
              )}
            </aside>
          </div>

          <div className="about-colophon">
            <div className="about-prose">
              <h2 className="about-section-title">为什么叫「映墨」</h2>
              <p>
                「映」是拍下来的画面，「墨」是写下来的文字。这里是一个计算机专业研究生的个人自留地，用来把读过的论文、推过的公式、调通过的代码和沿途拍到的光影收在一起。
              </p>
              <p>
                不做算法推荐，也不设评论区与互动计数。文章用来系统写清楚一个问题，随记留住还没长成文章的片段，相册按月把真实拍下的底片排成卷——留给以后的自己翻，也留给顺路读到这里的人。
              </p>
            </div>

            <dl className="about-spec-list" aria-label="站点说明">
              {SITE_SPECS.map((item) => (
                <div key={item.label} className="about-spec-row">
                  <dt>{item.label}</dt>
                  <dd>{item.value}</dd>
                </div>
              ))}
            </dl>

            <div className="about-actions" aria-label="阅读入口">
              <Link className="wood-cta" to="/posts">
                <span>开始读文章</span>
                <span className="wood-cta-arrow" aria-hidden="true"><InkArrow size={16} /></span>
              </Link>
              <Link className="about-quiet-link" to="/notes">翻翻随记 →</Link>
              <Link className="about-quiet-link" to="/album">进暗房相册 →</Link>
              <Link className="about-quiet-link" to="/archive">按年月归档 →</Link>
            </div>
          </div>
        </section>

        <SiteFooter />
      </main>
    </div>
  )
}
