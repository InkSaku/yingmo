import {
  deriveJobProgress,
  formatEta,
  JOB_KIND_LABELS,
  JOB_SOURCE_LABELS,
  jobElapsed,
  jobSummaryText,
} from '../data/spark.js'
import { SPARK_STAR_URL } from './SparkMascot.jsx'

const STAGE_TITLES = {
  queued: {
    sync: '等待同步好友',
    harvest: '等待采集抖音号',
    dry_run: '等待模拟检查',
    send: '等待发送问候',
  },
  running: {
    sync: '正在同步好友',
    harvest: '正在采集抖音号',
    dry_run: '模拟检查进行中',
    send: '正在发送问候',
  },
}

// 名单超过这个数时，逐位的小段太细，改成一整根引线。
const MAX_SEGMENTS = 32

function nowLineFor(job, model, { workerOnline, queueBusy, elapsed }) {
  if (job.cancel_requested) return '正在取消，手上这一位处理完就停下。'
  if (job.status === 'queued') {
    if (!workerOnline) return '后台暂未连接，恢复在线后会自动开始。'
    if (queueBusy) return `前面还有任务，排队等候 · 已等 ${elapsed}`
    return `已进入队列 · 已等 ${elapsed}`
  }
  const verb = job.kind === 'dry_run' ? '检查' : '发送'
  switch (model.stage) {
    case 'open':
      return job.kind === 'harvest' ? '正在打开抖音创作者后台的私信页…' : '正在打开抖音私信页…'
    case 'scan':
      if (job.kind === 'harvest') {
        return model.found ? '一边滚动好友列表，一边记下抖音号' : '正在展开好友列表…'
      }
      return model.found ? '一边滚动会话列表，一边按会话认人' : '正在等会话列表加载…'
    case 'names':
      return model.found
        ? '按抖音身份核对昵称，好友改了名也能找到'
        : '先看一眼会话列表，确认有没有好友改了名…'
    case 'deliver':
      if (model.currentName) return `正在${verb}给「${model.currentName}」`
      if (model.resumeIn != null && model.nextName) {
        return model.resumeIn > 0
          ? `下一位「${model.nextName}」，${model.resumeIn} 秒后开始`
          : `正在打开「${model.nextName}」的会话…`
      }
      return model.completed >= model.total ? '最后一位已处理，正在写回执…' : `逐位${verb}中…`
    default:
      return '正在启动浏览器…'
  }
}

function FuseSegments({ segments }) {
  return (
    <ol className="sp-fuse-segs" aria-hidden="true">
      {segments.map((segment, index) => (
        <li key={index} className="sp-fuse-seg" data-tone={segment.tone}>
          {segment.tone === 'current' && (
            <img className="sp-fuse-ember" src={SPARK_STAR_URL} alt="" draggable="false" />
          )}
        </li>
      ))}
    </ol>
  )
}

function FuseRail({ ratio, burning }) {
  const percent = ratio == null ? null : Math.max(2, Math.min(100, Math.round(ratio * 100)))
  return (
    <div
      className="sp-fuse-rail"
      data-mode={percent == null ? 'scan' : 'ratio'}
      data-burning={burning || undefined}
      aria-hidden="true"
    >
      <span className="sp-fuse-fill" style={percent != null ? { inlineSize: `${percent}%` } : undefined}>
        {burning && <img className="sp-fuse-ember" src={SPARK_STAR_URL} alt="" draggable="false" />}
      </span>
    </div>
  )
}

function Reading({ job, model }) {
  if (job.status === 'queued') {
    return <span className="sp-fuse-word">排队中</span>
  }
  if (model.stage === 'deliver' && model.total > 0) {
    return (
      <span className="sp-fuse-count">
        <em>{model.completed}</em>
        <i aria-hidden="true">/</i>
        <span>{model.total}</span>
        <small>位</small>
      </span>
    )
  }
  if ((model.stage === 'scan' || model.stage === 'names') && model.found != null) {
    return (
      <span className="sp-fuse-count">
        <em>{model.found}</em>
        <small>{job.kind === 'harvest' ? '个抖音号' : '位好友'}</small>
      </span>
    )
  }
  return <span className="sp-fuse-word">准备中</span>
}

export function SparkActiveTaskCard({
  job,
  workerOnline,
  queueBusy,
  now,
  busy,
  config,
  onCancelJob,
}) {
  const elapsed = jobElapsed(job, now)
  const model = deriveJobProgress(job, { now, config })
  const title = STAGE_TITLES[job.status]?.[job.kind] || `${JOB_KIND_LABELS[job.kind] || '任务'}进行中`
  const source = job.kind === 'send' || job.source === 'weekly' ? JOB_SOURCE_LABELS[job.source] : ''
  const nowLine = nowLineFor(job, model, { workerOnline, queueBusy, elapsed })
  const running = job.status === 'running' && !job.cancel_requested
  const useSegments = model.segments.length > 0 && model.segments.length <= MAX_SEGMENTS
  // 取消中不再燃：手上那一段停住，等它处理完。
  const segments = running
    ? model.segments
    : model.segments.map((segment) => (segment.tone === 'current' ? { ...segment, tone: 'next' } : segment))
  const { tally } = model
  const tallyParts = [
    tally.succeeded && `${job.kind === 'dry_run' ? '通过' : '送达'} ${tally.succeeded}`,
    tally.skipped && `跳过 ${tally.skipped}`,
    tally.unknown && `待核对 ${tally.unknown}`,
    tally.failed && `未完成 ${tally.failed}`,
  ].filter(Boolean)
  const eta = running ? formatEta(model.etaSeconds) : ''
  const ariaProgress = model.stage === 'deliver' && model.total > 0
    ? { role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': model.total, 'aria-valuenow': model.completed,
        'aria-valuetext': `已处理 ${model.completed} / ${model.total} 位` }
    : {}

  return (
    <section
      className="sp-fuse"
      aria-label={title}
      data-state={job.cancel_requested ? 'stopping' : job.status}
      data-stage={model.stage || undefined}
    >
      <div className="sp-fuse-head">
        <div className="sp-fuse-title">
          <span className="sp-fuse-pulse" aria-hidden="true" />
          <strong>{title}</strong>
          {source && <span className="sp-fuse-source">{source}</span>}
        </div>
        <button
          type="button"
          className="sp-link sp-link--danger"
          disabled={Boolean(busy) || job.cancel_requested}
          onClick={() => onCancelJob(job.id)}
        >
          {busy === `cancel-${job.id}` || job.cancel_requested ? '正在取消…' : '取消任务'}
        </button>
      </div>

      {job.status === 'running' && (
        <ol className="sp-fuse-steps" aria-label="任务步骤">
          {model.stages.map((stage, index) => (
            <li
              key={stage.key}
              className="sp-fuse-step"
              data-state={stage.state}
              aria-current={stage.state === 'current' ? 'step' : undefined}
            >
              <span className="sp-fuse-step-no">
                {stage.state === 'done' ? '✓' : String(index + 1).padStart(2, '0')}
              </span>
              <span className="sp-fuse-step-label">{stage.label}</span>
            </li>
          ))}
        </ol>
      )}

      <div className="sp-fuse-gauge" {...ariaProgress}>
        <div className="sp-fuse-reading">
          <Reading job={job} model={model} />
        </div>
        <div className="sp-fuse-line">
          {job.status === 'queued' ? (
            <div className="sp-fuse-rail" data-mode="unlit" aria-hidden="true" />
          ) : useSegments ? (
            <FuseSegments segments={segments} />
          ) : (
            <FuseRail
              ratio={model.stage === 'deliver' ? model.ratio : null}
              burning={running}
            />
          )}
        </div>
      </div>

      <p className="sp-fuse-now" aria-live="polite">{nowLine}</p>

      <div className="sp-fuse-meta">
        <span>{tallyParts.length ? tallyParts.join(' · ') : (workerOnline ? '页面自动更新' : '等待后台重连')}</span>
        <span>
          {job.status === 'running' ? `已用 ${elapsed}` : ''}
          {eta ? ` · 还要${eta}` : ''}
        </span>
      </div>
    </section>
  )
}

export function SparkSettledTaskCard({ job, onDismiss }) {
  const ok = job.status === 'succeeded'
  const warn = job.status === 'partial' || job.status === 'unknown'
  const tone = ok ? 'ok' : warn ? 'warn' : 'danger'
  const headline = {
    succeeded: `${JOB_KIND_LABELS[job.kind] || '任务'}已完成`,
    partial: `${JOB_KIND_LABELS[job.kind] || '任务'}部分完成`,
    unknown: '发送结果待核对',
    failed: `${JOB_KIND_LABELS[job.kind] || '任务'}未完成`,
    expired: '抖音登录已过期',
    blocked: '抖音需要安全验证',
    cancelled: '任务已停止',
    skipped: '本次任务已跳过',
  }[job.status] || '任务已结束'
  const events = Array.isArray(job.result?.events) ? job.result.events : []
  const segments = events.length > 0 && events.length <= MAX_SEGMENTS
    ? deriveJobProgress({ ...job, status: 'running', result: { events, progress: { stage: 'deliver', total: events.length, completed: events.length } } }).segments
    : []

  return (
    <div className="sp-settled" data-tone={tone} role="status" aria-live="polite">
      <div className="sp-settled-copy">
        <span className="sp-dot" data-tone={tone} aria-hidden="true" />
        <strong>{headline}</strong>
        <span>{jobSummaryText(job)}</span>
      </div>
      {segments.length > 0 && <FuseSegments segments={segments} />}
      <button type="button" className="sp-link" onClick={onDismiss}>
        收起
      </button>
    </div>
  )
}
