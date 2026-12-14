import { api } from './client.js'

// 读取文章附件字节（D-181）：公开阅读页匿名读取支持条件缓存，写作后台携带作者凭据核对草稿附件。
export function getAttachmentBlob(path, { authenticated = false, signal } = {}) {
  return api.get(path, {
    signal,
    responseType: 'blob',
    auth: authenticated,
    cache: authenticated ? 'no-store' : 'no-cache',
  })
}
