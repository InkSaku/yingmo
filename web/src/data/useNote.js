import { useEffect, useReducer, useState } from 'react'
import { getNote } from '../api/notes.js'

export function useNote(id) {
  const [settled, setSettled] = useState(null)
  const [attempt, retry] = useReducer((value) => value + 1, 0)
  const result = settled && settled.id === id && settled.attempt === attempt ? settled : null

  useEffect(() => {
    if (!id) return
    const controller = new AbortController()
    getNote(id, controller.signal).then(({ data }) => {
      if (!controller.signal.aborted) setSettled({ id, attempt, note: data })
    }, (error) => {
      if (!controller.signal.aborted) setSettled({ id, attempt, error })
    })
    return () => controller.abort()
  }, [id, attempt])

  return { note: result?.note, error: result?.error, loading: Boolean(id && !result), retry }
}
