import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { getMySettings, updateMyProfile } from '../../api/users.js'
import { IMAGE_ACCEPT, useStudioUpload } from '../../data/useStudioUpload.js'
import { PublicImage } from '../../media/PublicImage.jsx'
import { StudioImage } from '../../media/StudioImage.jsx'
import { InkArrow } from '../../ui/InkArrow.jsx'
import { InkDropSticker, State } from '../../ui/Primitives.jsx'
import { StudioInkMark } from '../../ui/StudioInkMarks.jsx'
import '../../styles/studio-manage.css'

function AvatarPreview({ media, nickname }) {
  if (!media) {
    return (
      <div className="studio-profile-avatar is-empty" aria-label="暂未设置头像">
        <InkDropSticker className="studio-profile-avatar-drop" tilt="-5deg" dotColor="#0085FC" />
      </div>
    )
  }
  const hasManage = Boolean(media.manage_display_path || media.manage_thumbnail_path)
  return (
    <div className="studio-profile-avatar">
      {hasManage
        ? <StudioImage media={media} alt={`${nickname || '作者'}的头像`} className="studio-profile-avatar-img" />
        : <PublicImage media={media} eager alt={`${nickname || '作者'}的头像`} className="studio-profile-avatar-img" />}
    </div>
  )
}

export default function StudioProfilePage() {
  const uploader = useStudioUpload()
  const fileInput = useRef(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [attempt, setAttempt] = useState(0)

  const [savedProfile, setSavedProfile] = useState(null)
  const [nickname, setNickname] = useState('')
  const [bio, setBio] = useState('')
  const [avatarMedia, setAvatarMedia] = useState(null)
  const [avatarId, setAvatarId] = useState(null)

  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [notice, setNotice] = useState('')

  const syncFromServer = useCallback((data) => {
    setSavedProfile(data)
    setNickname(data?.nickname ?? '')
    setBio(data?.bio ?? '')
    setAvatarMedia(data?.avatar_media ?? null)
    setAvatarId(data?.avatar_media_id ?? null)
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    let active = true
    Promise.resolve().then(() => {
      if (!active) return
      setLoading(true)
      setLoadError('')
    })
    getMySettings(controller.signal)
      .then(({ data }) => {
        if (!active || controller.signal.aborted) return
        syncFromServer(data)
        setLoading(false)
      })
      .catch((error) => {
        if (!active || controller.signal.aborted || error.code === 'REQUEST_ABORTED') return
        setLoadError(error.message || '无法读取作者资料。')
        setLoading(false)
      })
    return () => {
      active = false
      controller.abort()
    }
  }, [attempt, syncFromServer])

  const trimmedNickname = nickname.trim()
  const trimmedBio = bio.trim()
  const dirty = Boolean(
    savedProfile && (
      trimmedNickname !== (savedProfile.nickname ?? '').trim()
      || trimmedBio !== (savedProfile.bio ?? '').trim()
      || avatarId !== (savedProfile.avatar_media_id ?? null)
    ),
  )
  const busy = saving || Boolean(uploader.progress)

  async function handleAvatarSelect(event) {
    const chosen = Array.from(event.currentTarget.files || [])
    event.currentTarget.value = ''
    if (!chosen.length) return
    setSaveError('')
    setNotice('')
    const [uploaded] = await uploader.upload(chosen.slice(0, 1), 'avatar')
    if (uploaded) {
      setAvatarMedia(uploaded)
      setAvatarId(uploaded.id)
    }
  }

  function clearAvatar() {
    setSaveError('')
    setNotice('')
    setAvatarMedia(null)
    setAvatarId(null)
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (busy) return
    if (!trimmedNickname) {
      setSaveError('昵称不能为空。')
      return
    }
    if (trimmedNickname.length > 50) {
      setSaveError('昵称最多 50 字。')
      return
    }
    if (trimmedBio.length > 500) {
      setSaveError('简介最多 500 字。')
      return
    }

    setSaving(true)
    setSaveError('')
    setNotice('')
    try {
      const payload = {
        nickname: trimmedNickname,
        bio: trimmedBio || null,
        avatar_media_id: avatarId,
      }
      const { data } = await updateMyProfile(payload)
      syncFromServer(data)
      setNotice('作者资料已更新，关于页与派生头像会立刻同步。')
    } catch (error) {
      setSaveError(error.message || '暂时无法保存资料，请重试。')
    } finally {
      setSaving(false)
    }
  }

  return (
    <main className="ps-container studio-page studio-manage-page" id="main" tabIndex={-1}>
      <header className="studio-list-heading settle">
        <h1>作者资料</h1>
        <InkDropSticker />
      </header>

      <div className="ps-rule-head studio-manage-bar">
        <p className="ps-muted">这里的昵称、简介与头像会展示给已登录读者的「关于」页。</p>
        <Link className="wood-tool-btn wood-save-btn" to="/about" target="_blank" rel="noopener">
          <span>预览关于页</span>
          <InkArrow direction="up-right" size={14} />
        </Link>
      </div>

      {loading && <p className="ps-muted studio-manage-status" role="status">正在读取作者资料…</p>}

      {!loading && loadError && (
        <div className="studio-manage-status">
          <State kind="error">{loadError}</State>
          <button type="button" className="wood-tool-btn wood-save-btn" onClick={() => setAttempt((v) => v + 1)}>
            重试
          </button>
        </div>
      )}

      {!loading && !loadError && savedProfile && (
        <form className="studio-profile-form" onSubmit={handleSubmit}>
          <fieldset className="studio-profile-fieldset" disabled={saving}>
            <section className="studio-profile-avatar-row" aria-label="作者头像">
              <AvatarPreview media={avatarMedia} nickname={trimmedNickname} />
              <div className="studio-profile-avatar-controls">
                <p className="studio-profile-avatar-title">头像</p>
                <p className="ps-muted">上传后自动生成去 EXIF 的 WebP 展示图；更换或清除后旧头像对读者立刻失效。</p>
                <div className="studio-profile-avatar-actions">
                  <button
                    type="button"
                    className="wood-tool-btn"
                    disabled={busy}
                    onClick={() => fileInput.current?.click()}
                  >
                    <StudioInkMark name="image" size={19} />
                    <span>{avatarMedia ? '更换头像' : '上传头像'}</span>
                  </button>
                  {avatarMedia && (
                    <button
                      type="button"
                      className="wood-tool-btn wood-save-btn wood-tool-btn--danger"
                      disabled={busy}
                      onClick={clearAvatar}
                    >
                      清除头像
                    </button>
                  )}
                  <input ref={fileInput} type="file" hidden accept={IMAGE_ACCEPT} onChange={handleAvatarSelect} />
                </div>
                {uploader.progress?.target === 'avatar' && (
                  <p className="ps-muted" role="status">正在上传头像…</p>
                )}
                {uploader.error && <State kind="error">{uploader.error}</State>}
              </div>
            </section>

            <label className="studio-setting-field">
              <span>昵称（1–50 字）</span>
              <input
                name="nickname"
                maxLength={50}
                required
                value={nickname}
                onChange={(event) => {
                  setNickname(event.target.value)
                  setSaveError('')
                  setNotice('')
                }}
              />
            </label>

            <label className="studio-setting-field">
              <span>个人简介（选填，最多 500 字）</span>
              <textarea
                name="bio"
                rows={5}
                maxLength={500}
                placeholder="介绍一下自己、正在研究的方向，或者写这个博客的缘由。"
                value={bio}
                onChange={(event) => {
                  setBio(event.target.value)
                  setSaveError('')
                  setNotice('')
                }}
              />
              <small className="studio-field-counter ps-muted">{bio.length} / 500</small>
            </label>
          </fieldset>

          {saveError && <State kind="error">{saveError}</State>}
          {notice && <State kind="ok">{notice}</State>}

          <div className="studio-profile-submit">
            <button type="submit" className="wood-cta" disabled={busy || !dirty}>
              <span>{saving ? '正在保存…' : '保存资料'}</span>
              <span className="wood-cta-arrow" aria-hidden="true"><InkArrow size={16} /></span>
            </button>
            {dirty && !saving && (
              <button
                type="button"
                className="wood-tool-btn wood-save-btn"
                onClick={() => {
                  syncFromServer(savedProfile)
                  setSaveError('')
                  setNotice('')
                }}
              >
                还原修改
              </button>
            )}
          </div>
        </form>
      )}
    </main>
  )
}
