import { useMemo, useRef } from 'react'
import { clockTime, dateLabel } from '../data/feedFormat.js'
import { studioDraftStats } from '../data/studioDraft.js'
import { noteComparison } from '../data/noteComparison.js'
import { StudioImage } from '../media/StudioImage.jsx'
import { Dialog } from './ExtraControls.jsx'
import { State } from './Primitives.jsx'
import { StudioEditorMark } from './StudioEditorMark.jsx'
import { WritingLines } from './StudioWaiting.jsx'

function formatMoment(iso) {
  if (!iso) return ''
  const day = dateLabel(iso)
  const time = clockTime(iso)
  return [day, time].filter(Boolean).join(' ')
}

function NoteVersion({ version, time }) {
  const { body, parts, photos, fields } = version
  return (
    <div className="note-version">
      <span className="note-version-time">{time}</span>
      <p className="note-version-text">{!body ? '无正文' : parts.map(({ text, changed }, index) => (
        changed ? <mark key={index}>{text.replaceAll('\n', '↵\n').replaceAll(' ', '·')}</mark> : text
      ))}</p>
      {version.excerpted && (
        <details>
          <summary>查看完整正文</summary>
          <p className="note-version-text">{body}</p>
        </details>
      )}
      {photos && (photos.length ? (
        <ol className="note-version-photos" aria-label="配图顺序">
          {photos.map((photo, index) => (
            <li key={photo.id}>
              <StudioImage media={photo} thumbnail alt={`第 ${index + 1} 张照片${photo.alt_text ? '，' + photo.alt_text : ''}`} />
            </li>
          ))}
        </ol>
      ) : <p>无配图</p>)}
      {fields.length > 0 && (
        <dl className="note-version-fields">
          {fields.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}
        </dl>
      )}
    </div>
  )
}

export function StudioConflict({ onClose, onResolved, studio, label = '文章' }) {
  const remoteCard = useRef(null)

  async function choose(keepLocal) {
    if (await studio.resolveConflict(keepLocal)) {
      const message = !keepLocal ? '已换成服务器版本，本机的修改已清除。'
        : remote.status === 'draft' ? '已保留本机版本，会自动保存。' : '已保留本机版本，保存修改后生效。'
      onResolved(keepLocal, message)
      onClose()
    }
  }

  const remote = studio.conflictServer
  const isNote = label === '随记' || remote?.post_type === 'note'
  const localCount = studioDraftStats(studio.form?.body).count
  const remoteCount = studioDraftStats(remote?.body).count
  const localTime = studio.localSavedAt ? formatMoment(new Date(studio.localSavedAt).toISOString()) : '刚刚修改'
  const remoteTime = formatMoment(remote?.updated_at) || '时间未知'
  const { post, form, uploads } = studio
  const comparison = useMemo(() => isNote && remote
    ? noteComparison({ post, form, uploads, conflictServer: remote })
    : null, [isNote, remote, post, form, uploads])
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
      className={`studio-dialog studio-conflict-dialog${isNote ? ' note-conflict' : ''}`}
    >
      <p className="studio-dialog-copy">{isNote
        ? '选择要继续编辑的版本。使用服务器版本会替换本机修改。'
        : '这份内容已在另一处更新。使用服务器版本会清除本机修改。保留本机版本后，可以继续编辑与保存。'}</p>

      <div className="studio-conflict-compare" aria-label="本机与服务器版本对照">
        <section className="studio-conflict-card is-local">
          <header className="studio-conflict-card-head">
            <strong>本机版本</strong>
            <span className="lp-stamp is-solid">当前编辑</span>
          </header>
          {comparison ? <NoteVersion version={comparison[0]} time={localTime} /> : (
            <dl className="studio-conflict-facts">
              <div>
                <dt>保存时间</dt>
                <dd>{localTime}</dd>
              </div>
              <div>
                <dt>内容规模</dt>
                <dd>
                  {localCount.toLocaleString('zh-CN')} 字
                </dd>
              </div>
              {showTitles && (
                <div>
                  <dt>标题</dt>
                  <dd className="studio-conflict-title">{localTitle || `无标题${label}`}</dd>
                </div>
              )}
            </dl>
          )}
        </section>

        <section ref={remoteCard} tabIndex={-1} aria-label="服务器版本" className="studio-conflict-card is-remote">
          <header className="studio-conflict-card-head">
            <strong>服务器版本</strong>
            {remote?.edit_version != null && (
              <span className="lp-stamp">版本 #{remote.edit_version}</span>
            )}
          </header>
          {comparison ? <NoteVersion version={comparison[1]} time={remoteTime} /> : remote ? (
            <dl className="studio-conflict-facts">
              <div>
                <dt>更新时间</dt>
                <dd>{remoteTime}</dd>
              </div>
              <div>
                <dt>内容规模</dt>
                <dd>
                  {remoteCount.toLocaleString('zh-CN')} 字
                </dd>
              </div>
              {showTitles && (
                <div>
                  <dt>标题</dt>
                  <dd className="studio-conflict-title">{remoteTitle || `无标题${label}`}</dd>
                </div>
              )}
            </dl>
          ) : studio.saving ? (
            <WritingLines local lines={[76, 52]} label="正在读取服务器版本" />
          ) : (
            <p className="ps-muted" role="status">
              {studio.online ? '暂未取得服务器版本。' : '联网后可读取服务器版本。'}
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
