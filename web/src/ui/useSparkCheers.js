import { useEffect, useRef } from 'react'
import { ACTIVE_JOB_STATUSES } from '../data/spark.js'

// 用户在页面上亲手做成一件事，值班的角色比个大拇指（D-134）；各自说自己的台词（D-140）。
// 只认页面开着时发生的变化：打开页面时已经是这个状态的，不演。
export function useSparkCheers(settledJob, data, mascotRef) {
  const autoOn = data ? Boolean(data.config?.auto_run_enabled) : null
  const bound = data?.bound
  const wasBound = useRef(bound)
  const firstSync = useRef(null)
  useEffect(() => {
    // 扫码后先同步，等这一次同步成功再庆祝。备用导入没有同步任务。
    if (bound && wasBound.current === false) {
      firstSync.current = data.jobs?.find((job) =>
        job.source === 'auto_bind' && ACTIVE_JOB_STATUSES.has(job.status)
      )?.id
      if (!firstSync.current) mascotRef.current?.cheer('bind')
    }
    wasBound.current = bound
  }, [bound, data, mascotRef])

  const lastJob = useRef(null)
  useEffect(() => {
    if (!settledJob || lastJob.current === settledJob.id) return
    lastJob.current = settledJob.id
    if (settledJob.kind === 'dry_run' && settledJob.status === 'succeeded') {
      mascotRef.current?.cheer('check')
    } else if (settledJob.kind === 'sync' && settledJob.status === 'succeeded') {
      mascotRef.current?.cheer(settledJob.id === firstSync.current ? 'bind' : 'sync')
    }
  }, [settledJob, mascotRef])

  // autoOn 为 null 表示还没拿到数据。
  const prevAuto = useRef(autoOn)
  useEffect(() => {
    if (autoOn === true && prevAuto.current === false) mascotRef.current?.cheer('auto')
    prevAuto.current = autoOn
  }, [autoOn, mascotRef])
}
