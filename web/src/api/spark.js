import { api } from './client.js'

export function getSparkOverview({ signal } = {}) {
  return api.get('/spark', { signal })
}

export function getSparkSummary({ signal } = {}) {
  return api.get('/spark/summary', { signal })
}

export function saveSparkConfig(patch) {
  return api.put('/spark/config', patch)
}

export function saveSparkContacts(entries) {
  return api.put('/spark/contacts', { entries })
}

export function uploadSparkCredentials(file) {
  const body = new FormData()
  body.append('file', file)
  return api.post('/spark/credentials', body)
}

export function unbindSparkAccount() {
  return api.delete('/spark/credentials')
}

export function downloadSparkLoginHelper({ signal } = {}) {
  return api.get('/spark/login-helper', { signal, responseType: 'blob' })
}

export function createSparkLoginSession({ forceNew = false } = {}) {
  return api.post('/spark/login-sessions', forceNew ? { force_new: true } : {})
}

export function getSparkLoginQr(sessionId, { signal } = {}) {
  return api.get(`/spark/login-sessions/${encodeURIComponent(sessionId)}/qr`, { signal, responseType: 'image' })
}

export function getSparkLoginVerification(sessionId, { signal } = {}) {
  return api.get(`/spark/login-sessions/${encodeURIComponent(sessionId)}/verification`, { signal, responseType: 'image' })
}

export function sendSparkLoginInteraction(sessionId, payload) {
  return api.post(`/spark/login-sessions/${encodeURIComponent(sessionId)}/interaction`, payload)
}

export function confirmSparkLoginSession(sessionId) {
  return api.post(`/spark/login-sessions/${encodeURIComponent(sessionId)}/confirm`, {})
}

export function cancelSparkLoginSession(sessionId) {
  return api.post(`/spark/login-sessions/${encodeURIComponent(sessionId)}/cancel`, {})
}

export function createSparkJob(kind, requestId) {
  return api.post('/spark/jobs', { kind, request_id: requestId })
}

export function cancelSparkJob(jobId) {
  return api.post(`/spark/jobs/${encodeURIComponent(jobId)}/cancel`, {})
}

export function getSparkNotifications({ page = 1, pageSize = 20, signal } = {}) {
  const params = new URLSearchParams({ page: String(page), page_size: String(pageSize) })
  return api.get(`/spark/notifications?${params.toString()}`, { signal })
}

export function getSparkUnreadCount({ signal } = {}) {
  return api.get('/spark/notifications/unread-count', { signal })
}

export function markSparkNotificationRead(notificationId) {
  return api.post(`/spark/notifications/${notificationId}/read`, {})
}

export function markAllSparkNotificationsRead() {
  return api.post('/spark/notifications/read-all', {})
}
