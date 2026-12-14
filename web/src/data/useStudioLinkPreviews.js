import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { refreshStudioLinkPreviews } from '../api/studio.js'

const NO_PREVIEWS = []
// 可能单独成段的链接：一行只有一个网址，或只有一个 [文字](网址)。宽松匹配，排不排成预览由后端定。
const CANDIDATE_LINE = /^[ \t]*(?:<?https?:\/\/\S+?>?|\[[^\]\n]*\]\((?:https?:\/\/|\/posts\/)[^)\s]+(?:\s+"[^"\n]*")?\))[ \t]*$/gm

function candidateKey(body) {
  const lines = body.match(CANDIDATE_LINE)
  return lines ? [...new Set(lines.map((line) => line.trim()))].sort().join('\n') : ''
}

/**
 * 写作后台的链接预览（D-180）：正文里的链接有增减时，停笔片刻把正文交给后端，
 * 没抓过的网址由后端现在抓并存下，校样随即换成读者会看到的样子。
 */
export function useStudioLinkPreviews(body, format, online) {
  const key = useMemo(() => (format === 'markdown' ? candidateKey(body) : ''), [body, format])
  const bodyRef = useRef(body)
  const [previews, setPreviews] = useState(NO_PREVIEWS)

  useLayoutEffect(() => {
    bodyRef.current = body
  }, [body])

  useEffect(() => {
    if (!key || !online) return undefined
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      try {
        const { data } = await refreshStudioLinkPreviews(bodyRef.current, controller.signal)
        if (!controller.signal.aborted && Array.isArray(data)) setPreviews(data)
      } catch {
        // 抓不到时校样照旧显示域名和网址，下次正文的链接变动再试。
      }
    }, 800)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [key, online])

  return key ? previews : NO_PREVIEWS
}
