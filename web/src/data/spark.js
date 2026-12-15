import { chineseMonthDayLabel, COMMUNITY_TIME_ZONE } from './feedFormat.js'

const zone = { timeZone: COMMUNITY_TIME_ZONE }

export const LIVE_LOGIN_STATUSES = new Set([
  'queued',
  'preparing',
  'waiting_scan',
  'verifying',
  'awaiting_confirmation',
])

export const ACTIVE_JOB_STATUSES = new Set(['queued', 'running'])
export const BROKEN_SESSION_STATUSES = new Set(['expired', 'blocked', 'error'])

export const SESSION_STATUS_LABELS = {
  unbound: '未连接',
  unverified: '已连接，待同步',
  ready: '已连接',
  expired: '登录已过期',
  blocked: '需要平台验证',
  error: '登录态失效',
}

export const JOB_STATUS_LABELS = {
  queued: '排队中',
  running: '进行中',
  succeeded: '已完成',
  partial: '部分完成',
  failed: '未完成',
  unknown: '待核对',
  expired: '登录已过期',
  blocked: '需平台验证',
  cancelled: '已取消',
  skipped: '已跳过',
}

export const JOB_KIND_LABELS = {
  send: '发送问候',
  dry_run: '模拟检查',
  sync: '同步好友',
  harvest: '采集抖音号',
}

export const JOB_SOURCE_LABELS = {
  manual: '手动',
  daily: '每日计划',
  retry: '失败补发',
  weekly: '每周采集',
  auto_bind: '连接后',
}

export const DELIVERY_LABELS = {
  delivered: '已送达',
  unknown: '待核对',
  pending: '未发送',
}

export const SEND_EVENT_LABELS = {
  succeeded: '已送达',
  failed: '未发送',
  skipped: '已跳过',
  unknown: '待核对',
  expired: '登录已过期',
  blocked: '需验证',
}

export const DRY_RUN_EVENT_LABELS = {
  succeeded: '检查通过',
  failed: '未通过',
  skipped: '已跳过',
  unknown: '待确认',
  expired: '登录已过期',
  blocked: '需验证',
}

export const LOGIN_SESSION_LABELS = {
  queued: '后台正在处理其他任务，连接正在排队等待。',
  preparing: '正在打开抖音官方登录页面…',
  waiting_scan: '请用抖音 App 扫码，在手机上确认登录。',
  verifying: '正在等待抖音网页完成登录。手机确认后，状态可能需要几秒同步。',
  awaiting_confirmation: '扫码已完成，请确认要连接的抖音账号。',
  succeeded: '账号已连接，正在同步好友名单。',
  expired: '连接或二维码已过期，请重新获取。',
  blocked: '抖音官方页面需要进一步验证，本次连接未完成。',
  interrupted: '后台连接中断，请重新扫码连接。',
  cancelled: '本次连接已取消。',
}

export const WEEKDAY_OPTIONS = [
  ['off', '关闭'],
  ['mon', '周一 03:00'],
  ['tue', '周二 03:00'],
  ['wed', '周三 03:00'],
  ['thu', '周四 03:00'],
  ['fri', '周五 03:00'],
  ['sat', '周六 03:00'],
  ['sun', '周日 03:00'],
]

const clockFmt = new Intl.DateTimeFormat('zh-CN', {
  ...zone,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

const mdFmt = new Intl.DateTimeFormat('zh-CN', {
  ...zone,
  month: 'numeric',
  day: 'numeric',
})

const mdClockFmt = new Intl.DateTimeFormat('zh-CN', {
  ...zone,
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

const partsFmt = new Intl.DateTimeFormat('en-US', {
  ...zone,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

const hourFmt = new Intl.DateTimeFormat('en-US', {
  ...zone,
  hour: 'numeric',
  hourCycle: 'h23',
})

function parseDate(value) {
  if (!value) return null
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? null : d
}

export function beijingIsoDate(value) {
  const date = parseDate(value)
  if (!date) return ''
  const parts = Object.fromEntries(partsFmt.formatToParts(date).map(({ type, value: v }) => [type, v]))
  return `${parts.year}-${parts.month}-${parts.day}`
}

export function formatLocalDayLabel(localDay) {
  if (!localDay || typeof localDay !== 'string') return ''
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(localDay)
  if (!match) return localDay
  return `${Number(match[2])} 月 ${Number(match[3])} 日`
}

export function formatBeijingClock(value) {
  const date = parseDate(value)
  return date ? clockFmt.format(date) : ''
}

export function formatBeijingDateTime(value) {
  const date = parseDate(value)
  if (!date) return '尚未安排'
  const parts = Object.fromEntries(partsFmt.formatToParts(date).map(({ type, value: v }) => [type, v]))
  return `${Number(parts.month)} 月 ${Number(parts.day)} 日 ${clockFmt.format(date)}`
}

export function formatJobTime(value, localDay) {
  const date = parseDate(value)
  if (!date) return '—'
  if (localDay && beijingIsoDate(date) === localDay) {
    return clockFmt.format(date)
  }
  return mdClockFmt.format(date).replace(/\//g, '-')
}

export function formatJobAxis(value, localDay) {
  const date = parseDate(value)
  if (!date) return { dateLabel: '—', clockLabel: '', isToday: false }
  const iso = beijingIsoDate(date)
  const clockLabel = clockFmt.format(date)
  if (localDay && iso === localDay) {
    return { dateLabel: '今日', clockLabel, isToday: true }
  }
  const parts = Object.fromEntries(partsFmt.formatToParts(date).map(({ type, value: v }) => [type, v]))
  return { dateLabel: `${parts.month}.${parts.day}`, clockLabel, isToday: false }
}

export function formatJobDuration(job) {
  const start = parseDate(job?.started_at)
  const end = parseDate(job?.finished_at)
  if (!start || !end) return ''
  const secs = Math.max(1, Math.round((end.getTime() - start.getTime()) / 1000))
  if (secs < 60) return `用时 ${secs}s`
  const mins = Math.floor(secs / 60)
  const rem = secs % 60
  return `用时 ${mins}m ${String(rem).padStart(2, '0')}s`
}

function shiftIsoDay(isoDay, offsetDays) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDay || '')
  if (!match) return ''
  const dt = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]) + offsetDays))
  const y = dt.getUTCFullYear()
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0')
  const d = String(dt.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function deriveRhythmDays(data, delivery, { deliveredToday } = {}) {
  const localDay = data?.local_day || beijingIsoDate(new Date())
  const jobs = Array.isArray(data?.jobs) ? data.jobs : []
  const contacts = Array.isArray(data?.contacts) ? data.contacts : []
  const tally = delivery?.tally || { selected: 0, delivered: 0, hasAnyUncertainToday: false }
  const shownDelivered = deliveredToday ?? tally.delivered
  const broken = BROKEN_SESSION_STATUSES.has(data?.session_status)

  const sendJobsByDay = new Map()
  for (const job of jobs) {
    if (job.kind !== 'send' || !job.local_day) continue
    const bucket = sendJobsByDay.get(job.local_day) || []
    bucket.push(job)
    sendJobsByDay.set(job.local_day, bucket)
  }

  const days = []
  for (let offset = -6; offset <= 0; offset += 1) {
    const iso = shiftIsoDay(localDay, offset)
    const isToday = offset === 0
    const label = isToday ? '今' : (iso ? iso.slice(8, 10) : '—')
    let state = 'idle'

    if (isToday) {
      if (broken || tally.hasAnyUncertainToday) state = 'alert'
      else if (tally.selected > 0 && shownDelivered === tally.selected) state = 'done'
      else state = 'pending'
    } else if (iso && sendJobsByDay.has(iso)) {
      const dayJobs = sendJobsByDay.get(iso)
      const hasAlert = dayJobs.some((j) => ['unknown', 'failed', 'expired', 'blocked'].includes(j.status))
      const hasDone = dayJobs.some((j) => j.status === 'succeeded' || j.status === 'partial')
      if (hasDone && !hasAlert) state = 'done'
      else if (hasAlert) state = 'alert'
    }

    days.push({ iso, label, state, isToday })
  }

  const longest = contacts.reduce((max, contact) => Math.max(max, Number(contact.streak_days || 0)), 0)
  return { days, longest }
}

// 北京时间的小时（0–23），续火花扉页据此区分「今天 / 今晚」与深夜。
export function beijingHour(value = Date.now()) {
  const date = parseDate(value)
  if (!date) return 0
  return Number(hourFmt.format(date)) % 24
}

// 把「今天 / 明天」按发送时刻换成口语：18 点以后叫「今晚 / 明晚」。
export function eveningWord(dayWord, clock) {
  const hour = Number(String(clock || '').slice(0, 2))
  const evening = Number.isFinite(hour) && hour >= 18
  if (dayWord === '今天') return evening ? '今晚' : '今天'
  if (dayWord === '明天') return evening ? '明晚' : '明天'
  return dayWord
}

export function formatNextRunDisplay(nextRunAt, localDay, fallbackTime = '21:00') {
  const date = parseDate(nextRunAt)
  if (!date) return { dayWord: '', clock: fallbackTime || '21:00' }
  const clock = clockFmt.format(date)
  const targetIso = beijingIsoDate(date)
  if (!localDay || !targetIso) return { dayWord: '', clock }
  if (targetIso === localDay) return { dayWord: '今天', clock }
  const todayUtc = Date.parse(`${localDay}T00:00:00Z`)
  const targetUtc = Date.parse(`${targetIso}T00:00:00Z`)
  const diffDays = Math.round((targetUtc - todayUtc) / 86_400_000)
  if (diffDays === 1) return { dayWord: '明天', clock }
  return { dayWord: mdFmt.format(date), clock }
}

export function formatDuration(start, now = Date.now()) {
  const date = parseDate(start)
  if (!date) return '00:00'
  const seconds = Math.max(0, Math.floor((now - date.getTime()) / 1000))
  const hours = Math.floor(seconds / 3600)
  const mins = Math.floor(seconds / 60) % 60
  const secs = seconds % 60
  const mm = String(mins).padStart(2, '0')
  const ss = String(secs).padStart(2, '0')
  return hours ? `${String(hours).padStart(2, '0')}:${mm}:${ss}` : `${mm}:${ss}`
}

export function jobElapsed(job, now = Date.now()) {
  if (job.status === 'running') return formatDuration(job.started_at || job.created_at, now)
  const created = parseDate(job.created_at)?.getTime() ?? 0
  const scheduled = parseDate(job.scheduled_at)?.getTime() ?? 0
  const base = Math.max(created, scheduled)
  return base ? formatDuration(new Date(base).toISOString(), now) : '00:00'
}

// 抖音私信列表在昵称加载出来之前，会先把对方的数字 ID 当作会话标题。
export function isPlaceholderName(name) {
  return /^\d{8,}$/.test(String(name || '').trim())
}

// 两个 YYYY-MM-DD 之间隔了几天；读不出时按很久以前算。
export function daysBetween(from, to) {
  const start = Date.parse(`${from}T00:00:00Z`)
  const end = Date.parse(`${to}T00:00:00Z`)
  if (Number.isNaN(start) || Number.isNaN(end)) return Infinity
  return Math.round((end - start) / 86400000)
}

const JOB_STAGES = {
  sync: [['open', '打开私信页'], ['scan', '读取会话名单'], ['save', '更新好友']],
  harvest: [['open', '打开创作者后台'], ['scan', '采集抖音号'], ['save', '对上好友']],
  dry_run: [['names', '核对昵称'], ['deliver', '逐位检查会话'], ['save', '记下结果']],
  send: [['names', '核对昵称'], ['deliver', '逐位发送问候'], ['save', '核对回执']],
}

const SEGMENT_TONES = {
  succeeded: 'ok',
  skipped: 'muted',
  unknown: 'warn',
  failed: 'danger',
  expired: 'danger',
  blocked: 'danger',
}

// 活跃任务的进度模型：现在在哪一步、每位好友走到哪、下一位还要等几秒。
export function deriveJobProgress(job, { now = Date.now(), config = {} } = {}) {
  const progress = job.result?.progress || {}
  const events = Array.isArray(job.result?.events) ? job.result.events : []
  const total = Math.max(0, Number(progress.total || 0))
  const completed = Math.min(total || events.length, Number(progress.completed ?? events.length) || 0)
  const delivering = job.kind === 'send' || job.kind === 'dry_run'
  const stageList = JOB_STAGES[job.kind] || [['work', JOB_KIND_LABELS[job.kind] || '处理任务']]

  let stage = progress.stage
  if (!stage && job.status === 'running') stage = total > 0 ? 'deliver' : stageList[0][0]
  if (job.status === 'queued') stage = null
  const currentIndex = stage ? Math.max(0, stageList.findIndex(([key]) => key === stage)) : -1
  const stages = stageList.map(([key, label], index) => ({
    key,
    label,
    state: index < currentIndex ? 'done' : index === currentIndex ? 'current' : 'todo',
  }))

  const currentName = String(progress.current_name || '').trim()
  const nextName = String(progress.next_name || '').trim()
  const resumeAt = parseDate(progress.resume_at)?.getTime() ?? 0
  const resumeIn = !currentName && resumeAt ? Math.max(0, Math.ceil((resumeAt - now) / 1000)) : null

  const tally = { succeeded: 0, skipped: 0, unknown: 0, failed: 0 }
  for (const event of events) {
    const tone = SEGMENT_TONES[event.status]
    if (tone === 'ok') tally.succeeded += 1
    else if (tone === 'muted') tally.skipped += 1
    else if (tone === 'warn') tally.unknown += 1
    else if (tone === 'danger') tally.failed += 1
  }

  const segments = []
  if (delivering && stage === 'deliver' && total > 0) {
    for (let index = 0; index < total; index += 1) {
      const event = events[index]
      if (event) segments.push({ tone: SEGMENT_TONES[event.status] || 'muted', name: event.name || '' })
      else if (index === events.length) segments.push({ tone: currentName ? 'current' : 'next', name: currentName || nextName })
      else segments.push({ tone: 'todo', name: '' })
    }
  }

  // 每位好友大约要一个发送间隔再加十秒左右的页面操作。
  let etaSeconds = null
  if (delivering && stage === 'deliver' && total > completed) {
    const gapMin = Number(config.send_gap_min ?? 6)
    const gapMax = Number(config.send_gap_max ?? 12)
    const gap = (gapMin + gapMax) / 2
    // 下一位要么正在处理，要么在等 resumeIn 秒；之后每位再加一个间隔。
    etaSeconds = Math.max(0, Math.round((resumeIn ?? 0) + (total - completed) * (gap + 10) - gap))
  }

  return {
    stage,
    stages,
    total,
    completed,
    found: Number.isFinite(Number(progress.found)) ? Number(progress.found) : null,
    currentName,
    nextName,
    resumeIn,
    segments,
    tally,
    etaSeconds,
    ratio: total > 0 ? completed / total : null,
  }
}

export function formatEta(seconds) {
  if (seconds == null || !Number.isFinite(seconds)) return ''
  if (seconds < 60) return '不到 1 分钟'
  return `约 ${Math.ceil(seconds / 60)} 分钟`
}

export function createRequestId() {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID()
  }
  const bytes = new Uint8Array(16)
  globalThis.crypto.getRandomValues(bytes)
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

export function parseSparkMessages(text) {
  return String(text || '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
}

export function configAffectsValidation(nextConfig, currentConfig) {
  if (!currentConfig) return true
  if (Boolean(nextConfig.allow_first_message) !== Boolean(currentConfig.allow_first_message)) return true
  const nextMessages = Array.isArray(nextConfig.messages) ? nextConfig.messages : []
  const prevMessages = Array.isArray(currentConfig.messages) ? currentConfig.messages : []
  if (nextMessages.length !== prevMessages.length) return true
  return nextMessages.some((msg, index) => msg !== prevMessages[index])
}

// 好友名册的成员与次序跟着「已保存」的勾选走，不跟手上正在改的勾选走（D-183）：
// 勾上或取消一位，这一行原地变勾，不跳到顶上，也不从「已选」里消失；保存或撤销后再重排。
// 「已选」里同时留着这次新勾上的人，免得勾完切过来找不到。
export function arrangeFriends(contacts, { scope = 'all', query = '', selection = {} } = {}) {
  const needle = String(query || '').trim().toLowerCase()
  const list = (Array.isArray(contacts) ? contacts : []).filter((contact) => {
    if (scope === 'selected' && !contact.selected && !selection[contact.id]) return false
    if (!needle) return true
    const formerNames = Array.isArray(contact.previous_names) ? contact.previous_names.join(' ') : ''
    const hay = `${contact.display_name || ''} ${contact.nickname || ''} ${contact.short_id || ''} ${formerNames}`.toLowerCase()
    return hay.includes(needle)
  })
  return list.sort((a, b) => {
    const sa = a.selected ? 0 : 1
    const sb = b.selected ? 0 : 1
    if (sa !== sb) return sa - sb
    return (b.streak_days || 0) - (a.streak_days || 0) || a.id - b.id
  })
}

// 刚提交的任务先并进页面数据，标题、角色和按钮立刻换成进行中，不等下一次轮询（D-183）。
export function mergeSparkJob(data, job) {
  if (!data || !job?.id) return data
  const jobs = Array.isArray(data.jobs) ? data.jobs : []
  return { ...data, jobs: [job, ...jobs.filter((item) => item.id !== job.id)] }
}

export function contactNamesForDay(contact, localDay) {
  const names = new Set()
  if (contact?.display_name) names.add(contact.display_name)
  if (localDay && contact?.renamed_on === localDay) {
    if (contact.renamed_from) names.add(contact.renamed_from)
    if (Array.isArray(contact.previous_names)) {
      for (const prev of contact.previous_names) {
        if (prev) names.add(prev)
      }
    }
  }
  return names
}

// 今天的每日发送还没到点时返回发送时刻（如 21:00），供界面把「未发送」写成「今天 21:00 发送」。
// 只改显示：到点后后端把 next_run_at 推到明天，届时仍没送达的好友才显示「未发送」。
export function scheduledSendClockToday(data, now = Date.now()) {
  const cfg = data?.config || {}
  if (!cfg.auto_run_enabled || BROKEN_SESSION_STATUSES.has(data.session_status)) return ''
  if (!data.validation_ready || !(data.selected_count > 0)) return ''
  const next = parseDate(data.next_run_at)
  if (!next || next.getTime() <= now || !data.local_day || beijingIsoDate(next) !== data.local_day) return ''
  return clockFmt.format(next)
}

/**
 * 严格依据后端返回的 contacts[].delivered_today 与当日 send 任务事件区分：
 * - delivered: 仅 contacts[].delivered_today === true（后端确认送达）
 * - unknown:   今日有明确对象名的 unknown 事件（且未确认送达）
 * - pending:   其余均标未发送
 * 只有任务级 unknown（无具体对象名事件，如进程重启中断）时单独列出 taskLevelUncertainJobsToday。
 */
export function deriveDeliveryState(data) {
  const empty = {
    contactStatusMap: new Map(),
    pendingLabel: DELIVERY_LABELS.pending,
    namedUncertainItems: [],
    taskLevelUncertainJobsToday: [],
    historicalUncertainJobs: [],
    tally: {
      selected: 0,
      delivered: 0,
      uncertainNamed: 0,
      pending: 0,
      hasTaskLevelUncertainToday: false,
      hasAnyUncertainToday: false,
      note: '请选择要发送的好友',
    },
  }
  if (!data) return empty

  const localDay = data.local_day
  const contacts = Array.isArray(data.contacts) ? data.contacts : []
  const jobs = Array.isArray(data.jobs) ? data.jobs : []

  const unknownEventByName = new Map()
  const taskLevelUncertainJobsToday = []
  const historicalUncertainJobs = []

  for (const job of jobs) {
    if (job.kind !== 'send') continue
    const events = Array.isArray(job.result?.events) ? job.result.events : []
    const namedUnknowns = events.filter((event) => event?.status === 'unknown' && event?.name)

    if (job.local_day === localDay) {
      for (const event of namedUnknowns) {
        if (!unknownEventByName.has(event.name)) {
          unknownEventByName.set(event.name, {
            name: event.name,
            reason: event.reason || '发送结果未确认，请到抖音私信核对。',
            jobId: job.id,
            time: job.finished_at || job.started_at || job.scheduled_at,
          })
        }
      }
      if (job.status === 'unknown' && namedUnknowns.length === 0) {
        taskLevelUncertainJobsToday.push(job)
      }
    } else if (job.status === 'unknown' || namedUnknowns.length > 0) {
      historicalUncertainJobs.push(job)
    }
  }

  const contactStatusMap = new Map()
  const namedUncertainItems = []
  const matchedUnknownNames = new Set()

  for (const contact of contacts) {
    if (contact.delivered_today) {
      contactStatusMap.set(contact.id, 'delivered')
      continue
    }
    const aliases = contactNamesForDay(contact, localDay)
    let matchedEvent = null
    for (const alias of aliases) {
      if (unknownEventByName.has(alias)) {
        matchedEvent = unknownEventByName.get(alias)
        matchedUnknownNames.add(alias)
        break
      }
    }
    if (matchedEvent) {
      contactStatusMap.set(contact.id, 'unknown')
      namedUncertainItems.push({
        contactId: contact.id,
        name: contact.display_name,
        reason: matchedEvent.reason,
        jobId: matchedEvent.jobId,
        time: matchedEvent.time,
      })
    } else {
      contactStatusMap.set(contact.id, 'pending')
    }
  }

  // 若当日存在某条带名字的 unknown 事件，但该好友已被改名/不在列表中，仍保留到待核对清单
  for (const [name, detail] of unknownEventByName.entries()) {
    if (!matchedUnknownNames.has(name)) {
      namedUncertainItems.push({
        contactId: null,
        name,
        reason: detail.reason,
        jobId: detail.jobId,
        time: detail.time,
      })
    }
  }

  const savedSelected = contacts.filter((contact) => contact.selected)
  const selected = savedSelected.length
  const delivered = savedSelected.filter((contact) => contact.delivered_today).length
  const uncertainNamed = savedSelected.filter((contact) => contactStatusMap.get(contact.id) === 'unknown').length
  const pending = Math.max(0, selected - delivered - uncertainNamed)
  const hasTaskLevelUncertainToday = taskLevelUncertainJobsToday.length > 0
  const hasAnyUncertainToday = namedUncertainItems.length > 0 || hasTaskLevelUncertainToday

  const sendClock = scheduledSendClockToday(data)
  const pendingLabel = sendClock ? `今天 ${sendClock} 发送` : DELIVERY_LABELS.pending
  const parts = []
  if (hasTaskLevelUncertainToday) {
    if (pending > 0 && (data.pending_send?.length || 0) > 0) {
      parts.push(`${data.pending_send.length} 位${pendingLabel}`)
    }
    if (uncertainNamed > 0) parts.push(`${uncertainNamed} 位待核对`)
    parts.push(`${taskLevelUncertainJobsToday.length} 条任务待核对`)
  } else {
    if (pending > 0) parts.push(`${pending} 位${pendingLabel}`)
    if (uncertainNamed > 0) parts.push(`${uncertainNamed} 位待核对`)
  }

  let note = '请选择要发送的好友'
  if (selected > 0) {
    if (parts.length > 0) note = parts.join(' · ')
    else note = '今日已全部送达'
  } else if (hasAnyUncertainToday) {
    note = parts.join(' · ')
  }

  return {
    contactStatusMap,
    pendingLabel,
    namedUncertainItems,
    taskLevelUncertainJobsToday,
    historicalUncertainJobs,
    tally: {
      selected,
      delivered,
      uncertainNamed,
      pending,
      hasTaskLevelUncertainToday,
      hasAnyUncertainToday,
      note,
    },
  }
}

export function jobDisplayTitle(job) {
  if (job.kind === 'send') {
    return { manual: '立即发送', daily: '每日发送', retry: '失败补发' }[job.source] || '发送问候'
  }
  if (job.kind === 'dry_run') return '模拟检查'
  if (job.kind === 'sync') return '同步好友'
  if (job.kind === 'harvest') return job.source === 'weekly' ? '每周采集' : '采集抖音号'
  return JOB_KIND_LABELS[job.kind] || job.kind
}

export function jobPhase(job, workerOnline = true, now = Date.now()) {
  if (ACTIVE_JOB_STATUSES.has(job.status) && job.cancel_requested) {
    return { key: 'stopping', label: '正在停止' }
  }
  if (job.status === 'queued') {
    const scheduled = parseDate(job.scheduled_at)?.getTime() ?? 0
    if (scheduled > now) return { key: 'scheduled', label: '定时等待' }
    return workerOnline ? { key: 'queued', label: '排队中' } : { key: 'offline', label: '等待后台恢复' }
  }
  if (job.status === 'running' && !workerOnline) {
    return { key: 'offline', label: '状态待同步' }
  }
  return { key: job.status, label: JOB_STATUS_LABELS[job.status] || job.status }
}

export function jobSummaryText(job) {
  const result = job.result || {}
  const events = Array.isArray(result.events) ? result.events : []
  if (job.status === 'cancelled') return '已取消'
  if (job.status === 'expired') return '登录已过期'
  if (job.status === 'blocked') return '需要平台验证'

  if (job.kind === 'sync' || job.kind === 'harvest') {
    if (job.status === 'succeeded') {
      const count = typeof result.count === 'number' ? result.count : 0
      return job.kind === 'sync' ? `同步 ${count} 位好友` : `采集 ${count} 位抖音号`
    }
    return result.message || '未完成'
  }

  const counts = { succeeded: 0, unknown: 0, failed: 0, skipped: 0 }
  for (const event of events) {
    if (event.status in counts) counts[event.status] += 1
  }

  if (job.kind === 'dry_run') {
    if (job.status === 'succeeded') {
      return events.length ? `${counts.succeeded} 位好友检查通过` : '检查通过'
    }
    const parts = []
    if (counts.succeeded) parts.push(`${counts.succeeded} 位通过`)
    if (counts.failed) parts.push(`${counts.failed} 位未通过`)
    if (counts.skipped) parts.push(`${counts.skipped} 位跳过`)
    return parts.join(' · ') || result.message || '检查未完成'
  }

  if (job.kind === 'send') {
    if (job.status === 'skipped') return '本次跳过，未发送'
    const parts = []
    if (counts.succeeded) parts.push(`${counts.succeeded} 位确认送达`)
    if (counts.unknown) parts.push(`${counts.unknown} 位待核对`)
    if (counts.failed) parts.push(`${counts.failed} 位未发送`)
    if (counts.skipped && !parts.length) parts.push(`${counts.skipped} 位已跳过`)
    if (parts.length) return parts.join(' · ')
    if (job.status === 'unknown') return '整条任务待核对'
    return result.message || JOB_STATUS_LABELS[job.status] || '已结束'
  }

  return result.message || JOB_STATUS_LABELS[job.status] || ''
}

export function jobRecovery(job) {
  if (!['failed', 'partial', 'unknown', 'expired', 'blocked'].includes(job.status)) return null
  const reason = job.result?.message?.trim() || ''
  const events = Array.isArray(job.result?.events) ? job.result.events : []
  const hasUncertain = job.status === 'unknown' || events.some((event) => event.status === 'unknown')

  if (hasUncertain) {
    const needsAuth = ['expired', 'blocked'].includes(job.status)
    return {
      title: '有消息的发送结果待确认',
      message: '请到手机抖音私信核对聊天记录。助手不会自动重发结果待核对的消息。',
      hint: needsAuth
        ? '核对后，请重新连接抖音处理登录或安全验证。'
        : events.some((event) => event.status === 'unknown')
          ? '请对照下方标记为待核对的好友逐一确认，避免重复发送。'
          : '本次中断未落盘逐人结果，请核对整条任务对应的私信记录。',
      actionKind: needsAuth ? 'reconnect' : null,
      actionLabel: needsAuth ? '重新连接抖音' : null,
    }
  }

  if (job.result?.error_code === 'CREDENTIAL_UNREADABLE' || reason.includes('无法读取已保存的抖音登录信息')) {
    return {
      title: '无法读取已保存的抖音登录态',
      message: '请重新扫码连接抖音，再同步好友。如果仍然失败，请稍后再试。',
      actionKind: 'reconnect',
      actionLabel: '重新扫码连接',
    }
  }

  if (job.status === 'expired') {
    return {
      title: '抖音登录已过期',
      message: reason || '抖音私信页要求重新登录，已暂停自动发送。',
      hint: job.kind === 'send'
        ? '若已开始发送，请先到手机抖音核对聊天记录；已送达或待核对的消息不会重发。'
        : '重新扫码并完成官方页面提示后，可继续同步好友和检查。',
      actionKind: 'reconnect',
      actionLabel: '重新扫码连接',
    }
  }

  if (job.status === 'blocked') {
    return {
      title: '抖音要求安全验证或限制了操作',
      message: reason || '抖音要求安全验证或提示操作频繁，已暂停自动发送。',
      hint: '请重新连接并按官方页面完成验证；如提示操作受限，请稍后再试。',
      actionKind: 'reconnect',
      actionLabel: '处理抖音连接',
    }
  }

  if (job.kind === 'send') {
    return {
      title: job.status === 'partial' ? '部分好友未能发送' : '本次发送未完成',
      message: reason || '请查看下方每位好友的执行结果，并在手机抖音核对聊天记录。',
      hint: '发送前失败的好友会自动安排补发，已送达或待核对的对象不会重复发送。',
      actionKind: null,
      actionLabel: null,
    }
  }

  const operation = { sync: '好友同步', harvest: '抖音号采集', dry_run: '模拟检查' }[job.kind]
  if (!operation) return null

  const codeHints = {
    BROWSER_START_FAILED: '后台浏览器没能启动，稍后重试即可，无需反复扫码。',
    BROWSER_INTERRUPTED: '可以重试本次操作；如果反复中断，过一会儿再试。',
    PLATFORM_NETWORK_ERROR: '网络波动导致失败，稍后重试即可，无需重新扫码。',
    CHAT_PAGE_UNAVAILABLE: '抖音私信页暂时不可用，请稍后重试。',
    PAGE_TIMEOUT: '页面响应超时，请稍后重试，无需重新扫码。',
    CONTACTS_NOT_READY: '请确认抖音网页版已有私信会话后再重试同步，原有选择会保留。',
    RESULT_SAVE_FAILED: '结果没能保存，请稍后重试。',
  }

  return {
    title: `${operation}未完成`,
    message: job.kind === 'dry_run' && events.length
      ? '请查看下方未通过检查的好友，核对会话状态后重试。模拟检查不会发送消息。'
      : reason || '本次操作未能完成，请重试。期间没有发送消息。',
    hint: codeHints[job.result?.error_code] || '可以稍后重试；期间没有发送消息。',
    actionKind: 'retry',
    retryKind: job.kind,
    actionLabel: { sync: '重试同步好友', harvest: '重试采集抖音号', dry_run: '重试模拟检查' }[job.kind],
  }
}

export function formatChineseLocalDay(localDay) {
  if (!localDay || typeof localDay !== 'string') return ''
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(localDay)
  if (!match) return localDay
  const nowRef = new Date(`${localDay}T12:00:00+08:00`)
  return chineseMonthDayLabel(nowRef, nowRef)
}

export function formatJobEyebrow(job, localDay) {
  const ts = job?.finished_at || job?.started_at || job?.scheduled_at
  const date = parseDate(ts)
  const parts = []
  if (date) {
    const iso = beijingIsoDate(date)
    const nowRef = localDay ? new Date(`${localDay}T12:00:00+08:00`) : new Date()
    const dayWord = localDay && iso === localDay ? '今日' : chineseMonthDayLabel(date, nowRef)
    parts.push(dayWord)
    parts.push(clockFmt.format(date))
  }
  const sourceLabel = JOB_SOURCE_LABELS[job?.source] || job?.source || ''
  if (sourceLabel) parts.push(sourceLabel)
  return parts.join(' · ')
}

export function formatReceiptDateTime(value, localDay) {
  const date = parseDate(value)
  if (!date) return ''
  const iso = beijingIsoDate(date)
  const nowRef = localDay ? new Date(`${localDay}T12:00:00+08:00`) : new Date()
  const dayWord = localDay && iso === localDay ? '今日' : chineseMonthDayLabel(date, nowRef)
  return `${dayWord} · ${clockFmt.format(date)}`
}

const REDUNDANT_SUCCESS_REASONS = new Set([
  '页面已确认发送',
  '模拟检查通过，未发送消息',
  '模拟检查通过',
  '发送成功',
  '检查通过',
  '已确认发送',
])

export function cleanEventReason(event) {
  const reason = String(event?.reason || '').trim()
  if (!reason) return ''
  if (event?.status === 'succeeded' && REDUNDANT_SUCCESS_REASONS.has(reason)) {
    return ''
  }
  return reason
}

export function parseReceiptMessage(raw) {
  const text = String(raw || '').trim()
  if (!text) return { tone: 'muted', title: '执行回执', detail: '' }

  // 匹配后端 notifications.py 格式：续火花{label}：{outcome}。{details}；{reasons}
  const match = /^续火花([^：:]+)[：:]([^。]+)。?(.*)$/.exec(text)
  if (!match) {
    const lowerDanger = /(失败|失效|过期|中断|错误|异常)/.test(text)
    const lowerWarn = /(待核对|待确认|部分|验证)/.test(text)
    return {
      tone: lowerDanger ? 'danger' : lowerWarn ? 'warn' : 'ink',
      title: text,
      detail: '',
    }
  }

  const label = match[1].trim()
  const outcome = match[2].trim()
  const rest = match[3].trim()
  const chunks = rest
    ? rest.split(/[；;]/).map((s) => s.trim()).filter(Boolean)
    : []

  const normalizeChunk = (chunk) => {
    const m = /^(成功|失败|跳过|待确认)\s*(\d+)\s*位$/.exec(chunk)
    if (!m) return chunk
    const map = { 成功: '确认送达', 失败: '未能送达', 跳过: '已跳过', 待确认: '待核对' }
    return `${map[m[1]] || m[1]} ${m[2]} 位`
  }

  const prettyChunks = chunks.map(normalizeChunk)

  if (outcome === '成功') {
    return {
      tone: 'ok',
      title: `${label}已送达`,
      detail: prettyChunks.join(' · '),
    }
  }
  if (outcome === '部分成功') {
    return {
      tone: 'warn',
      title: `${label}部分送达`,
      detail: prettyChunks.join(' · '),
    }
  }
  if (outcome === '失败') {
    return {
      tone: 'danger',
      title: `${label}失败`,
      detail: prettyChunks.join(' · '),
    }
  }
  if (outcome.includes('待确认') || outcome.includes('核对')) {
    return {
      tone: 'warn',
      title: `${label}结果待核对`,
      detail: prettyChunks.length ? `${prettyChunks.join(' · ')} · 请到手机抖音私信核对` : '请到手机抖音私信核对聊天记录',
    }
  }
  if (outcome.includes('失效') || outcome.includes('过期')) {
    return {
      tone: 'danger',
      title: '抖音登录已过期',
      detail: prettyChunks.length ? `${prettyChunks.join(' · ')} · 请重新扫码连接` : `${label}已暂停，请重新扫码连接`,
    }
  }
  if (outcome.includes('验证')) {
    return {
      tone: 'danger',
      title: '抖音需要平台验证',
      detail: prettyChunks.length ? `${prettyChunks.join(' · ')} · 请重新连接完成验证` : `${label}已暂停，请重新连接完成验证`,
    }
  }
  if (outcome.includes('跳过') || outcome.includes('取消')) {
    return {
      tone: 'muted',
      title: `${label}${outcome.includes('取消') ? '已取消' : '已跳过'}`,
      detail: prettyChunks.join(' · '),
    }
  }

  return {
    tone: 'ink',
    title: `${label} · ${outcome}`,
    detail: prettyChunks.join(' · '),
  }
}

export function monogramFor(name) {
  const chars = Array.from(String(name || '').trim())
  return chars.at(-1) || '友'
}
