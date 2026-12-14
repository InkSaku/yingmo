import { api } from './client.js'

export function requestRegistration(email, next) {
  return api.post('/auth/register', { email, next }, { auth: false })
}

export function requestPasswordReset(email, next) {
  return api.post('/auth/password-reset/request', { email, next }, { auth: false })
}
