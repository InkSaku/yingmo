import { useCallback, useRef, useState } from 'react'

export function fieldError(field, message) {
  const error = new Error(message)
  error.field = field
  return error
}

export function useAccountAction() {
  const pending = useRef(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  const clear = useCallback(() => setError(null), [])

  const run = useCallback(async (action) => {
    if (pending.current) return
    pending.current = true
    setBusy(true)
    setError(null)
    try {
      await action()
    } catch (failure) {
      setError(failure)
    } finally {
      pending.current = false
      setBusy(false)
    }
  }, [])

  return { busy, error, clear, run }
}
