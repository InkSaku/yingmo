import { JOB_KIND_LABELS, jobElapsed, jobSummaryText } from '../data/spark.js'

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

function activeDetailFor(job, workerOnline, queueBusy, elapsed) {
  const progress = job.result?.progress
  const total = Number(progress?.total || 0)
  const completed = Number(progress?.completed || 0)
  const currentName = String(progress?.current_name || '').trim()

  if (job.status === 'queued') {
    if (!workerOnline) return '后台暂未连接，恢复在线后会自动开始处理。'
    if (queueBusy) return `排队等待前一任务完成 · 已等待 ${elapsed}`
    return `已进入队列 · 等待 ${elapsed}`
  }

  if (total > 0) {
    if (currentName) return `正在处理 ${currentName} · ${completed} / ${total}`
    return `已完成 ${completed} / ${total}`
  }

  const runningCopy = {
    sync: '正在读取抖音私信联系人列表…',
    harvest: '正在逐位读取好友抖音号…',
    dry_run: '正在检查聊天会话与输入框，不会发送消息…',
    send: '正在逐位发送问候并核对页面回执…',
  }
  return runningCopy[job.kind] || '正在执行任务…'
}

export function SparkActiveTaskCard({
  job,
  workerOnline,
  queueBusy,
  now,
  busy,
  onCancelJob,
}) {
  const elapsed = jobElapsed(job, now)
  const progress = job.result?.progress
  const total = Number(progress?.total || 0)
  const completed = Math.min(total, Number(progress?.completed || 0))
  const hasRatio = job.status === 'running' && total > 0
  const percent = hasRatio ? Math.max(8, Math.round((completed / total) * 100)) : null
  const title = STAGE_TITLES[job.status]?.[job.kind] || `${JOB_KIND_LABELS[job.kind] || '任务'}进行中`
  const detail = activeDetailFor(job, workerOnline, queueBusy, elapsed)

  return (
    <div className="sp-fuse" role="status" aria-live="polite" data-state={job.status}>
      <div className="sp-fuse-head">
        <div className="sp-fuse-copy">
          <div className="sp-fuse-title">
            <span className="sp-fuse-pulse" aria-hidden="true" />
            <strong>{title}</strong>
          </div>
          <p>{detail}</p>
        </div>
        <button
          type="button"
          className="sp-link sp-link--danger"
          disabled={Boolean(busy)}
          onClick={() => onCancelJob(job.id)}
        >
          {busy === `cancel-${job.id}` ? '正在取消…' : '取消任务'}
        </button>
      </div>

      <div className="sp-fuse-meta">
        <span>{workerOnline ? '自动更新' : '等待后台重连'}</span>
        <span>{hasRatio ? `${completed} / ${total}` : elapsed}</span>
      </div>

      <div
        className={`sp-fuse-rail${percent == null ? ' is-indeterminate' : ''}`}
        aria-hidden="true"
      >
        <span className="sp-fuse-fill" style={percent != null ? { width: `${percent}%` } : undefined} />
      </div>
    </div>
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
    cancelled: '任务已取消',
    skipped: '本次任务已跳过',
  }[job.status] || '任务已结束'

  return (
    <div className="sp-settled" data-tone={tone} role="status" aria-live="polite">
      <div className="sp-settled-copy">
        <span className="sp-dot" data-tone={tone} aria-hidden="true" />
        <strong>{headline}</strong>
        <span>{jobSummaryText(job)}</span>
      </div>
      <button type="button" className="sp-link" onClick={onDismiss}>
        收起
      </button>
    </div>
  )
}
