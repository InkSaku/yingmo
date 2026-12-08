import { Link } from 'react-router-dom'
import { ThemeToggle } from '../app/Shell.jsx'
import {
  BROKEN_SESSION_STATUSES,
  DELIVERY_LABELS,
  deriveRhythmDays,
  formatChineseLocalDay,
  formatNextRunDisplay,
  SESSION_STATUS_LABELS,
} from '../data/spark.js'
import { SparkArt } from './SparkArt.jsx'
import { sparkArmedArt, sparkBrokenArt, sparkKeptArt } from './sparkArt/index.js'

export function SparkStatusDot({ label, tone = 'ink', plain = false }) {
  return (
    <span className={`sp-status${plain ? ' is-plain' : ''}`} data-tone={tone}>
      <span className="sp-dot" aria-hidden="true" />
      <span>{label}</span>
    </span>
  )
}

export function SparkDeliveryStamp({ result, pendingLabel = DELIVERY_LABELS.pending }) {
  const tone = result === 'delivered' ? 'ok' : result === 'unknown' ? 'warn' : 'muted'
  if (result === 'pending') {
    return <span className="sp-delivery-word" data-tone="muted">{pendingLabel}</span>
  }
  const text = DELIVERY_LABELS[result] || DELIVERY_LABELS.pending
  return (
    <span className="sp-delivery-word" data-tone={tone}>
      <span className="sp-dot" aria-hidden="true" />
      <span>{text}</span>
    </span>
  )
}

export function SparkHeader({
  data,
  unreadCount,
  onOpenReceipts,
  onOpenAccount,
}) {
  const bound = Boolean(data?.bound)
  const broken = BROKEN_SESSION_STATUSES.has(data?.session_status)
  const accountLabel = bound
    ? (data?.account_profile?.nickname || '抖音账号')
    : (SESSION_STATUS_LABELS[data?.session_status] || '未连接')
  const dotTone = bound && !broken && data?.session_status === 'ready'
    ? 'ok'
    : broken
      ? 'danger'
      : 'muted'

  return (
    <header className="sp-header">
      <div className="sp-header-inner">
        <div className="sp-brand-group">
          <Link className="sp-brand" to="/" aria-label="映墨首页">
            <span className="sp-brand-mark" aria-hidden="true" />
            <span className="sp-brand-cn">映墨</span>
            <span className="sp-brand-en">Yingmo.</span>
          </Link>
          <span className="sp-brand-sep" aria-hidden="true">/</span>
          <span className="sp-brand-sub">续火花</span>
        </div>

        <nav className="sp-hdr-nav" aria-label="续火花工具栏">
          <button
            type="button"
            className="sp-hdr-link sp-hdr-account"
            onClick={onOpenAccount}
            aria-label={`抖音账号：${accountLabel}`}
          >
            <span className="sp-dot" data-tone={dotTone} aria-hidden="true" />
            <span className="sp-hdr-account-name">{accountLabel}</span>
          </button>

          <button
            type="button"
            className="sp-hdr-link"
            onClick={onOpenReceipts}
            aria-label={unreadCount > 0 ? `发送回执，${unreadCount} 条未读` : '发送回执'}
          >
            <span>回执</span>
            {unreadCount > 0 && (
              <sup className="sp-hdr-sup" aria-hidden="true">
                {unreadCount > 99 ? '99+' : unreadCount}
              </sup>
            )}
          </button>

          <span className="sp-hdr-pipe sp-hide-sm" aria-hidden="true" />

          <Link className="sp-hdr-link sp-hide-sm" to="/posts">
            <span>返回博客</span>
            <span className="sp-hdr-arrow" aria-hidden="true">↗</span>
          </Link>

          <ThemeToggle className="sp-hdr-theme" iconVariant="editorial" />
        </nav>
      </div>
    </header>
  )
}

export function SparkRail({
  data,
  delivery,
  activeJobs,
  contactsDirty,
  busy,
  canQueue,
  canDryRun,
  onSaveSelection,
  onToggleAutoRun,
  onOpenPlanEditor,
  onOpenScan,
  onOpenAccount,
  onOpenDryRun,
  onOpenSendConfirm,
  onOpenUncertain,
  onFocusFriends,
  onScrollHistory,
}) {
  const cfg = data.config || {}
  const messages = Array.isArray(cfg.messages) ? cfg.messages : []
  const hasSavedConfig = Boolean(cfg.schedule_time && messages.length > 0)
  const autoOn = Boolean(cfg.auto_run_enabled)
  const workerOnline = Boolean(data.worker?.online)
  const broken = BROKEN_SESSION_STATUSES.has(data.session_status)
  const liveSchedule = autoOn && !broken && Boolean(data.validation_ready) && data.selected_count > 0
  const pendingSendCount = Array.isArray(data.pending_send) ? data.pending_send.length : 0
  const tally = delivery.tally
  const chineseDay = formatChineseLocalDay(data.local_day)
  const rhythm = deriveRhythmDays(data, delivery)

  const subtitleText = tally.note || '在右侧名册勾选好友后即可安排计划'

  // 完整保留 11 态业务状态机
  let primary
  if (broken) {
    const canScanNow = workerOnline && data.credential_storage_ready
    primary = {
      statusText: SESSION_STATUS_LABELS[data.session_status] || '登录已失效',
      tone: 'danger',
      ctaLabel: canScanNow ? '重新连接抖音' : '打开账号设置',
      ctaDisabled: Boolean(busy),
      onPrimary: canScanNow ? onOpenScan : onOpenAccount,
      note: '重新扫码并通过模拟检查后可恢复每日计划。',
    }
  } else if (contactsDirty) {
    primary = {
      statusText: '好友选择待保存',
      tone: 'ink',
      ctaLabel: busy === 'contacts' ? '正在保存…' : '保存好友选择',
      ctaDisabled: Boolean(busy),
      onPrimary: onSaveSelection,
      note: '保存好友选择后可运行模拟检查。',
    }
  } else if (activeJobs.length > 0) {
    const topJob = activeJobs[0]
    const labels = {
      dry_run: ['检查中', '查看检查进度'],
      sync: ['同步中', '查看同步进度'],
      harvest: ['采集中', '查看采集进度'],
      send: ['发送中', '查看发送进度'],
    }
    const [statusText, ctaLabel] = labels[topJob.kind] || ['任务进行中', '查看任务进度']
    primary = {
      statusText,
      tone: 'ink',
      ctaLabel,
      ctaDisabled: false,
      onPrimary: onScrollHistory,
      note: workerOnline ? '执行记录会自动刷新，无需重复提交。' : '后台暂未连接，恢复后将继续处理。',
    }
  } else if (data.selected_count === 0) {
    primary = {
      statusText: '待选好友',
      tone: 'ink',
      ctaLabel: '选择好友',
      ctaDisabled: false,
      onPrimary: onFocusFriends,
      note: '先在右侧好友名册勾选接收人并保存。',
    }
  } else if (!hasSavedConfig) {
    primary = {
      statusText: '待设置计划',
      tone: 'ink',
      ctaLabel: '设置发送计划',
      ctaDisabled: Boolean(busy),
      onPrimary: onOpenPlanEditor,
      note: '确认每日时间与问候模板并保存。',
    }
  } else if (!data.validation_ready) {
    primary = {
      statusText: '待模拟检查',
      tone: 'warn',
      ctaLabel: busy === 'dry_run' ? '正在提交…' : '模拟检查',
      ctaDisabled: !canQueue || !workerOnline,
      onPrimary: onOpenDryRun,
      note: workerOnline ? '无消息检查好友会话，通过后即可开启每日计划。' : '后台恢复在线后可运行模拟检查。',
    }
  } else if (!autoOn) {
    const wasEnabled = Boolean(data.account_profile?.plan_was_enabled)
    primary = {
      statusText: wasEnabled ? '自动已暂停' : '检查已通过',
      tone: wasEnabled ? 'muted' : 'ok',
      ctaLabel: busy === 'toggle-plan' ? '正在开启…' : (wasEnabled ? '恢复每日计划' : '开启每日计划'),
      ctaDisabled: Boolean(busy),
      onPrimary: () => onToggleAutoRun(true),
      note: '开启后每天按计划时间自动发送。',
    }
  } else if (tally.hasAnyUncertainToday && pendingSendCount === 0) {
    primary = {
      statusText: '有待核对投递',
      tone: 'warn',
      ctaLabel: '查看待核对',
      ctaDisabled: false,
      onPrimary: onOpenUncertain,
      note: '待核对的投递保留当日记录，不会重复发送。',
    }
  } else if (pendingSendCount > 0) {
    primary = {
      statusText: '每日已开启',
      tone: 'ok',
      ctaLabel: busy === 'send' ? '正在提交…' : '立即发送',
      ctaDisabled: !canQueue || !workerOnline,
      onPrimary: onOpenSendConfirm,
      note: tally.hasAnyUncertainToday
        ? '今日另有待核对投递，本次仅发给未投递的好友。'
        : '',
    }
  } else {
    primary = {
      statusText: '今日已送达',
      tone: 'ok',
      ctaLabel: '查看执行记录',
      ctaDisabled: false,
      onPrimary: onScrollHistory,
      note: '',
    }
  }

  // 上下文辅助第二动作（安静无框底线文字）
  const canSecondarySend = !broken && !contactsDirty && data.validation_ready && !autoOn && pendingSendCount > 0 && canQueue && workerOnline
  let secondary = null
  if (broken && tally.hasAnyUncertainToday) {
    secondary = { label: '查看待核对', onClick: onOpenUncertain, disabled: false }
  } else if (canSecondarySend) {
    secondary = { label: '立即发送', onClick: onOpenSendConfirm, disabled: Boolean(busy) }
  } else if (canDryRun && primary.onPrimary !== onOpenDryRun) {
    secondary = { label: '模拟检查', onClick: onOpenDryRun, disabled: !workerOnline || Boolean(busy) }
  } else if (activeJobs.length > 0 || broken) {
    secondary = { label: '编辑计划', onClick: onOpenPlanEditor, disabled: Boolean(busy) }
  }

  let heroArt = sparkArmedArt
  let heroAlive = false
  if (broken || (tally.hasAnyUncertainToday && pendingSendCount === 0)) {
    heroArt = sparkBrokenArt
  } else if (activeJobs.length > 0) {
    heroArt = sparkArmedArt
    heroAlive = true
  } else if (tally.selected > 0 && tally.delivered === tally.selected && !tally.hasAnyUncertainToday) {
    heroArt = sparkKeptArt
  }

  const nextDisplay = liveSchedule
    ? formatNextRunDisplay(data.next_run_at, data.local_day, cfg.schedule_time)
    : { dayWord: autoOn ? '' : '每日', clock: cfg.schedule_time || '21:00' }

  const jitter = Number(cfg.jitter_minutes ?? 30)
  const canToggleAuto = !broken && !busy && (autoOn || (data.validation_ready && hasSavedConfig && data.selected_count > 0 && !contactsDirty))

  const nextCaption = liveSchedule
    ? `${nextDisplay.dayWord ? `${nextDisplay.dayWord}发送` : '下次发送'}${jitter > 0 ? ` · ±${jitter}分` : ''}`
    : broken
      ? '计划已暂停'
      : autoOn
        ? '满足条件后恢复'
        : '自动发送未开'

  return (
    <aside className="sp-rail" aria-labelledby="spark-title">
      <div className="sp-rail-art-wrap">
        <SparkArt art={heroArt} className="sp-rail-art" alive={heroAlive} />
      </div>

      <p className="sp-rail-eyebrow">
        {chineseDay && <time dateTime={data.local_day}>{chineseDay}</time>}
        <SparkStatusDot label={primary.statusText} tone={primary.tone} plain />
      </p>

      <h1 id="spark-title" className="sp-rail-title">续火花</h1>
      <p className="sp-rail-sub">{subtitleText}</p>

      <div className="sp-rail-readings" aria-label="今日送达与下次计划">
        <div className="sp-reading">
          <div className="sp-reading-num">
            <span>{tally.delivered}</span>
            <span className="sp-reading-slash" aria-hidden="true">/</span>
            <span className="sp-reading-total">{tally.selected}</span>
          </div>
          <span className="sp-reading-label">今日确认送达</span>
        </div>

        <div className="sp-reading">
          <div className="sp-reading-num">
            <span>{nextDisplay.clock}</span>
          </div>
          <span className="sp-reading-label">{nextCaption}</span>
        </div>
      </div>

      <div className="sp-rail-actions">
        <button
          type="button"
          className="sp-cta"
          disabled={primary.ctaDisabled}
          onClick={primary.onPrimary}
        >
          <span>{primary.ctaLabel}</span>
          <span className="sp-arrow" aria-hidden="true">→</span>
        </button>

        {secondary && (
          <button
            type="button"
            className="sp-link"
            disabled={secondary.disabled}
            onClick={secondary.onClick}
          >
            {secondary.label}
          </button>
        )}
      </div>

      {primary.note && <p className="sp-rail-note">{primary.note}</p>}

      <div className="sp-rail-plan">
        <button
          type="button"
          className="sp-greeting-slip"
          disabled={Boolean(busy)}
          onClick={onOpenPlanEditor}
          aria-label="编辑每日发送时间与问候模板"
        >
          <span className="sp-greeting-head">
            <span>问候模板{messages.length > 1 ? ` · 共 ${messages.length} 条` : ''}</span>
            <span className="sp-greeting-edit">编辑 →</span>
          </span>
          <span className="sp-greeting-quote">
            {messages[0] ? `「${messages[0]}」` : '尚未填写问候语'}
          </span>
        </button>

        <div className="sp-rail-auto">
          <span className="sp-rail-auto-label">每日自动发送</span>
          <button
            type="button"
            role="switch"
            className="sp-switch"
            aria-checked={autoOn}
            aria-label="每日自动发送"
            disabled={!canToggleAuto}
            onClick={() => onToggleAutoRun(!autoOn)}
            title={
              !canToggleAuto && !autoOn
                ? '需先选好友、保存计划并通过模拟检查后方可开启'
                : autoOn ? '点击暂停每日自动发送' : '点击开启每日自动发送'
            }
          >
            <span className="sp-switch-thumb" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="sp-ruler" aria-label="近七日送达火印">
        <div className="sp-ruler-head">
          <span>近七日火印</span>
          {rhythm.longest > 0 && (
            <span className="sp-ruler-streak">
              最长连续 <em>{rhythm.longest}</em> 天
            </span>
          )}
        </div>
        <div className="sp-ruler-track">
          {rhythm.days.map((day) => (
            <span
              className="sp-ruler-day"
              data-state={day.state}
              data-today={day.isToday || undefined}
              key={day.iso || day.label}
              title={
                day.state === 'done'
                  ? `${day.iso} 已送达`
                  : day.state === 'alert'
                    ? `${day.iso} 待核对或异常`
                    : day.isToday
                      ? `${day.iso} 今日待发`
                      : `${day.iso} 无发送记录`
              }
            >
              <i className="sp-ruler-dot" aria-hidden="true" />
              <span>{day.label}</span>
            </span>
          ))}
        </div>
      </div>
    </aside>
  )
}
