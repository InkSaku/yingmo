import { api } from './client.js'

// 访客首页的目次：公开内容的数量与日期，不需要登录（D-109）。
export function getHomeContents({ signal } = {}) {
  return api.get('/home/contents', { signal, auth: false })
}
