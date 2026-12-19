import { useEffect, useState } from 'react'
import { getStudioPosts } from '../api/studio.js'

/** 刚公开的这篇是映墨的第几篇文章。读不到时返回 null，提示照常显示。 */
export function usePublishedOrdinal(enabled, coverTime) {
  const [ordinal, setOrdinal] = useState(null)

  useEffect(() => {
    if (!enabled) return undefined
    const controller = new AbortController()
    // 只在封面停留时补上篇数，内页露出以后不再改字。
    const started = performance.now()
    getStudioPosts('published', 'article', { signal: controller.signal }).then(({ meta }) => {
      const count = meta.groupTotals?.published
      if (!controller.signal.aborted && count > 0 && performance.now() - started < coverTime) setOrdinal(count)
    }).catch(() => { /* 篇数只是点缀，读不到就不写。 */ })
    return () => controller.abort()
  }, [enabled, coverTime])

  return ordinal
}
