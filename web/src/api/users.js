import { api } from './client.js'

export function getAuthorProfile(signal) {
  return api.get('/users/author', { signal, auth: false })
}

export function getMySettings(signal) {
  return api.get('/users/me/settings', { signal })
}

export function updateMyProfile(fields) {
  return api.patch('/users/me', fields)
}
