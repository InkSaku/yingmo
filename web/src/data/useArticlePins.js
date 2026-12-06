import { useEffect, useRef, useState } from 'react'
import { getStudioArticlePins, setStudioArticlePin } from '../api/studio.js'

export function useArticlePins(enabled) {
  const [state, setState] = useState({ items: null, error: null })
  const [pendingId, setPendingId] = useState(null)
  const [changeError, setChangeError] = useState('')
  const [attempt, setAttempt] = useState(0)
  const activeRead = useRef(null)

  function reload() {
    setState((current) => ({ ...current, error: null }))
    setAttempt((value) => value + 1)
  }

  useEffect(() => {
    if (!enabled) return undefined
    const controller = new AbortController()
    activeRead.current = controller
    getStudioArticlePins(controller.signal)
      .then(({ data }) => {
        if (!controller.signal.aborted) setState({ items: data, error: null })
      })
      .catch((error) => {
        if (!controller.signal.aborted) setState((current) => ({ ...current, error }))
      })
    return () => controller.abort()
  }, [enabled, attempt])

  async function change(id, pinned) {
    if (!enabled || pendingId !== null || state.items === null) return false
    setPendingId(id)
    setChangeError('')
    try {
      const { data } = await setStudioArticlePin(id, pinned)
      activeRead.current?.abort()
      setState({ items: data, error: null })
      return true
    } catch (error) {
      setChangeError(error.message || '暂时无法修改置顶，请重试。')
      reload()
      return false
    } finally {
      setPendingId(null)
    }
  }

  return { ...state, pendingId, changeError, change, reload }
}
