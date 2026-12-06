import { useCallback, useEffect, useRef, useState } from 'react'
import {
  getSparkLoginQr,
  getSparkLoginVerification,
  sendSparkLoginInteraction,
} from '../api/spark.js'

/**
 * 读取登录二维码 PNG Blob，并在关闭、换码、换会话或卸载时立即释放 Blob URL。
 */
export function useSparkQrImage(session, enabled) {
  const waiting = Boolean(enabled && session?.status === 'waiting_scan' && session?.has_qr && session?.id)
  const sessionId = waiting ? session.id : ''
  const version = waiting ? `${session.id}:${session.qr_updated_at || ''}` : ''

  const [state, setState] = useState({ version: '', url: '', error: '' })

  useEffect(() => {
    if (!waiting || !sessionId || !version) return undefined
    const controller = new AbortController()
    let objectUrl = ''

    void getSparkLoginQr(sessionId, { signal: controller.signal })
      .then((result) => {
        if (controller.signal.aborted) return
        objectUrl = URL.createObjectURL(result.data)
        setState({ version, url: objectUrl, error: '' })
      })
      .catch((failure) => {
        if (controller.signal.aborted || failure?.code === 'REQUEST_ABORTED' || failure?.code === 'SESSION_CHANGED') return
        setState({ version, url: '', error: failure.message || '二维码暂时无法读取。' })
      })

    return () => {
      controller.abort()
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [waiting, sessionId, version])

  if (!waiting) return { url: '', error: '', loading: false }
  const current = state.version === version
  return {
    url: current ? state.url : '',
    error: current ? state.error : '',
    loading: !current,
  }
}

/**
 * 轮询抖音官方二次验证实时画面并透出修订号、输入序号与待处理状态，支持向后端发送点击/拖拽/数字/按键/滚动交互。
 */
export function useSparkVerification(sessionId, enabled) {
  const [screen, setScreen] = useState(null)
  const [error, setError] = useState('')
  const [sending, setSending] = useState(false)

  const screenRef = useRef(null)
  const sendingRef = useRef(false)
  const pointerActiveRef = useRef(false)

  const setPointerActive = useCallback((active) => {
    pointerActiveRef.current = active
  }, [])

  useEffect(() => {
    if (!enabled || !sessionId) {
      screenRef.current = null
      return undefined
    }

    const controller = new AbortController()
    let timer = null
    let currentUrl = ''

    const poll = async () => {
      try {
        const result = await getSparkLoginVerification(sessionId, { signal: controller.signal })
        if (controller.signal.aborted) return
        if (pointerActiveRef.current || sendingRef.current) return

        const nextUrl = URL.createObjectURL(result.data)
        const revision = result.headers?.get('X-Spark-Revision') || ''
        const sequence = Number(result.headers?.get('X-Spark-Input-Sequence') || 0)
        const pending = result.headers?.get('X-Spark-Input-Pending') === '1'

        if (screenRef.current && revision === screenRef.current.revision && sequence < screenRef.current.sequence) {
          URL.revokeObjectURL(nextUrl)
          return
        }

        const previousUrl = currentUrl
        currentUrl = nextUrl
        const next = { url: nextUrl, revision, sequence, pending }
        screenRef.current = next
        setScreen(next)
        setError('')
        if (previousUrl) URL.revokeObjectURL(previousUrl)
      } catch (failure) {
        if (controller.signal.aborted || failure?.code === 'REQUEST_ABORTED' || failure?.code === 'SESSION_CHANGED') return
        setError(failure.message || '暂时无法读取官方登录画面。')
      } finally {
        if (!controller.signal.aborted) {
          timer = window.setTimeout(poll, 1500)
        }
      }
    }

    void poll()

    return () => {
      controller.abort()
      window.clearTimeout(timer)
      if (currentUrl) URL.revokeObjectURL(currentUrl)
      screenRef.current = null
      setScreen(null)
      setError('')
    }
  }, [sessionId, enabled])

  const sendAction = useCallback(async (action) => {
    const current = screenRef.current
    if (!current || current.pending || sendingRef.current || !sessionId) return { ok: false }
    sendingRef.current = true
    setSending(true)
    setError('')
    try {
      const result = await sendSparkLoginInteraction(sessionId, {
        revision: current.revision,
        sequence: current.sequence,
        action,
      })
      if (screenRef.current?.revision === current.revision) {
        const updated = {
          ...screenRef.current,
          sequence: Number(result.data?.sequence ?? current.sequence + 1),
          pending: true,
        }
        screenRef.current = updated
        setScreen(updated)
      }
      return { ok: true }
    } catch (failure) {
      setError(failure.message || '操作未能提交，请待画面刷新后重试。')
      return { ok: false, error: failure.message }
    } finally {
      sendingRef.current = false
      setSending(false)
    }
  }, [sessionId])

  return {
    screen,
    error,
    sending,
    sendAction,
    setPointerActive,
  }
}
