import { useCallback, useEffect, useRef, useState } from 'react'

const NONE = new Set()

// 好友在页面开着时变成「已送达」，就让小怪物把星星送过去（D-134）。
// 刚送达、星星还在路上的好友记在 incoming 里，名单的星槽和扉页的计数等星星落地再变；
// landed 只保留落地后的一小会儿，用来播放落定动画。首次加载已经送达的好友不飞。
export function useSparkLandings(statusMap, selectedIds, mascotRef) {
  const [seen, setSeen] = useState(statusMap)
  const [incoming, setIncoming] = useState(NONE)
  const [landed, setLanded] = useState(NONE)

  if (statusMap !== seen) {
    setSeen(statusMap)
    const fresh = []
    if (seen && statusMap) {
      for (const [id, status] of statusMap) {
        if (status !== 'delivered' || !selectedIds.has(id)) continue
        if (seen.has(id) && seen.get(id) !== 'delivered') fresh.push(id)
      }
    }
    if (fresh.length > 0) setIncoming((prev) => new Set([...prev, ...fresh]))
  }

  const dispatched = useRef(new Set())
  const timers = useRef(new Set())

  const land = useCallback((id) => {
    dispatched.current.delete(id)
    setIncoming((prev) => {
      if (!prev.has(id)) return prev
      const next = new Set(prev)
      next.delete(id)
      return next
    })
    setLanded((prev) => new Set(prev).add(id))
    const timer = window.setTimeout(() => {
      timers.current.delete(timer)
      setLanded((prev) => {
        if (!prev.has(id)) return prev
        const next = new Set(prev)
        next.delete(id)
        return next
      })
    }, 1400)
    timers.current.add(timer)
  }, [])

  useEffect(() => {
    const ids = [...incoming].filter((id) => !dispatched.current.has(id))
    if (ids.length === 0) return
    ids.forEach((id) => dispatched.current.add(id))
    const mascot = mascotRef.current
    if (mascot) {
      void mascot.deliver(ids)
      return
    }
    const timer = window.setTimeout(() => ids.forEach(land), 0)
    timers.current.add(timer)
  }, [incoming, land, mascotRef])

  useEffect(() => {
    const pending = timers.current
    return () => {
      pending.forEach((timer) => window.clearTimeout(timer))
      pending.clear()
    }
  }, [])

  return { incoming, landed, land }
}
