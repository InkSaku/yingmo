import { api } from './client.js'

export function requestRegistration(email) {
  return api.post('/auth/register', { email }, { auth: false })
}

export function confirmRegistration(token, username, password) {
  return api.post('/auth/email-verification/confirm', { token, username, password }, { auth: false })
}

export function requestPasswordReset(email) {
  return api.post('/auth/password-reset/request', { email }, { auth: false })
}
