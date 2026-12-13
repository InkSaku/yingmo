import { useEffect, useRef } from 'react'

// 相册可能一次返回多张原图。一次只解码一张，预览留下小尺寸像素，上传仍用原文件。
const SIDE = 256
let decoding = Promise.resolve()

async function paintPreview(canvas, file, signal) {
  if (signal.aborted) return
  let image
  let url
  try {
    if (typeof createImageBitmap === 'function') {
      image = await createImageBitmap(file, { resizeWidth: SIDE })
    } else {
      image = new Image()
      url = URL.createObjectURL(file)
      image.src = url
      await image.decode()
    }
    if (signal.aborted) return
    const { width, height } = image
    const size = Math.min(width, height)
    canvas.getContext('2d').drawImage(image, (width - size) / 2, (height - size) / 2, size, size, 0, 0, SIDE, SIDE)
  } catch {
    // 浏览器解码不了的格式仍交给服务端判断，保留原位的照片状态和操作。
  } finally {
    image?.close?.()
    if (url) URL.revokeObjectURL(url)
  }
}

export function NotePhotoPreview({ file }) {
  const preview = useRef(null)
  useEffect(() => {
    const canvas = preview.current
    const controller = new AbortController()
    decoding = decoding.then(() => paintPreview(canvas, file, controller.signal))
    return () => {
      controller.abort()
      canvas.getContext('2d')?.clearRect(0, 0, SIDE, SIDE)
    }
  }, [file])
  return <canvas ref={preview} width={SIDE} height={SIDE} aria-hidden="true" />
}
