import { useEffect, useState } from 'react'
import { getStudioPosts } from '../api/studio.js'

// 封面翻开、右页的字浮现之前拿到才用，来晚了就不再改动已经能看见的句子。
const READABLE_AFTER = 1300

/** 刚公开的这篇是映墨的第几篇文章。读不到时返回 null，提示照常显示。 */
export function usePublishedOrdinal(enabled) {
  const [ordinal, setOrdinal] = useState(null)

  useEffect(() => {
    if (!enabled) return undefined
    const controller = new AbortController()
    const started = performance.now()
    getStudioPosts('published', 'article', { signal: controller.signal }).then(({ meta }) => {
      const count = meta.groupTotals?.published
      if (!controller.signal.aborted && count > 0 && performance.now() - started < READABLE_AFTER) setOrdinal(count)
    }).catch(() => { /* 篇数只是点缀，读不到就不写。 */ })
    return () => controller.abort()
  }, [enabled])

  return ordinal
}
