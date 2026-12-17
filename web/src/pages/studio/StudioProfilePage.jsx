import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { getMySettings, updateMyProfile } from '../../api/users.js'
import { useLeaveGuard } from '../../app/leaveGuard.js'
import { IMAGE_ACCEPT, useStudioUpload } from '../../data/useStudioUpload.js'
import { PublicImage } from '../../media/PublicImage.jsx'
import { StudioImage } from '../../media/StudioImage.jsx'
import { Dialog } from '../../ui/ExtraControls.jsx'
import { FolioMark } from '../../ui/FolioMark.jsx'
import { State } from '../../ui/Primitives.jsx'
import { StudioEditorMark } from '../../ui/StudioEditorMark.jsx'
import { StudioEmptyState } from '../../ui/StudioEmptyState.jsx'
import '../../styles/studio-manage.css'

function AvatarPrint({ media, nickname, className = 'studio-profile-avatar' }) {
  if (!media) {
    return (
      <div className={`${className} is-monogram`} role="img" aria-label="暂未设置头像">
        <span className="studio-monogram-cn">映墨</span>
        <span className="studio-monogram-en" lang="en">Ex Libris</span>
      </div>
    )
  }
  const hasManage = Boolean(media.manage_display_path || media.manage_thumbnail_path)
  return (
    <div className={`lp-print-frame ${className}`}>
      {hasManage
        ? <StudioImage media={media} alt={`${nickname || '作者'}的头像`} className="studio-profile-avatar-img" />
        : <PublicImage media={media} eager alt={`${nickname || '作者'}的头像`} className="studio-profile-avatar-img" />}
    </div>
  )
}

export default function StudioProfilePage() {
  const uploader = useStudioUpload()
  const titleRef = useRef(null)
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
  const avatarPending = Boolean(savedProfile) && avatarId !== (savedProfile.avatar_media_id ?? null)
  const busy = saving || Boolean(uploader.progress)
  const navigate = useNavigate()
  const [destination, stay] = useLeaveGuard(dirty || Boolean(uploader.progress), '资料还没保存，离开后刚才的修改会丢掉。')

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
      setNotice('已保存。')
    } catch (error) {
      setSaveError(error.message || '暂时无法保存资料，请重试。')
    } finally {
      setSaving(false)
    }
  }

  return (
    <main className="studio-page studio-manage-page studio-profile" id="main" tabIndex={-1}>
      <header className="studio-masthead">
        <div className="studio-masthead-copy">
          <h1 ref={titleRef} tabIndex={-1} className="studio-masthead-title">作者资料</h1>
          <p className="studio-masthead-sub">
            昵称、简介和头像会显示在「关于」页。
          </p>
        </div>

        <Link className="lp-btn" to="/about" target="_blank" rel="noopener">
          <span>预览关于页</span>
          <StudioEditorMark name="upRight" size={13} />
        </Link>
      </header>

      {loading && <p className="ps-muted studio-manage-status" role="status">正在读取作者资料…</p>}

      {!loading && loadError && (
        <div className="studio-manage-status">
          <StudioEmptyState
            tone="error"
            title="作者资料没加载出来"
            description="网络好像断了，稍后再试。"
            hint={loadError}
            actions={(
              <button type="button" className="lp-btn" onClick={() => setAttempt((v) => v + 1)}>
                再试一次
              </button>
            )}
          />
        </div>
      )}

      {!loading && !loadError && savedProfile && (
        <div className="studio-profile-split">
          <form className="studio-profile-form" onSubmit={handleSubmit}>
            <fieldset className="studio-profile-fieldset" disabled={saving}>
              <section className="studio-profile-avatar-row" aria-label="作者头像">
                <AvatarPrint media={avatarMedia} nickname={trimmedNickname} />
                <div className="studio-profile-avatar-controls">
                  <p className="studio-profile-avatar-title">头像</p>
                  <p className="ps-muted">上传后会去掉拍摄信息。保存后，旧头像马上不再显示。</p>
                  <div className="studio-profile-avatar-actions">
                    <button
                      type="button"
                      className="lp-btn is-sm"
                      disabled={busy}
                      onClick={() => fileInput.current?.click()}
                    >
                      <StudioEditorMark name="image" size={14} />
                      <span>{avatarMedia ? '更换头像' : '上传头像'}</span>
                    </button>
                    {avatarMedia && (
                      <button
                        type="button"
                        className="lp-btn is-sm is-danger"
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
                  {avatarPending && (
                    <p className="studio-profile-unsaved" role="status">
                      {avatarMedia ? '新头像还没保存' : '头像已清除，还没保存'}，点「保存资料」后生效。
                    </p>
                  )}
                  {uploader.error && <State kind="error">{uploader.error}</State>}
                </div>
              </section>

              <label className="studio-setting-field">
                <span className="studio-field-head">
                  <span>昵称（1–50 字）</span>
                  <span className="studio-field-counter">{nickname.length} / 50</span>
                </span>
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
                <span className="studio-field-head">
                  <span>个人简介（选填，最多 500 字）</span>
                  <span className="studio-field-counter">{bio.length} / 500</span>
                </span>
                <textarea
                  name="bio"
                  rows={5}
                  maxLength={500}
                  placeholder="随便写几句。"
                  value={bio}
                  onChange={(event) => {
                    setBio(event.target.value)
                    setSaveError('')
                    setNotice('')
                  }}
                />
              </label>
            </fieldset>

            {saveError && <State kind="error">{saveError}</State>}
            {notice && <State kind="ok">{notice}</State>}

            <div className="studio-profile-submit">
              {dirty && !saving && (
                <button
                  type="button"
                  className="lp-btn"
                  onClick={() => {
                    syncFromServer(savedProfile)
                    setSaveError('')
                    setNotice('')
                  }}
                >
                  还原修改
                </button>
              )}
              <button type="submit" className="lp-cta" disabled={busy || !dirty}>
                <span>{saving ? '正在保存…' : '保存资料'}</span>
                <StudioEditorMark name="right" size={14} />
              </button>
            </div>
          </form>

          <aside className="studio-profile-preview" aria-label="关于页实时扉页预览">
            <span className="studio-profile-preview-eyebrow">关于页预览</span>
            <AvatarPrint media={avatarMedia} nickname={trimmedNickname} className="studio-profile-preview-photo" />
            <div className="studio-profile-preview-body">
              <div className="studio-profile-preview-name">
                <h2>{trimmedNickname || '未署名作者'}</h2>
                <span className="lp-stamp">作者</span>
              </div>
              <p className="studio-profile-preview-bio">
                {trimmedBio || '还没写简介。写了会显示在「关于」页。'}
              </p>
            </div>
            <footer className="studio-profile-preview-foot" aria-hidden="true">
              <span>映墨</span>
              <FolioMark className="lp-folio-mark" />
            </footer>
          </aside>
        </div>
      )}

      {destination && (
        <Dialog open title="资料还没保存" onClose={stay} className="studio-dialog"
          closeIcon={<StudioEditorMark name="close" size={15} />}>
          <p className="studio-dialog-copy">现在离开，刚才的修改会丢掉。</p>
          <div className="studio-dialog-actions">
            <button type="button" className="lp-btn" onClick={() => void navigate(destination)}>不保存，离开</button>
            <button type="button" className="lp-cta" onClick={stay}>继续编辑</button>
          </div>
        </Dialog>
      )}
    </main>
  )
}
