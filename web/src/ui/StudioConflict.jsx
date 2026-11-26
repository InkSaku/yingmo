import { Dialog } from './ExtraControls.jsx'
import { InkArrow } from './InkArrow.jsx'
import { State } from './Primitives.jsx'

export function StudioConflict({ onClose, studio, label = '文章' }) {
  async function choose(keepLocal) {
    if (await studio.resolveConflict(keepLocal)) onClose()
  }
  return (
    <Dialog open dismissible={!studio.saving} onClose={onClose} title={`${label}有新版本`} className="studio-dialog">
      <p className="studio-dialog-copy">这份内容已在另一处更新。使用服务器版本会清除本机修改。保留本机版本会以眼前的内容继续编辑。</p>
      {studio.saveError && <State kind="error">{studio.saveError.message}</State>}
      <div className="studio-dialog-actions">
        <button type="button" className="wood-tool-btn wood-save-btn" disabled={studio.saving} onClick={() => choose(false)}>使用服务器版本</button>
        <button type="button" className="wood-cta" disabled={studio.saving} onClick={() => choose(true)}>
          <span>保留本机版本</span>
          <span className="wood-cta-arrow" aria-hidden="true"><InkArrow size={16} /></span>
        </button>
      </div>
    </Dialog>
  )
}
