import { useCallback, useEffect, useRef, useState } from 'react'
import {
  getSparkNotifications,
  getSparkUnreadCount,
  markAllSparkNotificationsRead,
  markSparkNotificationRead,
} from '../api/spark.js'

export function useSparkNotifications() {
  const [unreadCount, setUnreadCount] = useState(0)
  const [items, setItems] = useState([])
  const [page, setPage] = useState(1)
  const [pagination, setPagination] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  const mountedRef = useRef(true)
  const listControllerRef = useRef(null)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      listControllerRef.current?.abort()
    }
  }, [])

  const refreshUnread = useCallback(async ({ signal } = {}) => {
    try {
      const response = await getSparkUnreadCount({ signal })
      if (signal?.aborted || !mountedRef.current) return
      setUnreadCount(Number(response.data?.unread_count || 0))
    } catch {
      // 未读数失败不阻断工作台
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    void refreshUnread({ signal: controller.signal })
    return () => controller.abort()
  }, [refreshUnread])

  const loadPage = useCallback(async (targetPage = 1) => {
    listControllerRef.current?.abort()
    const controller = new AbortController()
    listControllerRef.current = controller
    setLoading(true)
    setError('')
    try {
      const response = await getSparkNotifications({ page: targetPage, pageSize: 20, signal: controller.signal })
      if (controller.signal.aborted || !mountedRef.current) return
      setItems(Array.isArray(response.data) ? response.data : [])
      setPagination(response.meta?.pagination ?? null)
      setPage(targetPage)
    } catch (failure) {
      if (controller.signal.aborted || !mountedRef.current || failure?.code === 'REQUEST_ABORTED') return
      setError(failure.message || '读取回执失败，请稍后重试。')
    } finally {
      if (!controller.signal.aborted && mountedRef.current) setLoading(false)
    }
  }, [])

  const markRead = useCallback(async (id) => {
    setBusy(`read-${id}`)
    setError('')
    try {
      const response = await markSparkNotificationRead(id)
      if (!mountedRef.current) return
      setItems((prev) => prev.map((item) => (item.id === id ? response.data : item)))
      await refreshUnread()
    } catch (failure) {
      if (mountedRef.current) setError(failure.message || '标记已读失败。')
    } finally {
      if (mountedRef.current) setBusy('')
    }
  }, [refreshUnread])

  const markAllRead = useCallback(async () => {
    setBusy('read-all')
    setError('')
    try {
      await markAllSparkNotificationsRead()
      if (!mountedRef.current) return
      const nowIso = new Date().toISOString()
      setItems((prev) => prev.map((item) => (item.is_read ? item : { ...item, is_read: true, read_at: nowIso })))
      setUnreadCount(0)
    } catch (failure) {
      if (mountedRef.current) setError(failure.message || '标记全部已读失败。')
    } finally {
      if (mountedRef.current) setBusy('')
    }
  }, [])

  return {
    unreadCount,
    items,
    page,
    pagination,
    loading,
    error,
    busy,
    refreshUnread,
    loadPage,
    markRead,
    markAllRead,
  }
}
