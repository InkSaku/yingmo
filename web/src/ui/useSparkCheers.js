import { useEffect, useRef } from 'react'

// 用户在页面上亲手做成一件事，值班的角色比个大拇指（D-134）；各自说自己的台词（D-140）。
// 只认页面开着时发生的变化：打开页面时已经是这个状态的，不演。
export function useSparkCheers(settledJob, autoOn, mascotRef) {
  const lastJob = useRef(null)
  useEffect(() => {
    if (!settledJob || lastJob.current === settledJob.id) return
    lastJob.current = settledJob.id
    if (settledJob.kind === 'dry_run' && settledJob.status === 'succeeded') {
      mascotRef.current?.cheer('check')
    } else if (settledJob.kind === 'sync' && settledJob.status === 'succeeded') {
      mascotRef.current?.cheer('sync')
    }
  }, [settledJob, mascotRef])

  // autoOn 为 null 表示还没拿到数据。
  const prevAuto = useRef(autoOn)
  useEffect(() => {
    if (autoOn === true && prevAuto.current === false) mascotRef.current?.cheer('auto')
    prevAuto.current = autoOn
  }, [autoOn, mascotRef])
}
