import { downloadStudioFile } from '../api/studio.js'

// 写作后台核对附件：草稿里的文件要带作者凭据才取得到，所以先下载再交给浏览器保存（D-179）。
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
