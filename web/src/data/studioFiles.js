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
  const popup = window.open('', '_blank', 'noopener')
  try {
    const { data } = await downloadStudioFile(file.path)
    const blob = file.mime_type === 'application/pdf' && data.type !== 'application/pdf'
      ? new Blob([data], { type: 'application/pdf' })
      : data
    const url = URL.createObjectURL(blob)
    if (popup && !popup.closed) popup.location.replace(url)
    else window.open(url, '_blank', 'noopener')
    setTimeout(() => URL.revokeObjectURL(url), 5 * 60_000)
  } catch (error) {
    if (popup && !popup.closed) popup.close()
    throw error
  }
}
