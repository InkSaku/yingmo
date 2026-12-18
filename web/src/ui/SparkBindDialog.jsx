import { useEffect, useRef, useState } from 'react'
import { LIVE_LOGIN_STATUSES, LOGIN_SESSION_LABELS } from '../data/spark.js'
import { useSparkQrImage, useSparkVerification } from '../data/useSparkLoginMedia.js'
import { Dialog } from './ExtraControls.jsx'
import { SparkStatusDot } from './SparkChrome.jsx'
import { SparkIcon } from './SparkIcons.jsx'

const VERIFY_KEYS = [
  ['Tab', '切换输入框'],
  ['Backspace', '删除一位'],
  ['Enter', '确认'],
  ['Escape', '返回'],
]

function SparkVerificationPanel({ sessionId, active }) {
  const { screen, error, sending, sendAction, setPointerActive } = useSparkVerification(sessionId, active)
  const [digits, setDigits] = useState('')
  const [enlarged, setEnlarged] = useState(false)
  const pointerStartRef = useRef(null)

  function toViewportCoords(event) {
    const rect = event.currentTarget.getBoundingClientRect()
    const x = Math.min(1365, Math.max(0, Math.round(((event.clientX - rect.left) * 1366) / rect.width)))
    const y = Math.min(799, Math.max(0, Math.round(((event.clientY - rect.top) * 800) / rect.height)))
    return { x, y }
  }

  function handlePointerDown(event) {
    if (!screen || screen.pending || sending || event.button !== 0) return
    event.preventDefault()
    pointerStartRef.current = toViewportCoords(event)
    setPointerActive(true)
    event.currentTarget.setPointerCapture?.(event.pointerId)
  }

  function handlePointerUp(event) {
    if (!pointerStartRef.current) return
    const start = pointerStartRef.current
    pointerStartRef.current = null
    setPointerActive(false)
    const end = toViewportCoords(event)
    const isDrag = Math.hypot(start.x - end.x, start.y - end.y) > 10
    void sendAction(isDrag ? { type: 'drag', x: start.x, y: start.y, end_x: end.x, end_y: end.y } : { type: 'click', x: end.x, y: end.y })
  }

  function handlePointerCancel() {
    pointerStartRef.current = null
    setPointerActive(false)
  }

  async function handleSubmitDigits(event) {
    event.preventDefault()
    if (!digits) return
    const result = await sendAction({ type: 'text', text: digits })
    if (result.ok) setDigits('')
  }

  const controlsDisabled = !screen || screen.pending || sending

  return (
    <section className="sp-verify" aria-label="抖音官方二次验证画面">
      <div className="sp-verify-head">
        <SparkStatusDot label={screen?.pending || sending ? '正在应用操作…' : '官方画面 · 自动刷新'} tone="ink" plain />
        <button
          type="button"
          className="sp-link"
          onClick={() => setEnlarged((prev) => !prev)}
        >
          {enlarged ? '还原尺寸' : '放大画面'}
        </button>
      </div>

      <p className="sp-subtle">
        直接点击或拖拽下方官方页面完成验证。若需要输入验证码或手机号，先点中页面里的输入框再填入数字。
      </p>

      <div className={`sp-verify-screen${enlarged ? ' is-enlarged' : ''}`}>
        {screen ? (
          <img
            src={screen.url}
            alt="抖音官方登录验证实时画面"
            width="1366"
            height="800"
            draggable={false}
            onPointerDown={handlePointerDown}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerCancel}
          />
        ) : (
          <div className="sp-verify-placeholder sp-scan-frame" role="status">
            <span>{error ? '正在重试…' : '正在读取官方登录画面…'}</span>
          </div>
        )}
      </div>

      <form className="sp-verify-form" onSubmit={handleSubmitDigits}>
        <label className="sp-field sp-verify-input">
          <span className="sp-field-label">验证码或手机号（仅数字）</span>
          <input
            type="password"
            data-serif-no-value=""
            inputMode="numeric"
            autoComplete="off"
            maxLength={20}
            value={digits}
            placeholder="仅当官方页面要求时填写"
            onChange={(event) => setDigits(event.target.value.replace(/[^0-9]/g, ''))}
          />
        </label>
        <button type="submit" className="sp-btn-hair" disabled={controlsDisabled || !digits}>
          填入数字
        </button>
      </form>

      <div className="sp-verify-keys">
        {VERIFY_KEYS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            className="sp-btn-hair sp-btn-hair--sm"
            disabled={controlsDisabled}
            onClick={() => { void sendAction({ type: 'key', key }) }}
          >
            {label}
          </button>
        ))}
        <button
          type="button"
          className="sp-btn-hair sp-btn-hair--sm"
          disabled={controlsDisabled}
          onClick={() => { void sendAction({ type: 'scroll', delta: -500 }) }}
        >
          上滚
        </button>
        <button
          type="button"
          className="sp-btn-hair sp-btn-hair--sm"
          disabled={controlsDisabled}
          onClick={() => { void sendAction({ type: 'scroll', delta: 500 }) }}
        >
          下滚
        </button>
      </div>

      {error && <p className="sp-inline-error" role="alert">{error}</p>}
    </section>
  )
}

// 首次扫码在值班桌下展开。官方验证需要宽画面，和已绑定账号重连一样用弹窗。
function InlineBinding({ title, onClose, canResume, children }) {
  const heading = useRef(null)
  useEffect(() => {
    if (document.activeElement === document.body || heading.current?.parentElement.contains(document.activeElement)) {
      heading.current?.focus({ preventScroll: true })
    }
  }, [title])
  useEffect(() => {
    const hide = (event) => {
      if (event.key === 'Escape' && !event.defaultPrevented) onClose()
    }
    document.addEventListener('keydown', hide)
    return () => document.removeEventListener('keydown', hide)
  }, [onClose])

  return (
    <div className="sp-inline-bind">
      <h1 id="spark-title" tabIndex={-1} ref={heading} aria-live="polite">{title}</h1>
      {children}
      {canResume && (
        <button type="button" className="sp-link sp-bind-back" onClick={onClose}>稍后继续</button>
      )}
    </div>
  )
}

export function SparkBindDialog({
  duty,
  data,
  busy,
  onClose,
  onStartNew,
  onConfirm,
  onCancelSession,
}) {
  const [confirmError, setConfirmError] = useState('')
  const [cancelError, setCancelError] = useState('')
  const session = data?.login_session || null
  const qr = useSparkQrImage(session, busy !== 'login')

  const status = session?.status || ''
  const isLive = Boolean(session && LIVE_LOGIN_STATUSES.has(status))
  const starting = !session || busy === 'login'
  const awaiting = !starting && status === 'awaiting_confirmation'
  const verifyingPreview = !starting && status === 'verifying' && Boolean(session?.has_verification_preview)
  const detected = session?.detected_account || {}

  const inline = !data.bound && !verifyingPreview
  const giant = duty === 'giant'
  let title = '扫码连接抖音'
  if (verifyingPreview) title = '继续完成抖音验证'
  else if (awaiting) title = inline ? (giant ? '是你吧？' : '这是你吗？') : '确认连接账号'
  else if (inline && !starting && status === 'waiting_scan') title = giant ? '手机拿好。' : '等你扫码啦。'

  async function handleConfirm() {
    if (!session?.id) return
    setConfirmError('')
    const result = await onConfirm(session.id)
    if (result.ok) onClose()
    else setConfirmError(result.error || '确认失败，请重新扫码。')
  }

  async function handleCancel() {
    if (session?.id && isLive) {
      setCancelError('')
      const result = await onCancelSession(session.id)
      if (!result.ok) {
        setCancelError(result.error)
        return
      }
    }
    onClose()
  }

  const canRestart = !busy && data.worker?.online && data.credential_storage_ready
  const scanLabel = starting ? '正在申请二维码' : status === 'queued' ? '排队中'
    : status === 'preparing' ? '正在打开登录页' : qr.error ? '二维码读取失败'
      : qr.url ? '等待扫码' : '正在读取二维码'
  const body = (
    <div className="sp-dialog-body">
      {awaiting ? (
        <>
          <div className="sp-account-block">
            <div className="sp-account-head">
              <strong>{detected.nickname || '已登录的抖音账号'}</strong>
            </div>
            {detected.short_id && <p className="sp-subtle">抖音号：{detected.short_id}</p>}
            <p className="sp-dialog-prose">
              {detected.same_account
                ? '识别为原抖音账号，将保留现有好友选择、发送时间与问候模板。确认后会自动同步好友，模拟检查通过即可恢复计划。'
                : data?.bound
                  ? '将更换为新的抖音账号，原有待执行任务会被取消，旧好友选择会清空；每日发送保持关闭。'
                  : '请确认这是手机抖音当前登录的账号。确认后会自动同步好友，每日发送保持关闭。'}
            </p>
            {!session.identity_known && (
              <p className="sp-subtle">
                未能读取到完整身份标识，请确认手机抖音当前登录的是你本人使用的账号。
              </p>
            )}
          </div>

          {confirmError && <p className="sp-inline-error" role="alert">{confirmError}</p>}

          <div className="sp-dialog-acts">
            <button
              type="button"
              className="sp-link"
              disabled={!canRestart}
              onClick={() => {
                setConfirmError('')
                void onStartNew()
              }}
            >
              重新扫码
            </button>
            <button
              type="button"
              className="sp-cta sp-cta--sm"
              disabled={Boolean(busy)}
              onClick={handleConfirm}
            >
              <span>{busy === 'confirm-login' ? '正在确认…' : '确认连接'}</span>
              <span className="sp-arrow" aria-hidden="true">→</span>
            </button>
          </div>
        </>
      ) : verifyingPreview ? (
        <>
          <SparkVerificationPanel key={session.id} sessionId={session.id} active={verifyingPreview} />
          {cancelError && <p className="sp-inline-error" role="alert">{cancelError}</p>}
          <div className="sp-dialog-acts">
            <button
              type="button"
              className="sp-link"
              disabled={Boolean(busy)}
              onClick={handleCancel}
            >
              取消连接
            </button>
            <button
              type="button"
              className="sp-btn-hair"
              disabled={!canRestart}
              onClick={() => { void onStartNew() }}
            >
              重新获取二维码
            </button>
          </div>
        </>
      ) : starting || ['queued', 'preparing', 'waiting_scan'].includes(status) ? (
        <>
          <div className="sp-scan-layout">
            <figure className="sp-scan-figure">
              {qr.url ? (
                <img src={qr.url} alt="抖音登录二维码" width="184" height="184" />
              ) : (
                <div className="sp-qr-placeholder sp-scan-frame" data-failed={Boolean(qr.error) || undefined} aria-hidden="true" />
              )}
              <figcaption>抖音官方二维码</figcaption>
            </figure>
            <div className="sp-scan-copy">
              <div role="status"><SparkStatusDot label={scanLabel} tone={qr.error ? 'danger' : 'ink'} plain /></div>
              <p>{(!starting && (session.reason || LOGIN_SESSION_LABELS[status])) || LOGIN_SESSION_LABELS.waiting_scan}</p>
              {!data.worker?.online && <p className="sp-inline-error">后台服务暂未连接，请稍后再扫。</p>}
              {qr.error && <p className="sp-inline-error" role="alert">{qr.error}</p>}
            </div>
          </div>
          <p className="sp-subtle">
            扫码后请核对账号。如用手机访问，可在电脑打开本页扫码。
          </p>
          {cancelError && <p className="sp-inline-error" role="alert">{cancelError}</p>}
          <div className="sp-dialog-acts">
            <button
              type="button"
              className="sp-link"
              disabled={Boolean(busy)}
              onClick={handleCancel}
            >
              取消连接
            </button>
            <button
              type="button"
              className="sp-btn-hair"
              disabled={!canRestart}
              onClick={() => { void onStartNew() }}
            >
              刷新二维码
            </button>
          </div>
        </>
      ) : isLive ? (
        <>
          <div className="sp-scan-waiting" role="status">
            <SparkStatusDot
              label="等待登录同步"
              tone="ink"
              plain
            />
            <p className="sp-dialog-prose">{session.reason || LOGIN_SESSION_LABELS[status] || '正在连接抖音…'}</p>
            {!data?.worker?.online && (
              <p className="sp-inline-error">后台服务暂未连接，恢复后会从这一步接着往下走。</p>
            )}
          </div>
          {cancelError && <p className="sp-inline-error" role="alert">{cancelError}</p>}
          <div className="sp-dialog-acts">
            <button
              type="button"
              className="sp-link"
              disabled={Boolean(busy)}
              onClick={handleCancel}
            >
              取消连接
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="sp-scan-waiting">
            <SparkStatusDot
              label={status === 'expired' ? '二维码已过期' : status === 'blocked' ? '需要验证' : '连接未完成'}
              tone="danger"
              plain
            />
            <p className="sp-dialog-prose">{session.reason || LOGIN_SESSION_LABELS[status] || '本次连接已结束，请重新扫码。'}</p>
          </div>
          <div className="sp-dialog-acts">
            <button type="button" className="sp-link" onClick={onClose}>
              关闭
            </button>
            <button
              type="button"
              className="sp-cta sp-cta--sm"
              disabled={!canRestart}
              onClick={() => { void onStartNew() }}
            >
              <span>重新扫码</span>
              <span className="sp-arrow" aria-hidden="true">→</span>
            </button>
          </div>
        </>
      )}
    </div>
  )

  if (inline) {
    return (
      <InlineBinding title={title} onClose={onClose} canResume={!session || isLive || busy === 'login'}>
        {body}
      </InlineBinding>
    )
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={title}
      closeIcon={<SparkIcon name="close" small />}
      className={`spark-dialog spark-scan-modal${verifyingPreview ? ' spark-verify-modal' : ''}`}
    >
      {body}
    </Dialog>
  )
}
