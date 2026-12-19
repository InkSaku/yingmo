import { useState } from 'react'
import { coverTransferFiles, IMAGE_ACCEPT, readCoverClipboard } from '../data/useStudioUpload.js'
import { StudioImage } from '../media/StudioImage.jsx'

const pasteKey = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘V' : 'Ctrl+V'

export function StudioCoverInput({ ref, onFiles }) {
  return (
    <input ref={ref} type="file" hidden accept={IMAGE_ACCEPT} onChange={(event) => {
      const files = Array.from(event.currentTarget.files)
      event.currentTarget.value = ''
      if (files.length) onFiles(files)
    }} />
  )
}

// 只在题图区域接收粘贴。正文、导语和其他字段继续处理自己的剪贴板内容。
export function StudioCoverTarget({ ref, cover, onFiles, busy, uploader, compact = false }) {
  const [dragging, setDragging] = useState(false)
  const [reading, setReading] = useState(false)
  const uploading = uploader.progress?.target === 'cover'
  const coverRatio = uploading && typeof uploader.progress.ratio === 'number' ? uploader.progress.ratio : null
  const canPaste = Boolean(navigator.clipboard?.read)
  const dropReady = dragging && !busy
  const hint = uploading ? '正在上传题图' : dropReady && (cover ? '松开更换题图' : '松开设为题图')

  function dragOver(event) {
    event.preventDefault()
    event.dataTransfer.dropEffect = busy || reading ? 'none' : 'copy'
    setDragging(!busy && !reading)
  }

  function receive(event) {
    event.preventDefault()
    setDragging(false)
    if (busy || reading) return
    onFiles(coverTransferFiles(event.clipboardData || event.dataTransfer))
  }

  async function pasteImage(event) {
    const button = event.currentTarget
    setReading(true)
    uploader.clearError()
    const { file, error } = await readCoverClipboard(navigator.clipboard)
    setReading(false)
    // 等待系统允许粘贴时，作者可能已经关闭了设置或开始了另一次上传。
    if (!button.getClientRects().length || button.disabled) return
    if (error) uploader.setError(error)
    else onFiles([file])
  }

  return (
    <div
      ref={ref}
      role="group"
      aria-label={`文章题图，拖入一张图片或按 ${pasteKey} 粘贴`}
      title={cover?.original_filename}
      aria-disabled={busy}
      aria-busy={uploading || reading}
      tabIndex={0}
      className={compact ? 'cover-target is-compact' : 'cover-target editor-cover-photo'}
      data-uploading={uploading || undefined}
      data-determinate={coverRatio !== null || undefined}
      style={coverRatio !== null ? { '--cover-upload-ratio': coverRatio } : undefined}
      data-filled={Boolean(cover) || undefined}
      data-dragging={dropReady || undefined}
      onDragEnter={dragOver}
      onDragOver={dragOver}
      onDragLeave={() => setDragging(false)}
      onDrop={receive}
      onPaste={receive}
    >
      {cover && (
        <span className={compact ? 'lp-print-frame editor-setting-cover-image' : 'cover-preview'}
          data-illustration={cover.is_illustration || undefined}>
          <StudioImage media={cover} alt="" thumbnail={compact ? Boolean(cover.manage_thumbnail_path) : !cover.manage_display_path} />
        </span>
      )}
      <span className="cover-target-hint">
        {hint || (
          <>
            <span className="cover-key-hint" aria-hidden="true">
              {(!cover || compact) && <span>拖入图片</span>}
              <span className="cover-paste-hint">点击后按 <kbd>{pasteKey}</kbd> 粘贴</span>
              <span className="cover-paste-ready">按 <kbd>{pasteKey}</kbd> 粘贴{cover ? '更换' : ''}</span>
            </span>
            {canPaste && (
              <button type="button" className="lp-btn cover-touch-paste" disabled={busy}
                onClick={reading ? undefined : pasteImage}>
                {reading ? '正在读取…' : '粘贴图片'}
              </button>
            )}
          </>
        )}
      </span>
    </div>
  )
}
