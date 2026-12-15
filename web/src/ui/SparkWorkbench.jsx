import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ACTIVE_JOB_STATUSES,
  arrangeFriends,
  BROKEN_SESSION_STATUSES,
  cleanEventReason,
  daysBetween,
  DELIVERY_LABELS,
  DRY_RUN_EVENT_LABELS,
  formatBeijingClock,
  formatJobDuration,
  formatJobEyebrow,
  isPlaceholderName,
  jobDisplayTitle,
  jobRecovery,
  jobSummaryText,
  LIVE_LOGIN_STATUSES,
  SEND_EVENT_LABELS,
} from '../data/spark.js'
import { SparkIcon } from './SparkIcons.jsx'
import { SPARK_STAR_URL } from './SparkMascot.jsx'
import { SparkActiveTaskCard, SparkSettledTaskCard } from './SparkTaskProgress.jsx'

export function SparkAttentionBar({
  data,
  delivery,
  busy,
  onRefresh,
  onOpenScan,
  onOpenAccount,
  onOpenUncertain,
}) {
  const [checking, setChecking] = useState(false)
  const items = []
  const workerOnline = Boolean(data.worker?.online)

  async function recheck() {
    if (checking) return
    setChecking(true)
    try {
      await onRefresh()
    } finally {
      setChecking(false)
    }
  }
  const liveLogin = Boolean(data.login_session && LIVE_LOGIN_STATUSES.has(data.login_session.status))

  if (!data.credential_storage_ready) {
    items.push({
      key: 'crypto',
      tone: 'danger',
      title: '暂时不能保存登录信息',
      body: '续火花还不能加密保存抖音登录信息，扫码要等它恢复；好友选择与计划仍可先保存。',
      actionLabel: onRefresh ? (checking ? '检测中…' : '重新检测') : '',
      onAction: onRefresh ? recheck : null,
      actionDisabled: Boolean(busy),
      actionBusy: checking,
    })
  }

  if (!workerOnline) {
    items.push({
      key: 'worker',
      tone: 'warn',
      title: '后台服务暂未连接',
      body: '扫码、同步好友与发送要等后台服务恢复；好友选择与计划仍可先保存。',
      actionLabel: onRefresh ? (checking ? '检测中…' : '重新检测') : '',
      onAction: onRefresh ? recheck : null,
      actionDisabled: Boolean(busy),
      actionBusy: checking,
    })
  }

  if (data.bound && BROKEN_SESSION_STATUSES.has(data.session_status)) {
    const map = {
      expired: ['抖音登录已过期', '已暂停每日发送，重新连接后可继续。'],
      blocked: ['抖音需要平台验证', '已暂停每日发送，请重新扫码并完成官方页面验证。'],
      error: ['抖音登录态无法读取', '已暂停每日发送，请重新扫码连接。'],
    }
    const [title, body] = map[data.session_status] || map.expired
    const canScanNow = (workerOnline && data.credential_storage_ready) || liveLogin
    items.push({
      key: 'session',
      tone: 'danger',
      title,
      body,
      actionLabel: canScanNow ? '重新连接 →' : '备用上传 →',
      onAction: canScanNow ? onOpenScan : onOpenAccount,
    })
  }

  if (data.bound && delivery.namedUncertainItems.length > 0) {
    const names = delivery.namedUncertainItems.map((item) => item.name).join('、')
    items.push({
      key: 'uncertain-named',
      tone: 'danger',
      title: `${names} 的投递待核对`,
      body: '请到手机抖音私信核对这条问候，助手不会自动重发。',
      actionLabel: '查看详情 →',
      onAction: onOpenUncertain,
    })
  } else if (data.bound && delivery.taskLevelUncertainJobsToday.length > 0) {
    items.push({
      key: 'uncertain-task',
      tone: 'danger',
      title: '今日发送任务结果待核对',
      body: '发送过程意外中断，请到手机抖音私信核对整条任务记录；助手不会自动重发。',
      actionLabel: '查看详情 →',
      onAction: onOpenUncertain,
    })
  }

  const missing = data.reconnection_diff?.missing_selected || []
  const ambiguous = data.reconnection_diff?.ambiguous_selected || []
  if (data.bound && (missing.length > 0 || ambiguous.length > 0)) {
    const parts = []
    if (missing.length > 0) parts.push(`本次同步未找到：${missing.join('、')}`)
    if (ambiguous.length > 0) parts.push(`同名待确认：${ambiguous.join('、')}`)
    items.push({
      key: 'diff',
      tone: 'warn',
      title: '已选好友需要核对',
      body: `${parts.join('；')}。这些对象本次不会发送，请先核对名单。`,
    })
  }

  if (items.length === 0) return null

  return (
    <section className="sp-attention-list" aria-label="需要处理的事项">
      {items.map((item) => (
        <div className="sp-attention" data-tone={item.tone} role="alert" key={item.key}>
          <div className="sp-attention-copy">
            <span className="sp-attention-head">
              <span className="sp-dot" data-tone={item.tone} aria-hidden="true" />
              <strong>{item.title}</strong>
            </span>
            <p>{item.body}</p>
          </div>
          {item.actionLabel && item.onAction && (
            <button
              type="button"
              className={`sp-link${item.tone === 'danger' ? ' sp-link--danger' : ''}`}
              disabled={Boolean(item.actionDisabled)}
              aria-busy={item.actionBusy || undefined}
              onClick={item.onAction}
            >
              {item.actionLabel}
            </button>
          )}
        </div>
      ))}
    </section>
  )
}

const ONBOARD_STEPS = [
  { num: '01', title: '连接抖音', hint: '手机抖音扫码并核对账号，各映墨账号数据独立隔离。' },
  { num: '02', title: '选择好友', hint: '同步私信名单后，勾选每天需要续火花的好友。' },
  { num: '03', title: '定好计划', hint: '设置北京时间与多条问候模板，发送时随机选用。' },
  { num: '04', title: '检查并开启', hint: '先无消息模拟检查确认会话正常，再开启每日自动发送。' },
]

export function SparkOnboarding({
  data,
  duty,
  busy,
  mascotRef,
  onStartScan,
  onResumeScan,
  onBackup,
  onRefresh,
  children,
}) {
  const [checking, setChecking] = useState(false)
  const primaryRef = useRef(null)
  const scanning = Boolean(children)
  const wasScanning = useRef(scanning)
  const giant = duty === 'giant'
  const session = data.login_session
  const isLive = LIVE_LOGIN_STATUSES.has(session?.status)
  const problem = !data.credential_storage_ready
    ? '暂时不能保存登录信息，请稍后重试。'
    : !data.worker?.online ? '后台服务暂未连接，扫码暂停。' : ''
  const resumeLabel = session?.status === 'awaiting_confirmation'
    ? '确认抖音账号'
    : session?.status === 'verifying' ? '继续抖音验证' : '继续扫码连接'

  useEffect(() => {
    if (wasScanning.current && !scanning && document.activeElement === document.body) {
      primaryRef.current?.focus({ preventScroll: true })
    }
    wasScanning.current = scanning
  }, [scanning])

  async function refresh() {
    setChecking(true)
    try {
      await onRefresh()
    } finally {
      setChecking(false)
    }
  }

  if (scanning) return children

  const disabled = Boolean(busy) || checking || (!isLive && Boolean(problem))
  const look = (event) => {
    if (!disabled) mascotRef.current?.cue('hopeful', event.currentTarget)
  }
  const release = () => mascotRef.current?.cue(null, null, { quiet: true })

  return (
    <div className="sp-welcome-copy">
      <h1 id="spark-title" aria-live="polite">{giant ? '灭建国，报到。' : '嗨，我是奶蛙。'}</h1>
      <p className="sp-welcome-intro">
        {giant ? '今天我值班。好友你选，时间你定。' : '今天我值班。你选好好友和时间，'}
        <br />
        {giant ? '每天的问候，交给我。' : '我就每天替你发一句问候。'}
      </p>
      {problem && (
        <div className="sp-welcome-problem" data-tone={data.credential_storage_ready ? 'warn' : 'danger'} role="status">
          <span className="sp-dot" aria-hidden="true" />
          <span>{problem}</span>
          <button type="button" className="sp-link" disabled={checking || Boolean(busy)} onClick={refresh}>
            {checking ? '检测中…' : '重新检测'}
          </button>
        </div>
      )}
      <div className="sp-welcome-actions">
        <button
          ref={primaryRef}
          type="button"
          className="sp-cta sp-cta--lg"
          disabled={disabled}
          onPointerEnter={look}
          onPointerLeave={release}
          onFocus={look}
          onBlur={release}
          onClick={() => {
            release()
            if (isLive) onResumeScan()
            else onStartScan()
          }}
        >
          <span>{isLive ? resumeLabel : '扫码连接抖音'}</span>
          <span className="sp-arrow" aria-hidden="true">→</span>
        </button>
        <button type="button" className="sp-link" onClick={onBackup}>备用连接方式</button>
      </div>
    </div>
  )
}

export function SparkOnboardingSteps() {
  return (
    <div className="sp-welcome-more">
      <details className="sp-help">
        <summary>使用步骤 <SparkIcon name="chevron" small className="sp-help-chev" /></summary>
        <div className="sp-onboard-steps">
          {ONBOARD_STEPS.map((step) => (
            <article className="sp-step" key={step.num}>
              <span className="sp-step-num">{step.num}<i>/</i></span>
              <h2>{step.title}</h2>
              <p>{step.hint}</p>
            </article>
          ))}
        </div>
      </details>
      <Link className="sp-link" to="/posts">先回博客看看</Link>
    </div>
  )
}

// 名单里的送达标记：一个星槽加一句话。送达时小怪物的星星飞进这个槽（D-134）。
function SparkStarStamp({ contactId, result, slotState, pendingLabel }) {
  const tone = result === 'delivered' ? 'ok' : result === 'unknown' ? 'warn' : 'muted'
  const text = result === 'pending' ? pendingLabel : (DELIVERY_LABELS[result] || DELIVERY_LABELS.pending)
  return (
    <span className="sp-delivery-word sp-star-stamp" data-tone={tone}>
      <span className="sp-slot" data-spark-slot={contactId} data-state={slotState} aria-hidden="true">
        <img src={SPARK_STAR_URL} alt="" draggable="false" />
      </span>
      <span>{text}</span>
    </span>
  )
}

// 抖音号认人；改名后一周内注明原名，昵称没读到时说一声。
function friendSubtitle(contact, localDay) {
  const parts = []
  if (contact.short_id) parts.push(`@${contact.short_id}`)
  if (contact.renamed_from && daysBetween(contact.renamed_on, localDay) <= 7) {
    parts.push(`原名 ${contact.renamed_from}`)
  }
  if (isPlaceholderName(contact.display_name)) parts.push('昵称还没读到，下次同步更新')
  else if (contact.has_conversation === false && !contact.short_id) parts.push('未建私信会话')
  return parts.join(' · ')
}

export function SparkFriendsPanel({
  data,
  selection,
  contactsDirty,
  delivery,
  incoming,
  landed,
  scope,
  search,
  busy,
  canQueue,
  searchInputRef,
  onScopeChange,
  onSearchChange,
  onToggleContact,
  onSaveSelection,
  onResetSelection,
  onSync,
  onHarvest,
  onOpenAddFriend,
}) {
  const contacts = useMemo(
    () => (Array.isArray(data.contacts) ? data.contacts : []),
    [data.contacts],
  )
  const broken = BROKEN_SESSION_STATUSES.has(data.session_status)
  const workerOnline = Boolean(data.worker?.online)
  const query = search.trim().toLowerCase()

  const selectedCount = useMemo(
    () => contacts.filter((c) => Boolean(selection[c.id])).length,
    [contacts, selection],
  )

  const filtered = useMemo(
    () => arrangeFriends(contacts, { scope, query, selection }),
    [contacts, query, scope, selection],
  )
  // 同步与采集排队或进行时，按钮原地写着进行中；结果直接更新到下面的名册，不把页面拽到执行记录。
  const runningKind = useMemo(() => {
    const job = (Array.isArray(data.jobs) ? data.jobs : []).find((item) => ACTIVE_JOB_STATUSES.has(item.status))
    return job?.kind || ''
  }, [data.jobs])

  const canSync = canQueue && workerOnline && !broken
  const syncClock = data.contacts_updated_at ? formatBeijingClock(data.contacts_updated_at) : ''

  return (
    <section className="sp-section sp-friends" id="spark-friends" aria-labelledby="spark-friends-title">
      <header className="sp-sec-head">
        <div className="sp-sec-title-group">
          <h2 id="spark-friends-title">好友</h2>
          <sup className="sp-sec-sup" aria-label={`已选 ${selectedCount} 位，共 ${contacts.length} 位`}>
            {selectedCount}/{contacts.length}
          </sup>
        </div>

        <div className="sp-sec-actions">
          <button
            type="button"
            className="sp-link"
            disabled={!canSync}
            onClick={onSync}
          >
            {busy === 'sync' || runningKind === 'sync' ? '正在同步…' : '同步好友'}
          </button>
          <span className="sp-slash-sep" aria-hidden="true">/</span>
          <button
            type="button"
            className="sp-link"
            disabled={Boolean(busy)}
            onClick={onOpenAddFriend}
          >
            手动添加
          </button>
          <span className="sp-slash-sep" aria-hidden="true">/</span>
          <button
            type="button"
            className="sp-link"
            disabled={!canSync}
            onClick={onHarvest}
          >
            {busy === 'harvest' || runningKind === 'harvest' ? '采集中…' : '采集抖音号'}
          </button>
        </div>
      </header>

      <div className="sp-toolbar">
        <div className="sp-tabs" role="group" aria-label="好友显示范围">
          <button
            type="button"
            className="sp-tab"
            aria-pressed={scope === 'selected'}
            onClick={() => onScopeChange('selected')}
          >
            <span>已选</span>
            <sup>{selectedCount}</sup>
          </button>
          <button
            type="button"
            className="sp-tab"
            aria-pressed={scope === 'all'}
            onClick={() => onScopeChange('all')}
          >
            <span>全部</span>
            <sup>{contacts.length}</sup>
          </button>
        </div>

        <label className="sp-search-line">
          <SparkIcon name="search" small className="sp-search-ico" />
          <input
            ref={searchInputRef}
            type="search"
            value={search}
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder="搜好友或抖音号"
            aria-label="搜索好友或抖音号"
          />
          {search && (
            <button
              type="button"
              className="sp-search-clear"
              aria-label="清空搜索"
              onClick={() => onSearchChange('')}
            >
              ×
            </button>
          )}
        </label>
      </div>

      {filtered.length > 0 ? (
        <ul className="sp-friend-list">
          {filtered.map((contact, idx) => {
            const checked = Boolean(selection[contact.id])
            const result = delivery.contactStatusMap.get(contact.id) || 'pending'
            const name = contact.display_name || contact.nickname || '未命名好友'
            const subtitle = friendSubtitle(contact, data.local_day)

            const arriving = Boolean(incoming?.has(contact.id))

            return (
              <li className="sp-friend-item" key={contact.id} data-landed={landed?.has(contact.id) || undefined}>
                <label className="sp-friend-row" data-checked={checked || undefined}>
                  <input
                    className="sp-check"
                    type="checkbox"
                    checked={checked}
                    disabled={Boolean(busy)}
                    onChange={(event) => onToggleContact(contact.id, event.target.checked)}
                  />
                  <span className="sp-idx" aria-hidden="true">
                    {String(idx + 1).padStart(2, '0')}
                    <i>/</i>
                  </span>
                  <span className="sp-friend-body">
                    <span className="sp-friend-name">{name}</span>
                    {subtitle && <span className="sp-friend-meta">{subtitle}</span>}
                  </span>
                  <span className="sp-friend-right">
                    {contact.streak_days > 0 && (
                      <span className="sp-friend-streak">
                        <em>{contact.streak_days}</em>
                        <span>天</span>
                      </span>
                    )}
                    {checked && (
                      <SparkStarStamp
                        contactId={contact.id}
                        result={arriving ? 'pending' : result}
                        slotState={arriving ? 'pending' : result}
                        pendingLabel={arriving ? '正在送达' : delivery.pendingLabel}
                      />
                    )}
                  </span>
                </label>
              </li>
            )
          })}
        </ul>
      ) : (
        <p className="sp-empty-line">
          {contacts.length === 0
            ? '还没有同步到好友。先点击上方「同步好友」拉取最近私信联系人，或点击「手动添加」。'
            : scope === 'selected' && !query
              ? '还没有勾选需要续火花的好友。切到「全部」勾选接收人后保存。'
              : '没有匹配这个关键词的好友。'}
        </p>
      )}

      {contactsDirty && (
        <div className="sp-dirty-strip" role="status">
          <span>{data.config?.auto_run_enabled ? '保存后需重新检查，通过后自动恢复每日发送' : '已调整好友选择，保存后生效'}</span>
          <div className="sp-dirty-acts">
            <button
              type="button"
              className="sp-link"
              disabled={Boolean(busy)}
              onClick={onResetSelection}
            >
              撤销
            </button>
            <button
              type="button"
              className="sp-btn-hair"
              disabled={Boolean(busy)}
              onClick={onSaveSelection}
            >
              {busy === 'contacts' ? '保存中…' : '保存选择'}
            </button>
          </div>
        </div>
      )}

      {syncClock && <p className="sp-section-footnote">上次同步 {syncClock}</p>}
    </section>
  )
}

function historyStampFor(job) {
  if (job.status === 'succeeded') {
    if (job.kind === 'dry_run') return { tone: 'ok', text: '已通过' }
    if (job.kind === 'sync') return { tone: 'ok', text: '已同步' }
    if (job.kind === 'harvest') return { tone: 'ok', text: '已采集' }
    return { tone: 'ok', text: '已送达' }
  }
  if (job.status === 'partial') return { tone: 'warn', text: '部分送达' }
  if (job.status === 'unknown') return { tone: 'warn', text: '待核对' }
  if (job.status === 'expired') return { tone: 'danger', text: '登录过期' }
  if (job.status === 'blocked') return { tone: 'danger', text: '需验证' }
  if (job.status === 'failed') return { tone: 'danger', text: '未完成' }
  if (job.status === 'cancelled') return { tone: 'muted', text: '已取消' }
  if (job.status === 'skipped') return { tone: 'muted', text: '已跳过' }
  return { tone: 'muted', text: job.status }
}

const LOG_FILTERS = [
  { key: 'all', label: '全部' },
  { key: 'send', label: '发送' },
  { key: 'dry_run', label: '检查' },
  { key: 'sync', label: '同步' },
]

export function SparkHistorySection({
  data,
  activeJobs,
  settledJob,
  now,
  busy,
  canQueue,
  canDryRun,
  onRefresh,
  onCancelJob,
  onDismissSettledJob,
  onRetryKind,
  onOpenScan,
}) {
  const [refreshing, setRefreshing] = useState(false)
  const [logFilter, setLogFilter] = useState('all')
  const [openIds, setOpenIds] = useState(() => new Set())
  const workerOnline = Boolean(data.worker?.online)

  const handleByName = useMemo(() => {
    const map = new Map()
    for (const c of (Array.isArray(data.contacts) ? data.contacts : [])) {
      const key = c.display_name || c.nickname
      if (key && c.short_id) map.set(key, c.short_id)
    }
    return map
  }, [data.contacts])

  const finishedJobs = useMemo(
    () => (Array.isArray(data.jobs) ? data.jobs : []).filter((job) => !ACTIVE_JOB_STATUSES.has(job.status)),
    [data.jobs],
  )

  const visibleFilters = useMemo(
    () => LOG_FILTERS.filter((item) => item.key === 'all' || finishedJobs.some((job) => (
      item.key === 'sync' ? (job.kind === 'sync' || job.kind === 'harvest') : job.kind === item.key
    ))),
    [finishedJobs],
  )

  const effectiveFilter = visibleFilters.some((item) => item.key === logFilter) ? logFilter : 'all'

  const filteredJobs = useMemo(() => {
    if (effectiveFilter === 'all') return finishedJobs
    if (effectiveFilter === 'sync') {
      return finishedJobs.filter((job) => job.kind === 'sync' || job.kind === 'harvest')
    }
    return finishedJobs.filter((job) => job.kind === effectiveFilter)
  }, [effectiveFilter, finishedJobs])

  function toggleJob(jobId) {
    setOpenIds((prev) => {
      const next = new Set(prev)
      if (next.has(jobId)) next.delete(jobId)
      else next.add(jobId)
      return next
    })
  }

  const anyOpen = openIds.size > 0

  return (
    <section className="sp-section sp-history" id="spark-history" aria-labelledby="spark-history-title">
      <header className="sp-sec-head">
        <div className="sp-sec-title-group">
          <h2 id="spark-history-title">执行记录</h2>
          {finishedJobs.length > 0 && (
            <sup className="sp-sec-sup" aria-label={`共 ${finishedJobs.length} 条`}>
              {finishedJobs.length}
            </sup>
          )}
        </div>
        <button
          type="button"
          className="sp-link"
          disabled={Boolean(busy)}
          aria-busy={refreshing || undefined}
          onClick={async () => {
            if (refreshing) return
            setRefreshing(true)
            try {
              await onRefresh()
            } finally {
              setRefreshing(false)
            }
          }}
        >
          {refreshing ? '刷新中…' : '刷新'}
        </button>
      </header>

      {activeJobs.map((job) => (
        <SparkActiveTaskCard
          key={job.id}
          job={job}
          workerOnline={workerOnline}
          queueBusy={Boolean(data.queue?.busy)}
          now={now}
          busy={busy}
          config={data.config}
          onCancelJob={onCancelJob}
        />
      ))}

      {activeJobs.length === 0 && settledJob && (
        <SparkSettledTaskCard job={settledJob} onDismiss={onDismissSettledJob} />
      )}

      {finishedJobs.length > 0 ? (
        <>
          <div className="sp-toolbar">
            <div className="sp-tabs" role="group" aria-label="按类型筛选执行记录">
              {visibleFilters.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  className="sp-tab"
                  aria-pressed={effectiveFilter === item.key}
                  onClick={() => setLogFilter(item.key)}
                >
                  <span>{item.label}</span>
                  {item.key === 'all' && <sup>{finishedJobs.length}</sup>}
                </button>
              ))}
            </div>
            <span className="sp-tz sp-hide-sm">北京时间</span>
          </div>

          {filteredJobs.length > 0 ? (
            <ol className={`sp-log-list${anyOpen ? ' has-open' : ''}`}>
              {filteredJobs.map((job, idx) => {
                const recovery = jobRecovery(job)
                const events = Array.isArray(job.result?.events) ? job.result.events : []
                const eventLabels = job.kind === 'dry_run' ? DRY_RUN_EVENT_LABELS : SEND_EVENT_LABELS
                const stamp = historyStampFor(job)
                const eyebrow = formatJobEyebrow(job, data.local_day)
                const durationLabel = formatJobDuration(job)
                const summaryParts = [jobSummaryText(job), durationLabel].filter(Boolean)
                const open = openIds.has(job.id)
                const hasDetails = Boolean(job.result?.message || recovery || events.length > 0)
                const canRetryThis = recovery?.actionKind === 'retry'
                  && workerOnline
                  && !BROKEN_SESSION_STATUSES.has(data.session_status)
                  && (recovery.retryKind === 'dry_run' ? canDryRun : canQueue)

                const content = (
                  <>
                    <span className="sp-idx sp-log-idx" aria-hidden="true">
                      {String(idx + 1).padStart(2, '0')}
                      <i>/</i>
                    </span>

                    <span className="sp-log-body">
                      {eyebrow && <span className="sp-log-eyebrow">{eyebrow}</span>}
                      <span className="sp-log-head-line">
                        <strong className="sp-log-title">{jobDisplayTitle(job)}</strong>
                        <span className="sp-log-state" data-tone={stamp.tone}>
                          {stamp.tone === 'warn' || stamp.tone === 'danger'
                            ? <span className="sp-dot" aria-hidden="true" />
                            : null}
                          <span>{stamp.text}</span>
                        </span>
                      </span>
                      {summaryParts.length > 0 && (
                        <span className="sp-log-sub">{summaryParts.join(' · ')}</span>
                      )}
                    </span>

                    {hasDetails && <span className="sp-log-fold" aria-hidden="true" />}
                  </>
                )

                return (
                  <li className="sp-log-entry" data-open={open || undefined} key={job.id}>
                    {hasDetails ? (
                      <button
                        type="button"
                        className="sp-log-trigger"
                        aria-expanded={open}
                        aria-controls={`spark-log-body-${job.id}`}
                        onClick={() => toggleJob(job.id)}
                      >
                        {content}
                      </button>
                    ) : (
                      <div className="sp-log-trigger is-static">
                        {content}
                      </div>
                    )}

                    {open && hasDetails && (
                      <div className="sp-log-detail" id={`spark-log-body-${job.id}`}>
                        {job.result?.message && (
                          <p className="sp-log-quote">「{job.result.message}」</p>
                        )}

                        {recovery && (
                          <div className="sp-recovery">
                            <p className="sp-recovery-title">{recovery.title}</p>
                            <p className="sp-recovery-body">{recovery.message}</p>
                            {recovery.hint && <p className="sp-recovery-hint">{recovery.hint}</p>}
                            {recovery.actionKind === 'reconnect' && (
                              <button type="button" className="sp-link sp-link--danger" onClick={onOpenScan}>
                                {recovery.actionLabel} →
                              </button>
                            )}
                            {recovery.actionKind === 'retry' && canRetryThis && (
                              <button
                                type="button"
                                className="sp-link"
                                disabled={Boolean(busy)}
                                onClick={() => onRetryKind(recovery.retryKind)}
                              >
                                {recovery.actionLabel} →
                              </button>
                            )}
                          </div>
                        )}

                        {events.length > 0 && (
                          <ul className="sp-event-ledger">
                            {events.map((event, index) => {
                              const handle = event.short_id || handleByName.get(event.name) || ''
                              const ok = event.status === 'succeeded'
                              const reason = cleanEventReason(event)
                              const label = eventLabels[event.status] || event.status
                              const outcomeText = reason ? `${label} · ${reason}` : label
                              return (
                                <li className="sp-event-row" key={`${job.id}-${event.name || index}-${index}`}>
                                  <span className="sp-event-name">{event.name || '未命名好友'}</span>
                                  {handle && <span className="sp-event-handle">@{handle}</span>}
                                  <span className="sp-event-leader" aria-hidden="true" />
                                  <span className="sp-event-outcome" data-s={event.status}>
                                    <span aria-hidden="true">{ok ? '✓' : '!'}</span>
                                    <span>{outcomeText}</span>
                                  </span>
                                </li>
                              )
                            })}
                          </ul>
                        )}
                      </div>
                    )}
                  </li>
                )
              })}
            </ol>
          ) : (
            <p className="sp-empty-line">这一类还没有执行记录。</p>
          )}
        </>
      ) : activeJobs.length === 0 && !settledJob ? (
        <p className="sp-empty-line">
          还没有执行记录。完成好友选择和计划设置后，先运行一次模拟检查，结果会记录在这里。
        </p>
      ) : null}
    </section>
  )
}
