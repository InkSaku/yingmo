import { useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { NavInk, ThemeToggle } from '../app/Shell.jsx'
import {
  beijingHour,
  BROKEN_SESSION_STATUSES,
  DELIVERY_LABELS,
  deriveRhythmDays,
  eveningWord,
  formatChineseLocalDay,
  formatNextRunDisplay,
  SESSION_STATUS_LABELS,
} from '../data/spark.js'
import { SparkCast } from './SparkCast.jsx'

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
  // 这颗按钮打开的是整个「账号设置」：抖音连接和映墨账号（含退出登录）都在里面，所以只写「账号」；
  // 抖音的连接状态由圆点和读屏名称交代，页面横幅与扉页另有完整说明。
  const nickname = bound ? data?.account_profile?.nickname : ''
  const douyinState = !data ? '连接状态读取中' : `${SESSION_STATUS_LABELS[data?.session_status] || (bound ? '已连接' : '未连接')}${nickname ? `（${nickname}）` : ''}`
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
            disabled={!data}
            aria-label={`账号设置：抖音${douyinState}`}
          >
            <span className="sp-dot" data-tone={dotTone} aria-hidden="true" />
            <span>账号</span>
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
      <NavInk />
    </header>
  )
}

const WORKING_TITLES = {
  send: '正在发送',
  dry_run: '正在检查',
  sync: '正在同步',
  harvest: '正在采集',
}

const WORKING_LEDES = {
  send: '一位一位地发，送达一位，就有一颗星星落进名单。',
  dry_run: '正在无消息检查好友会话，不会真的发出去。',
  sync: '正在拉取最近的私信联系人。',
  harvest: '正在采集好友的抖音号。',
}

const RHYTHM_WORDS = {
  done: '已送达',
  alert: '待核对或异常',
  pending: '今日待发',
  idle: '无发送记录',
}

// 续火花扉页（D-134）：左边一句话说清今晚的事，右边值班的角色（奶蛙或灭建国，D-140）按真实状态演出来。
export function SparkCover(props) {
  const { data, duty, onDutyChange, mascotRef, onLand, scanning, children } = props
  const bound = data?.bound
  const { mood, copy, plan } = bound ? boundCover(props) : { mood: 'welcome' }

  const section = useRef(null)
  const wasBound = useRef(bound)
  useEffect(() => {
    if (bound && wasBound.current === false && document.activeElement === document.body) {
      section.current?.querySelector('h1')?.focus({ preventScroll: true })
    }
    wasBound.current = bound
  }, [bound])

  // 绑定只换版面。保留同一个 SparkCast，换班途中和临时顶班都不断开。
  return (
    <>
      <section
        ref={section}
        className={bound ? 'sp-cover' : 'sp-welcome'}
        data-scanning={!bound && scanning ? 'true' : undefined}
        aria-labelledby="spark-title"
      >
        {copy}
        <SparkCast ref={mascotRef} duty={duty} onDutyChange={onDutyChange} mood={mood} onLand={onLand} />
        {data ? children : (
          <div className="sp-welcome-copy wait-skel" role="status">
            <h1 id="spark-title">续火花</h1>
            <p className="sp-welcome-intro">正在查看今天的安排…</p>
          </div>
        )}
      </section>
      {plan}
    </>
  )
}

function boundCover({
  data,
  delivery,
  autoRunIntent = null,
  activeJobs,
  contactsDirty,
  busy,
  canQueue,
  canDryRun,
  landingCount = 0,
  mascotRef,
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
  const resumeAfterCheck = Boolean(data.plan_resume_after_check)
  const planPaused = data.plan_state
    ? data.plan_state === 'paused'
    : (!autoOn && Boolean(data.account_profile?.plan_was_enabled))
  const workerOnline = Boolean(data.worker?.online)
  const broken = BROKEN_SESSION_STATUSES.has(data.session_status)
  const liveSchedule = autoOn && !broken && Boolean(data.validation_ready) && data.selected_count > 0
  const pendingSendCount = Array.isArray(data.pending_send) ? data.pending_send.length : 0
  const tally = delivery.tally
  const shownDelivered = Math.max(0, tally.delivered - landingCount)
  const landing = landingCount > 0
  const chineseDay = formatChineseLocalDay(data.local_day)
  const rhythm = deriveRhythmDays(data, delivery, { deliveredToday: shownDelivered })
  const jitter = Number(cfg.jitter_minutes ?? 30)
  const canScanNow = broken && workerOnline && data.credential_storage_ready

  // 完整保留 11 态业务状态机
  let primary
  if (broken) {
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
      // 保存前先讲清楚：检查期间暂停，通过后自动恢复（D-184）。
      note: autoOn
        ? '保存后要重新模拟检查，检查期间暂停每日自动发送，通过后自动恢复。'
        : '保存好友选择后可运行模拟检查。',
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
      note: '先在下方好友名册勾选接收人并保存。',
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
      note: resumeAfterCheck
        ? (workerOnline ? '无消息检查好友会话，通过后每日自动发送自动恢复。' : '后台恢复在线后可运行模拟检查，通过后自动恢复每日发送。')
        : (workerOnline ? '无消息检查好友会话，通过后即可开启每日计划。' : '后台恢复在线后可运行模拟检查。'),
    }
  } else if (!autoOn) {
    primary = {
      statusText: planPaused ? '自动已暂停' : '检查已通过',
      tone: planPaused ? 'muted' : 'ok',
      ctaLabel: busy === 'toggle-plan' ? '正在开启…' : (planPaused ? '恢复每日计划' : '开启每日计划'),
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
  } else if (landing) {
    primary = {
      statusText: '正在送达',
      tone: 'ink',
      ctaLabel: '查看执行记录',
      ctaDisabled: false,
      onPrimary: onScrollHistory,
      note: `已确认 ${shownDelivered} / ${tally.selected} 位，星星正在落进名单。`,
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

  // 值班角色的心情：出错 > 干活 / 飞星落定中 > 已续上（深夜睡着）> 暂停 > 等着
  // 标题、计数、七日刻度与角色动作共用 shownDelivered，等星星落定再一起切到「已续上」。
  const hour = beijingHour()
  const night = hour >= 22 || hour < 5
  const keptAll = tally.selected > 0 && shownDelivered === tally.selected && !tally.hasAnyUncertainToday
  const uncertainHold = tally.hasAnyUncertainToday && pendingSendCount === 0
  let mood = 'armed'
  if (broken || uncertainHold) mood = 'error'
  else if (activeJobs.length > 0 || landing) mood = 'working'
  else if (keptAll) mood = night ? 'night' : 'kept'
  else if (planPaused) mood = 'paused'

  const nextDisplay = formatNextRunDisplay(data.next_run_at, data.local_day, cfg.schedule_time)
  const nextWord = liveSchedule ? eveningWord(nextDisplay.dayWord, nextDisplay.clock) : ''
  const nextPhrase = liveSchedule ? `${nextWord}${nextWord ? ' ' : ''}${nextDisplay.clock}` : ''
  const jitterPhrase = jitter > 0 ? `，前后 ${jitter} 分钟内随机` : ''

  let titleText = primary.statusText
  let clockTitle = null
  let lede = primary.note || tally.note
  if (activeJobs.length > 0 && mood === 'working') {
    const kind = activeJobs[0].kind
    titleText = WORKING_TITLES[kind] || '正在处理'
    lede = workerOnline ? (WORKING_LEDES[kind] || primary.note) : primary.note
  } else if (landing && mood === 'working') {
    titleText = '正在送达'
    lede = `已确认 ${shownDelivered} / ${tally.selected} 位，星星正在落进名单。`
  } else if (mood === 'kept' || mood === 'night') {
    titleText = night ? '已续上，晚安' : `${hour >= 18 ? '今晚' : '今天'}已续上`
    lede = night
      ? `${tally.selected} 位好友今天都收到了。他先睡了${nextPhrase ? `，${nextPhrase} 再叫他` : ''}。`
      : `${tally.selected} 位好友都确认送达了。${nextPhrase ? `${nextPhrase} 继续。` : ''}`
  } else if (liveSchedule && !contactsDirty && !uncertainHold && pendingSendCount > 0) {
    clockTitle = { word: nextWord, clock: nextDisplay.clock }
    lede = primary.note || (shownDelivered > 0
      ? `已送达 ${shownDelivered} 位，剩下 ${pendingSendCount} 位到点再发${jitterPhrase}。`
      : `替你给 ${pendingSendCount} 位好友续上火花${jitter > 0 ? `${jitterPhrase}送出` : ''}。`)
  }
  // 大标题本身就是状态时，眉行不再重复；只有标题是发送时刻时才补一句状态。
  const showStatus = Boolean(clockTitle)

  // 按钮暗示：要真发出去时他会紧张，重新连接时他会期待。
  function cueFor(handler) {
    if (handler === onOpenSendConfirm) return 'nervous'
    if (broken && handler === onOpenScan) return 'hopeful'
    return null
  }
  function cueProps(handler) {
    const kind = cueFor(handler)
    if (!kind) return { onClick: handler }
    const on = (event) => mascotRef?.current?.cue(kind, event.currentTarget)
    const off = () => mascotRef?.current?.cue(null)
    return {
      onPointerEnter: on,
      onPointerLeave: off,
      onFocus: on,
      onBlur: off,
      onClick: () => {
        mascotRef?.current?.cue(null, null, { quiet: true })
        handler()
      },
    }
  }

  // 开关点下去立刻换位（D-183）；提交途中不再变灰，重复点按在这里挡掉，等服务端回话。
  const toggling = busy === 'toggle-plan'
  const switchOn = autoRunIntent ?? autoOn
  const canToggleAuto = !broken && (!busy || toggling) && (autoOn || (data.validation_ready && hasSavedConfig && data.selected_count > 0 && !contactsDirty))

  return {
    mood,
    copy: (
      <div className="sp-cover-copy">
        <p className="sp-cover-eyebrow">
          {chineseDay && <time dateTime={data.local_day}>{chineseDay}</time>}
          {showStatus && <SparkStatusDot label={primary.statusText} tone={primary.tone} plain />}
        </p>

        {clockTitle ? (
          <h1 id="spark-title" tabIndex={-1} className="sp-cover-title" data-kind="clock">
            {clockTitle.word && <span>{clockTitle.word}</span>}
            <span className="sp-cover-clock" data-spark-clock="">{clockTitle.clock}</span>
            <span className="sr-only">续火花</span>
          </h1>
        ) : (
          <h1 id="spark-title" tabIndex={-1} className="sp-cover-title" data-kind="text">
            <span>{titleText}</span>
            <span className="sr-only"> · 续火花</span>
          </h1>
        )}

        {lede && <p className="sp-cover-lede">{lede}</p>}

        <div className="sp-cover-acts">
          <button
            type="button"
            className="sp-cta sp-cta--lg"
            disabled={primary.ctaDisabled}
            {...cueProps(primary.onPrimary)}
          >
            <span>{primary.ctaLabel}</span>
            <span className="sp-arrow" aria-hidden="true">→</span>
          </button>

          {secondary && (
            <button
              type="button"
              className="sp-link"
              disabled={secondary.disabled}
              {...cueProps(secondary.onClick)}
            >
              {secondary.label}
            </button>
          )}
        </div>

        <div className="sp-cover-readings">
          <div className="sp-cover-reading">
            <p className="sp-cover-tally">
              <span className="sp-cover-tally-num" key={shownDelivered} data-spark-tally="">{shownDelivered}</span>
              <span className="sp-cover-tally-of" aria-hidden="true">/</span>
              <span className="sp-cover-tally-total">{tally.selected}</span>
            </p>
            <p className="sp-cover-label">今日确认送达</p>
          </div>

          <div className="sp-cover-reading">
            <ol className="sp-week" aria-label="近七日送达">
              {rhythm.days.map((day) => (
                <li
                  key={day.iso || day.label}
                  data-state={day.state}
                  data-today={day.isToday || undefined}
                  title={`${day.iso} ${RHYTHM_WORDS[day.state] || ''}`}
                >
                  <span className="sp-week-bar" aria-hidden="true" />
                  <span className="sp-week-day" aria-hidden="true">{day.label}</span>
                  <span className="sr-only">{`${day.isToday ? '今天' : day.iso}：${RHYTHM_WORDS[day.state] || ''}`}</span>
                </li>
              ))}
            </ol>
            <p className="sp-cover-label">
              近七日
              {rhythm.longest > 0 && (
                <>
                  {' · 最长连续 '}
                  <em>{rhythm.longest}</em>
                  {' 天'}
                </>
              )}
            </p>
          </div>
        </div>
      </div>
    ),
    plan: (
      <div className="sp-plan-line">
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

        <div className="sp-plan-side">
          <p className="sp-plan-time">
            <span className="sp-plan-time-label">发送时间</span>
            <em>{cfg.schedule_time || '21:00'}</em>
            {jitter > 0 && <span className="sp-plan-time-jitter">±{jitter} 分</span>}
          </p>
          <div className="sp-plan-auto">
            <span className="sp-plan-auto-label">每日自动发送</span>
            <button
              type="button"
              role="switch"
              className="sp-switch"
              aria-checked={switchOn}
              aria-label="每日自动发送"
              aria-busy={toggling || undefined}
              disabled={!canToggleAuto}
              onClick={() => { if (!toggling) onToggleAutoRun(!autoOn) }}
              title={
                !canToggleAuto && !autoOn
                  ? (resumeAfterCheck ? '模拟检查通过后自动恢复' : '需先选好友、保存计划并通过模拟检查后方可开启')
                  : autoOn ? '点击暂停每日自动发送' : '点击开启每日自动发送'
              }
            >
              <span className="sp-switch-thumb" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    ),
  }
}
