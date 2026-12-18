import { useRef, useState } from 'react'
import { SignOutButton } from '../app/Shell.jsx'
import {
  BROKEN_SESSION_STATUSES,
  configAffectsValidation,
  formatBeijingDateTime,
  formatReceiptDateTime,
  parseReceiptMessage,
  parseSparkMessages,
  SESSION_STATUS_LABELS,
  WEEKDAY_OPTIONS,
} from '../data/spark.js'
import { Dialog, Sheet } from './ExtraControls.jsx'
import { ChoicePicker } from './Picker.jsx'
import { Soft } from './Soft.jsx'
import { TimePicker } from './TimePicker.jsx'
import { SparkDeliveryStamp, SparkStatusDot } from './SparkChrome.jsx'
import { SparkIcon } from './SparkIcons.jsx'

function PlanForm({ data, busy, onSave, onClose }) {
  const cfg = data.config || {}
  const [scheduleTime, setScheduleTime] = useState(cfg.schedule_time || '21:00')
  const [messagesText, setMessagesText] = useState((cfg.messages || []).join('\n'))
  const [jitter, setJitter] = useState(String(cfg.jitter_minutes ?? 30))
  const [gapMin, setGapMin] = useState(String(cfg.send_gap_min ?? 2))
  const [gapMax, setGapMax] = useState(String(cfg.send_gap_max ?? 5))
  const [maxFriends, setMaxFriends] = useState(String(cfg.max_friends_per_run ?? 20))
  const [harvestDay, setHarvestDay] = useState(cfg.schedule_harvest_day || 'off')
  const [allowFirst, setAllowFirst] = useState(Boolean(cfg.allow_first_message))
  const [detailPath, setDetailPath] = useState(cfg.creator_user_detail_path || '')
  const [error, setError] = useState('')

  const parsedMessages = parseSparkMessages(messagesText)
  const needsRecheck = configAffectsValidation(
    { messages: parsedMessages, allow_first_message: allowFirst },
    cfg,
  )

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    if (!/^\d{2}:\d{2}$/.test(scheduleTime)) {
      setError('请填写 HH:MM 格式的北京时间。')
      return
    }
    if (parsedMessages.length === 0) {
      setError('请至少填写一条问候模板。')
      return
    }
    const nums = {
      jitter_minutes: Number(jitter),
      send_gap_min: Number(gapMin),
      send_gap_max: Number(gapMax),
      max_friends_per_run: Number(maxFriends),
    }
    if (Object.values(nums).some((v) => !Number.isInteger(v))) {
      setError('高级设置中的数量与间隔必须为整数。')
      return
    }
    if (nums.send_gap_max < nums.send_gap_min) {
      setError('好友间隔上限不能小于下限。')
      return
    }

    const result = await onSave({
      schedule_time: scheduleTime,
      messages: parsedMessages,
      ...nums,
      schedule_harvest_day: harvestDay,
      allow_first_message: allowFirst,
      creator_user_detail_path: detailPath.trim(),
    })
    if (result.ok) onClose()
    else setError(result.error || '保存计划失败。')
  }

  return (
    <form className="sp-form" onSubmit={handleSubmit}>
      <label className="sp-field">
        <span className="sp-field-label">每日发送时间</span>
        <TimePicker label="每日发送时间" value={scheduleTime} onChange={setScheduleTime} />
        <span className="sp-field-hint">北京时间（Asia/Shanghai）</span>
      </label>

      <label className="sp-field">
        <span className="sp-field-label">问候模板</span>
        <textarea
          name="messages"
          required
          rows={4}
          value={messagesText}
          onChange={(event) => setMessagesText(event.target.value)}
          placeholder="晚安，明天见。"
        />
        <span className="sp-field-hint">
          每行一条，发送时随机选用 · 当前 {parsedMessages.length} 条
        </span>
      </label>

      <details className="sp-help">
        <summary>
          <span>高级设置</span>
          <SparkIcon name="chevron" small className="sp-help-chev" />
        </summary>
        <div className="sp-advanced-grid">
          <label className="sp-field">
            <span className="sp-field-label">随机浮动（分钟）</span>
            <input
              type="number"
              min="0"
              max="180"
              value={jitter}
              onChange={(event) => setJitter(event.target.value)}
            />
          </label>
          <label className="sp-field">
            <span className="sp-field-label">单次上限（位）</span>
            <input
              type="number"
              min="1"
              max="100"
              value={maxFriends}
              onChange={(event) => setMaxFriends(event.target.value)}
            />
          </label>
          <label className="sp-field">
            <span className="sp-field-label">间隔下限（秒）</span>
            <input
              type="number"
              min="1"
              max="60"
              value={gapMin}
              onChange={(event) => setGapMin(event.target.value)}
            />
          </label>
          <label className="sp-field">
            <span className="sp-field-label">间隔上限（秒）</span>
            <input
              type="number"
              min="1"
              max="120"
              value={gapMax}
              onChange={(event) => setGapMax(event.target.value)}
            />
          </label>
          <label className="sp-field sp-field-full">
            <span className="sp-field-label">每周采集抖音号</span>
            <ChoicePicker label="每周采集抖音号" options={WEEKDAY_OPTIONS} value={harvestDay} onChange={setHarvestDay} />
          </label>
          <label className="sp-check-field sp-field-full">
            <input
              className="sp-check"
              type="checkbox"
              checked={allowFirst}
              onChange={(event) => setAllowFirst(event.target.checked)}
            />
            <span>允许给没有现有会话的好友发首条消息（需已采集抖音号）</span>
          </label>
          {allowFirst && (
            <label className="sp-field sp-field-full">
              <span className="sp-field-label">用户主页路径模板（可选）</span>
              <input
                type="text"
                value={detailPath}
                onChange={(event) => setDetailPath(event.target.value)}
                placeholder="默认留空，使用抖音标准主页路径"
              />
            </label>
          )}
        </div>
      </details>

      {needsRecheck && data.validation_ready ? (
        <p className="sp-inline-warn" role="status">
          本次修改了问候模板或首条消息开关，保存后会暂停每日自动发送，需重新模拟检查。
        </p>
      ) : (
        <p className="sp-subtle">更改问候模板、好友名单或首条消息开关后，需要重新模拟检查。</p>
      )}

      {error && <p className="sp-inline-error" role="alert">{error}</p>}

      <div className="sp-dialog-acts">
        <button type="button" className="sp-link" onClick={onClose}>
          取消
        </button>
        <button type="submit" className="sp-cta sp-cta--sm" disabled={Boolean(busy)}>
          <span>{busy === 'config' ? '正在保存…' : '保存计划'}</span>
          <span className="sp-arrow" aria-hidden="true">→</span>
        </button>
      </div>
    </form>
  )
}

export function SparkPlanDrawer({ open, data, busy, onSave, onClose }) {
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="编辑发送计划"
      closeIcon={<SparkIcon name="close" small />}
      className="spark-dialog spark-drawer"
    >
      {open && data && (
        <PlanForm
          key={`${data.config?.schedule_time}-${(data.config?.messages || []).length}`}
          data={data}
          busy={busy}
          onSave={onSave}
          onClose={onClose}
        />
      )}
    </Sheet>
  )
}

export function SparkReceiptsDrawer({
  open,
  localDay,
  notifications,
  onClose,
  onScrollHistory,
}) {
  const { items, page, pagination, loading, error, busy, unreadCount, loadPage, markRead, markAllRead } = notifications
  const totalPages = pagination?.total_pages || 1

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="发送回执"
      closeIcon={<SparkIcon name="close" small />}
      className="spark-dialog spark-drawer spark-receipts"
    >
      {open && (
        <div className="sp-dialog-body">
          {error && <p className="sp-inline-error" role="alert">{error}</p>}

          {loading && <span className="ps-sr-only" role="status">正在读取发送回执…</span>}
          {loading && !items.length ? (
            <div className="sp-receipt-stream wait-skel" aria-hidden="true">
              {[12, 8, 14, 10, 12].map((count, index) => (
                <div className="sp-receipt-entry" key={index}>
                  <div className="sp-receipt-eyebrow"><Soft chars={6} turn={index} /></div>
                  <p className="sp-receipt-title"><Soft chars={count} turn={index + 1} /></p>
                  <p className="sp-receipt-detail"><Soft chars={count + 4} turn={index + 2} /></p>
                </div>
              ))}
            </div>
          ) : items.length > 0 ? (
            <ol className="sp-receipt-stream" aria-busy={loading}>
              {items.map((item) => {
                const parsed = parseReceiptMessage(item.message)
                const unread = !item.is_read
                const timeText = formatReceiptDateTime(item.created_at, localDay)
                const dotTone = parsed.tone === 'danger'
                  ? 'danger'
                  : parsed.tone === 'warn'
                    ? 'warn'
                    : parsed.tone === 'ok'
                      ? 'ok'
                      : 'ink'

                return (
                  <li className="sp-receipt-entry" key={item.id} data-unread={unread || undefined}>
                    <div className="sp-receipt-eyebrow">
                      <span className="sp-receipt-time">
                        {unread && <span className="sp-dot" data-tone={dotTone} aria-hidden="true" />}
                        <time dateTime={item.created_at}>{timeText}</time>
                      </span>
                      {unread && (
                        <button
                          type="button"
                          className="sp-link sp-link--quiet"
                          disabled={Boolean(busy)}
                          onClick={() => { void markRead(item.id) }}
                        >
                          标为已读
                        </button>
                      )}
                    </div>

                    <p className="sp-receipt-title" data-tone={parsed.tone}>{parsed.title}</p>
                    {parsed.detail && <p className="sp-receipt-detail">{parsed.detail}</p>}
                  </li>
                )
              })}
            </ol>
          ) : !error && (
            <p className="sp-subtle">连接抖音账号并执行发送任务后，私有回执会出现在这里。</p>
          )}

          {totalPages > 1 && (
            <nav className="sp-receipt-pager" aria-label="回执分页">
              <button
                type="button"
                className="sp-link"
                disabled={loading || page <= 1}
                onClick={() => { void loadPage(page - 1) }}
              >
                ← 上一页
              </button>
              <span className="sp-pager-count">{page} / {totalPages}</span>
              <button
                type="button"
                className="sp-link"
                disabled={loading || page >= totalPages}
                onClick={() => { void loadPage(page + 1) }}
              >
                下一页 →
              </button>
            </nav>
          )}

          <div className="sp-dialog-acts">
            {unreadCount > 0 ? (
              <button
                type="button"
                className="sp-link"
                disabled={Boolean(busy)}
                onClick={() => { void markAllRead() }}
              >
                {busy === 'read-all' ? '处理中…' : '全部标为已读'}
              </button>
            ) : <span />}

            <button
              type="button"
              className="sp-link sp-link--strong"
              onClick={() => {
                onClose()
                onScrollHistory()
              }}
            >
              前往执行记录 →
            </button>
          </div>
        </div>
      )}
    </Sheet>
  )
}

const HELPER_FILE = 'yingmo_extract_cookie.py'

function BackupPanel({ bound, data, busy, onClose, onDownloadHelper, onUploadCredentials }) {
  const fileRef = useRef(null)
  const [error, setError] = useState('')
  const [downloaded, setDownloaded] = useState(false)

  async function handleFileChange(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setError('')
    const result = await onUploadCredentials(file)
    if (result.ok) onClose()
    else setError(result.error || '上传失败，请检查文件格式。')
  }

  async function handleDownload() {
    setError('')
    setDownloaded(false)
    const result = await onDownloadHelper()
    if (result.ok) setDownloaded(true)
    else setError(result.error)
  }

  return (
    <div className="sp-help-panel">
      <p>在本机终端运行脚本扫码并导出 state.json，再上传到这里。</p>
      <pre className="sp-code-snippet">
        {`python -m pip install playwright\npython -m playwright install chromium\npython ${HELPER_FILE}`}
      </pre>
      <div className="sp-inline-row">
        <button
          type="button"
          className="sp-btn-hair"
          disabled={Boolean(busy) || !data.credential_storage_ready}
          onClick={() => fileRef.current?.click()}
        >
          {busy === 'import' ? '正在上传…' : (bound ? '更新登录态' : '上传登录态')}
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={handleFileChange}
          aria-label="选择抖音登录态文件"
        />
        <button type="button" className="sp-link" disabled={Boolean(busy)} onClick={() => void handleDownload()}>
          {busy === 'helper' ? '正在下载…' : '下载扫码脚本'}
        </button>
      </div>
      {error && <p className="sp-inline-error" role="alert">{error}</p>}
      {downloaded && <p className="sp-inline-done" role="status">已下载 {HELPER_FILE}</p>}
    </div>
  )
}

export function SparkAccountDrawer({
  open,
  showBackup,
  user,
  data,
  busy,
  onClose,
  onStartScan,
  onRequestUnbind,
  onDownloadHelper,
  onUploadCredentials,
}) {
  const [signOutError, setSignOutError] = useState('')
  const bound = Boolean(data?.bound)
  const broken = BROKEN_SESSION_STATUSES.has(data?.session_status)
  const statusLabel = SESSION_STATUS_LABELS[data?.session_status] || '未连接'
  const dotTone = bound && !broken && data?.session_status === 'ready'
    ? 'ok'
    : broken
      ? 'danger'
      : 'muted'

  return (
    <Sheet
      open={open}
      onClose={() => {
        setSignOutError('')
        onClose()
      }}
      title="账号设置"
      closeIcon={<SparkIcon name="close" small />}
      className="spark-dialog spark-drawer"
    >
      {open && data && (
        <div className="sp-dialog-body">
          <div className="sp-account-block">
            <div className="sp-account-head">
              <strong>{(bound && data.account_profile?.nickname) || '抖音账号'}</strong>
              <SparkStatusDot label={statusLabel} tone={dotTone} plain />
            </div>
            {bound && data.account_profile?.short_id && (
              <p className="sp-subtle">抖音号：{data.account_profile.short_id}</p>
            )}
            {data.credential_updated_at && (
              <p className="sp-subtle">最近更新：{formatBeijingDateTime(data.credential_updated_at)}</p>
            )}
          </div>

          <p className="sp-subtle">
            后台服务：{data.worker?.online ? '在线' : '暂未连接'} · 绑定、好友、计划与回执按映墨账号独立隔离。
          </p>

          <details className="sp-help" open={showBackup}>
            <summary>
              <span>备用方式：本机导出与上传登录态</span>
              <SparkIcon name="chevron" small className="sp-help-chev" />
            </summary>
            <BackupPanel bound={bound} data={data} busy={busy} onClose={onClose}
              onDownloadHelper={onDownloadHelper} onUploadCredentials={onUploadCredentials} />
          </details>

          <div className="sp-dialog-acts">
            {bound ? (
              <button
                type="button"
                className="sp-link sp-link--danger"
                disabled={Boolean(busy)}
                onClick={onRequestUnbind}
              >
                解绑账号
              </button>
            ) : <span />}
            <button
              type="button"
              className="sp-cta sp-cta--sm"
              disabled={Boolean(busy) || !data.worker?.online || !data.credential_storage_ready}
              onClick={onStartScan}
            >
              <span>{bound ? '重新扫码' : '扫码连接'}</span>
              <span className="sp-arrow" aria-hidden="true">→</span>
            </button>
          </div>
        </div>
      )}
      {open && (
        <div className="sp-dialog-body">
          <div className="sp-inline-row sp-account-meta">
            <p className="sp-subtle">
              映墨账号：<strong>{user?.nickname || user?.username}</strong>（@{user?.username}）
            </p>
            <SignOutButton className="sp-link" label="退出登录" onError={setSignOutError} />
          </div>
          {signOutError && <p className="sp-inline-error" role="alert">{signOutError}</p>}
        </div>
      )}
    </Sheet>
  )
}

function AddFriendForm({ busy, onSubmit, onClose }) {
  const [nickname, setNickname] = useState('')
  const [error, setError] = useState('')

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    const trimmed = nickname.trim()
    if (!trimmed) {
      setError('请填写好友的抖音备注或昵称。')
      return
    }
    const result = await onSubmit(trimmed)
    if (result.ok) onClose()
    else setError(result.error || '添加好友失败。')
  }

  return (
    <form className="sp-form" onSubmit={handleSubmit}>
      <label className="sp-field">
        <span className="sp-field-label">抖音昵称或备注</span>
        <input
          name="nickname"
          type="text"
          autoComplete="off"
          maxLength={191}
          required
          value={nickname}
          onChange={(event) => setNickname(event.target.value)}
          placeholder="填写完整抖音备注或昵称"
        />
      </label>
      <p className="sp-subtle">添加后可在好友列表勾选。没有现有会话时，可先采集抖音号并开启首条消息通道。</p>
      {error && <p className="sp-inline-error" role="alert">{error}</p>}
      <div className="sp-dialog-acts">
        <button type="button" className="sp-link" onClick={onClose}>
          取消
        </button>
        <button type="submit" className="sp-cta sp-cta--sm" disabled={Boolean(busy) || !nickname.trim()}>
          <span>{busy === 'add-contact' ? '正在添加…' : '添加好友'}</span>
          <span className="sp-arrow" aria-hidden="true">→</span>
        </button>
      </div>
    </form>
  )
}

export function SparkAddFriendDialog({ open, busy, onAdd, onClose }) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="手动添加好友"
      closeIcon={<SparkIcon name="close" small />}
      className="spark-dialog"
    >
      {open && <AddFriendForm busy={busy} onSubmit={onAdd} onClose={onClose} />}
    </Dialog>
  )
}

// 打开才挂载：失败留在弹窗里说，再次打开时不带着上一次的报错。
function ConfirmStep({ confirm, onConfirm, onClose, children }) {
  const [error, setError] = useState('')

  async function submit() {
    setError('')
    const result = await onConfirm()
    if (!result.ok) setError(result.error)
  }

  return (
    <div className="sp-dialog-body">
      {children}
      {error && <p className="sp-inline-error" role="alert">{error}</p>}
      <div className="sp-dialog-acts">
        <button type="button" className="sp-link" onClick={onClose}>
          取消
        </button>
        {confirm(submit)}
      </div>
    </div>
  )
}

export function SparkDryRunDialog({ open, selectedCount, resumeAfterCheck = false, busy, onConfirm, onClose }) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="模拟检查"
      closeIcon={<SparkIcon name="close" small />}
      className="spark-dialog"
    >
      {open && (
        <ConfirmStep
          onConfirm={onConfirm}
          onClose={onClose}
          confirm={(submit) => (
            <button type="button" className="sp-cta sp-cta--sm" disabled={Boolean(busy)} onClick={submit}>
              <span>{busy === 'dry_run' ? '正在启动…' : '开始检查'}</span>
              <span className="sp-arrow" aria-hidden="true">→</span>
            </button>
          )}
        >
          <p className="sp-dialog-prose">
            将检查已选的 <strong>{selectedCount}</strong> 位好友的聊天会话与输入框。期间不会发送任何消息，{resumeAfterCheck ? '检查通过后每日自动发送会自动恢复。' : '检查通过后即可开启每日计划或立即发送。'}
          </p>
        </ConfirmStep>
      )}
    </Dialog>
  )
}

export function SparkSendConfirmDialog({
  open,
  pendingSend,
  busy,
  error,
  onConfirm,
  onClose,
}) {
  const candidates = Array.isArray(pendingSend) ? pendingSend : []
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="确认立即发送"
      closeIcon={<SparkIcon name="close" small />}
      className="spark-dialog"
    >
      {open && (
        <div className="sp-dialog-body">
          {candidates.length > 0 ? (
            <>
              <p className="sp-dialog-prose">
                本次将向以下 {candidates.length} 位今日尚未投递的好友发送问候。今日已确认送达或待核对的对象不会重复发送。
              </p>
              <ul className="sp-candidate-list">
                {candidates.map((item) => (
                  <li key={`${item.name}-${item.channel}`}>
                    <strong>{item.name}</strong>
                    <span className="sp-subtle">{item.channel === 'creator' ? '首条消息通道' : '已有会话'}</span>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p className="sp-dialog-prose">当前没有待发送的好友。今日已确认送达或待核对的对象会自动跳过。</p>
          )}
          {error && <p className="sp-inline-error" role="alert">{error}</p>}
          <div className="sp-dialog-acts">
            <button type="button" className="sp-link" onClick={onClose}>
              返回
            </button>
            {candidates.length > 0 && (
              <button type="button" className="sp-cta sp-cta--sm" disabled={Boolean(busy)} onClick={onConfirm}>
                <span>{busy === 'send' ? '正在提交…' : '确认发送'}</span>
                <span className="sp-arrow" aria-hidden="true">→</span>
              </button>
            )}
          </div>
        </div>
      )}
    </Dialog>
  )
}

export function SparkUncertainDialog({ open, delivery, onClose, onScrollHistory }) {
  const named = delivery?.namedUncertainItems || []
  const taskLevel = delivery?.taskLevelUncertainJobsToday || []
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="待核对的投递"
      closeIcon={<SparkIcon name="close" small />}
      className="spark-dialog"
    >
      {open && (
        <div className="sp-dialog-body">
          {named.length > 0 && (
            <ol className="sp-receipt-stream">
              {named.map((item) => (
                <li className="sp-receipt-entry" key={`${item.jobId}-${item.name}`}>
                  <div className="sp-receipt-eyebrow">
                    <SparkDeliveryStamp result="unknown" />
                    {item.time && <time>{formatBeijingDateTime(item.time)}</time>}
                  </div>
                  <p className="sp-receipt-title">{item.name}</p>
                  <p className="sp-receipt-detail">{item.reason}</p>
                </li>
              ))}
            </ol>
          )}

          {taskLevel.length > 0 && (
            <ol className="sp-receipt-stream">
              {taskLevel.map((job) => (
                <li className="sp-receipt-entry" key={job.id}>
                  <div className="sp-receipt-eyebrow">
                    <SparkDeliveryStamp result="unknown" />
                    <time>{formatBeijingDateTime(job.finished_at || job.started_at || job.scheduled_at)}</time>
                  </div>
                  <p className="sp-receipt-title">发送任务中断</p>
                  <p className="sp-receipt-detail">
                    {job.result?.message || '任务在发送期间中断，请到手机抖音私信核对整条任务记录。'}
                  </p>
                </li>
              ))}
            </ol>
          )}

          <p className="sp-subtle">待核对的投递会保留当日占位，助手不会自动重发，请先在手机抖音确认私信记录。</p>

          <div className="sp-dialog-acts">
            <button type="button" className="sp-link" onClick={onClose}>
              关闭
            </button>
            <button
              type="button"
              className="sp-link sp-link--strong"
              onClick={() => {
                onClose()
                onScrollHistory()
              }}
            >
              前往执行记录 →
            </button>
          </div>
        </div>
      )}
    </Dialog>
  )
}

export function SparkUnbindDialog({ open, busy, onConfirm, onClose }) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="解绑抖音账号"
      closeIcon={<SparkIcon name="close" small />}
      className="spark-dialog"
    >
      {open && (
        <ConfirmStep
          onConfirm={onConfirm}
          onClose={onClose}
          confirm={(submit) => (
            <button type="button" className="sp-btn-hair sp-btn-hair--danger" disabled={Boolean(busy)} onClick={submit}>
              {busy === 'unbind' ? '正在解绑…' : '确认解绑'}
            </button>
          )}
        >
          <p className="sp-dialog-prose">
            解绑会停止当前账号的所有待执行任务，删除服务器保存的抖音登录态与好友名单。已发送的消息无法撤回。
          </p>
        </ConfirmStep>
      )}
    </Dialog>
  )
}
