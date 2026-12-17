import { downloadStudioFile } from '../api/studio.js'

// 写作后台核对附件：草稿里的文件要带作者凭据才取得到，所以先下载再交给浏览器保存或打开（D-179、D-181）。
export async function saveStudioFile(file) {
  const { data } = await downloadStudioFile(file.path)
  const url = URL.createObjectURL(data)
  const link = document.createElement('a')
  link.href = url
  link.download = file.filename
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

export async function openStudioFileInTab(file) {
  // 标签页要在点击的当下开好，下载完再开会被浏览器拦下。带 noopener 拿不到这一页，所以开好后再断开。
  const tab = window.open('', '_blank')
  if (!tab) throw new Error('浏览器拦下了新标签页，请允许弹出窗口后再试。')
  tab.opener = null
  tab.document.title = file.filename
  try {
    const { data } = await downloadStudioFile(file.path)
    const blob = file.mime_type === 'application/pdf' && data.type !== 'application/pdf'
      ? new Blob([data], { type: 'application/pdf' })
      : data
    const url = URL.createObjectURL(blob)
    tab.location.replace(url)
    setTimeout(() => URL.revokeObjectURL(url), 5 * 60_000)
  } catch (error) {
    tab.close()
    throw error
  }
}
