import { useRef } from 'react'
import { clockTime, dateLabel } from '../data/feedFormat.js'
import { studioDraftStats } from '../data/studioDraft.js'
import { Dialog } from './ExtraControls.jsx'
import { State } from './Primitives.jsx'
import { StudioEditorMark } from './StudioEditorMark.jsx'

const isPhoto = ({ kind }) => kind === 'image' || kind === 'live_photo_image'

function formatMoment(iso) {
  if (!iso) return ''
  const day = dateLabel(iso)
  const time = clockTime(iso)
  return [day, time].filter(Boolean).join(' ')
}

export function StudioConflict({ onClose, studio, label = '文章' }) {
  const remoteCard = useRef(null)

  async function choose(keepLocal) {
    if (await studio.resolveConflict(keepLocal)) onClose()
  }

  const remote = studio.conflictServer
  const isNote = label === '随记' || remote?.post_type === 'note'
  const localCount = studioDraftStats(studio.form?.body).count
  const remoteCount = studioDraftStats(remote?.body).count
  const localTime = studio.localSavedAt ? formatMoment(new Date(studio.localSavedAt).toISOString()) : '刚刚修改'
  const remoteTime = formatMoment(remote?.updated_at) || '时间未知'
  const removed = new Set(studio.form?.removedImageIds ?? [])
  const localPhotos = isNote
    ? [...(studio.post?.bound_media ?? []), ...(studio.uploads ?? [])].filter((item) => isPhoto(item) && !removed.has(item.id)).length
    : 0
  const remotePhotos = isNote
    ? (remote?.bound_media ?? []).filter(isPhoto).length
    : 0
  const localTitle = studio.form?.title?.trim() || ''
  const remoteTitle = remote?.title?.trim() || ''
  const showTitles = Boolean((localTitle || remoteTitle) && localTitle !== remoteTitle)

  return (
    <Dialog
      open
      dismissible={!studio.saving}
      onClose={onClose}
      title={`${label}有新版本`}
      icon={<span className="studio-dialog-plate is-danger"><StudioEditorMark name="article" size={15} /></span>}
      closeIcon={<StudioEditorMark name="close" size={15} />}
      className="studio-dialog studio-conflict-dialog"
    >
      <p className="studio-dialog-copy">这份内容已在另一处更新。使用服务器版本会清除本机修改。保留本机版本后，可以继续编辑与保存。</p>

      <div className="studio-conflict-compare" aria-label="本机与服务器版本对照">
        <section className="studio-conflict-card is-local">
          <header className="studio-conflict-card-head">
            <strong>本机版本</strong>
            <span className="lp-stamp is-solid">当前编辑</span>
          </header>
          <dl className="studio-conflict-facts">
            <div>
              <dt>保存时间</dt>
              <dd>{localTime}</dd>
            </div>
            <div>
              <dt>内容规模</dt>
              <dd>
                {localCount.toLocaleString('zh-CN')} 字
                {isNote && localPhotos > 0 ? ` · ${localPhotos} 张图` : ''}
              </dd>
            </div>
            {showTitles && (
              <div>
                <dt>标题</dt>
                <dd className="studio-conflict-title">{localTitle || `无标题${label}`}</dd>
              </div>
            )}
          </dl>
        </section>

        <section ref={remoteCard} tabIndex={-1} aria-label="服务器版本" className="studio-conflict-card is-remote">
          <header className="studio-conflict-card-head">
            <strong>服务器版本</strong>
            {remote?.edit_version != null && (
              <span className="lp-stamp">版本 #{remote.edit_version}</span>
            )}
          </header>
          {remote ? (
            <dl className="studio-conflict-facts">
              <div>
                <dt>更新时间</dt>
                <dd>{remoteTime}</dd>
              </div>
              <div>
                <dt>内容规模</dt>
                <dd>
                  {remoteCount.toLocaleString('zh-CN')} 字
                  {isNote && remotePhotos > 0 ? ` · ${remotePhotos} 张图` : ''}
                </dd>
              </div>
              {showTitles && (
                <div>
                  <dt>标题</dt>
                  <dd className="studio-conflict-title">{remoteTitle || `无标题${label}`}</dd>
                </div>
              )}
            </dl>
          ) : (
            <p className="ps-muted" role="status">
              {studio.saving ? '正在读取服务器版本…' : studio.online ? '暂未取得服务器版本。' : '联网后可读取服务器版本。'}
            </p>
          )}
        </section>
      </div>

      {studio.saveError && <State kind="error">{studio.saveError.message}</State>}
      <div className="studio-dialog-actions">
        {remote ? (
          <>
            <button type="button" className="lp-btn" disabled={studio.saving || !studio.online} onClick={() => choose(false)}>
              使用服务器版本
            </button>
            <button type="button" className="lp-cta" disabled={studio.saving || !studio.online} onClick={() => choose(true)}>
              <span>保留本机版本</span>
              <StudioEditorMark name="right" size={14} />
            </button>
          </>
        ) : (
          <button
            type="button"
            className="lp-btn"
            disabled={studio.saving || !studio.online}
            onClick={() => {
              remoteCard.current?.focus({ preventScroll: true })
              void studio.resolveConflict()
            }}
          >
            重新读取服务器版本
          </button>
        )}
      </div>
    </Dialog>
  )
}
