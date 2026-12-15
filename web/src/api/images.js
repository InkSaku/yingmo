import { api } from './client.js'

export function isPublicImagePath(path) {
  return /^\/api\/v1\/uploads\/(?:images\/[^/?#]+(?:\/(?:medium|thumbnail))?|files\/[^/?#]+\/thumbnail)$/.test(path)
}

export function getImage(path, signal) {
  const isPublic = isPublicImagePath(path)
  return api.get(path, {
    signal,
    responseType: 'image',
    auth: !isPublic,
    cache: isPublic ? 'no-cache' : 'no-store',
  })
}
