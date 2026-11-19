import { useEffect, useState } from 'react'
import { fetchHomeCollections } from '../api/home.js'

const empty = { items: [], error: null, retrying: false }

export function useHomeCollections(enabled) {
  const [state, setState] = useState(empty)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!enabled) return undefined
    const controller = new AbortController()
    fetchHomeCollections({ signal: controller.signal }).then(
      (items) => {
        if (!controller.signal.aborted) setState({ ...empty, items: items ?? [] })
      },
      (error) => {
        if (!controller.signal.aborted) setState({ ...empty, error })
      },
    )
    return () => controller.abort()
  }, [attempt, enabled])

  function retry() {
    if (state.retrying) return
    setState((current) => ({ ...current, retrying: true }))
    setAttempt((current) => current + 1)
  }

  return { ...state, retry }
}
