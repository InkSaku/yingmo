import { api } from './client.js'

export function isPublicImagePath(path) {
  return /^\/api\/v1\/uploads\/images\/[^/?#]+(?:\/thumbnail)?$/.test(path)
}

export function getImage(path, signal) {
  return api.get(path, { signal, responseType: 'image', auth: !isPublicImagePath(path) })
}
