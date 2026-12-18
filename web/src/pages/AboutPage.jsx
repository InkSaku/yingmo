import { useLayoutEffect, useState } from 'react'
import { Header } from '../app/Shell.jsx'
import defaultAvatar from '../assets/about-avatar.webp'
import { useAuthorProfile } from '../data/useAuthorProfile.js'
import { useImage } from '../data/useImage.js'
import { publicImagePath } from '../media/PublicImage.jsx'
import { AboutWater } from '../ui/AboutWater.jsx'
import '../styles/about.css'

export default function AboutPage() {
  const { profile } = useAuthorProfile()
  const avatar = profile?.avatar_media
  const avatarImage = useImage(avatar?.thumbnail_path || publicImagePath(avatar))
  const avatarUrl = avatarImage?.url
  const [failedAvatarUrl, setFailedAvatarUrl] = useState(null)
  const showAuthorAvatar = avatarUrl && avatarUrl !== failedAvatarUrl

  useLayoutEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [])

  return (
    <div className="about-reading">
      <Header navigation />
      <main className="about-page" id="main" tabIndex={-1}>
        <h1 className="ps-sr-only">关于</h1>
        <div className="about-spread">
          <figure className="about-portrait">
            <img
              src={showAuthorAvatar ? avatarUrl : defaultAvatar}
              data-fresh={showAuthorAvatar && !avatarImage.cached ? '' : undefined}
              alt="映墨的头像"
              onError={showAuthorAvatar ? () => setFailedAvatarUrl(avatarUrl) : undefined}
            />
          </figure>
          <blockquote className="about-declaration">
            <p className="about-declaration-zh">一个人如果没有遗憾，<br />就算是虚度一生。</p>
            <p className="about-declaration-en" lang="en">A life without regrets is a life wasted.</p>
          </blockquote>
        </div>
        <AboutWater />
      </main>
    </div>
  )
}
