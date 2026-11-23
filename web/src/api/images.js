import { api } from './client.js'

export function getImage(path, signal) {
  return api.get(path, { signal, responseType: 'image' })
}
