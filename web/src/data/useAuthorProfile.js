import { useCallback, useEffect, useState } from 'react'
import { getAuthorProfile } from '../api/users.js'

export function useAuthorProfile() {
  const [state, setState] = useState({ profile: null, loading: true, error: null })
  const [attempt, setAttempt] = useState(0)

  const retry = useCallback(() => {
    setAttempt((value) => value + 1)
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    let active = true

    Promise.resolve().then(() => {
      if (active) setState((prev) => ({ ...prev, loading: true, error: null }))
    })

    getAuthorProfile(controller.signal)
      .then(({ data }) => {
        if (!active || controller.signal.aborted) return
        setState({ profile: data, loading: false, error: null })
      })
      .catch((error) => {
        if (!active || controller.signal.aborted || error.code === 'REQUEST_ABORTED') return
        setState({ profile: null, loading: false, error })
      })

    return () => {
      active = false
      controller.abort()
    }
  }, [attempt])

  return { ...state, retry }
}
