import { useEffect, useState } from 'react'

// 等过的内容到达时显影（D-117）：这一处渲染过等待态、现在内容到了，就在显影期间返回 true。
// 读过的内容直接从缓存排出时从未等过，不显影；显影完撤掉标记，之后翻页加进来的条目不再显影。
export function useArrival(waiting) {
  const [phase, setPhase] = useState(waiting ? 'waiting' : 'idle')
  if (waiting && phase !== 'waiting') setPhase('waiting')
  else if (!waiting && phase === 'waiting') setPhase('arrived')

  useEffect(() => {
    if (phase !== 'arrived') return undefined
    const timer = setTimeout(() => setPhase('idle'), 700)
    return () => clearTimeout(timer)
  }, [phase])

  return phase === 'arrived'
}
