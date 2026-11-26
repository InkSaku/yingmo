import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  createCategory,
  getCategoryOptions,
  mergeTag,
  searchTagOptions,
  updateCategory,
  updateTag,
} from '../../api/taxonomy.js'
import { articleSlugFromTitle, validArticleSlug } from '../../data/studioSlug.js'
import { Dialog } from '../../ui/ExtraControls.jsx'
import { InkArrow } from '../../ui/InkArrow.jsx'
import { InkDropSticker, State } from '../../ui/Primitives.jsx'
import '../../styles/studio-manage.css'

export default function StudioTaxonomyPage() {
  const [categories, setCategories] = useState([])
  const [catLoading, setCatLoading] = useState(true)
  const [catError, setCatError] = useState('')
  const [notice, setNotice] = useState('')

  const [newName, setNewName] = useState('')
  const [newSlug, setNewSlug] = useState('')
  const [slugTouched, setSlugTouched] = useState(false)
  const [newDesc, setNewDesc] = useState('')
  const [creating, setCreating] = useState(false)
  const [createError, setCreateError] = useState('')

  const [editingCat, setEditingCat] = useState(null)
  const [editCatName, setEditCatName] = useState('')
  const [editCatDesc, setEditCatDesc] = useState('')
  const [editCatSort, setEditCatSort] = useState('0')
  const [editCatBusy, setEditCatBusy] = useState(false)
  const [editCatError, setEditCatError] = useState('')

  const [deactivateTarget, setDeactivateTarget] = useState(null)
  const [deactivateReason, setDeactivateReason] = useState('')
  const [deactivateBusy, setDeactivateBusy] = useState(false)
  const [deactivateError, setDeactivateError] = useState('')

  const [tagQuery, setTagQuery] = useState('')
  const [tags, setTags] = useState([])
  const [tagLoading, setTagLoading] = useState(true)
  const [tagError, setTagError] = useState('')
  const [tagRefresh, setTagRefresh] = useState(0)

  const [mergeTarget, setMergeTarget] = useState(null)
  const [mergeDestId, setMergeDestId] = useState('')
  const [mergeReason, setMergeReason] = useState('')
  const [mergeBusy, setMergeBusy] = useState(false)
  const [mergeError, setMergeError] = useState('')

  const loadCategories = useCallback(async (signal) => {
    setCatLoading(true)
    setCatError('')
    try {
      const { data } = await getCategoryOptions(signal)
      if (!signal?.aborted) setCategories(data ?? [])
    } catch (error) {
      if (!signal?.aborted && error.code !== 'REQUEST_ABORTED') {
        setCatError(error.message || '无法读取分类列表。')
      }
    } finally {
      if (!signal?.aborted) setCatLoading(false)
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    void loadCategories(controller.signal)
    return () => controller.abort()
  }, [loadCategories])

  useEffect(() => {
    if (slugTouched || !newName.trim()) return undefined
    let active = true
    articleSlugFromTitle(newName).then((slug) => {
      if (active) setNewSlug(slug)
    }).catch(() => {})
    return () => { active = false }
  }, [newName, slugTouched])

  useEffect(() => {
    const controller = new AbortController()
    let alive = true
    const q = tagQuery.trim()
    const timer = window.setTimeout(() => {
      if (!alive) return
      setTagLoading(true)
      setTagError('')
      searchTagOptions({ q, limit: 20, signal: controller.signal })
        .then(({ data }) => {
          if (!alive || controller.signal.aborted) return
          setTags(data ?? [])
          setTagLoading(false)
        })
        .catch((error) => {
          if (!alive || controller.signal.aborted || error.code === 'REQUEST_ABORTED') return
          setTagError(error.message || '无法读取标签列表。')
          setTagLoading(false)
        })
    }, q ? 180 : 0)
    return () => {
      alive = false
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [tagQuery, tagRefresh])

  async function handleCreateCategory(event) {
    event.preventDefault()
    if (creating) return
    const name = newName.trim()
    const slug = newSlug.trim().toLowerCase()
    if (!name) {
      setCreateError('请填写分类名称。')
      return
    }
    if (!validArticleSlug(slug)) {
      setCreateError('网址标识需使用小写字母、数字和连字符。')
      return
    }
    setCreating(true)
    setCreateError('')
    setNotice('')
    try {
      const { data } = await createCategory({
        name,
        slug,
        description: newDesc.trim() || null,
      })
      setCategories((prev) => [...prev, data].sort((a, b) => (a.sort_order - b.sort_order) || a.name.localeCompare(b.name, 'zh-CN')))
      setNewName('')
      setNewSlug('')
      setSlugTouched(false)
      setNewDesc('')
      setNotice(`已新建分类「${data.name}」。`)
    } catch (error) {
      setCreateError(error.message || '暂时无法新建分类。')
    } finally {
      setCreating(false)
    }
  }

  function startEditCategory(category) {
    setEditingCat(category)
    setEditCatName(category.name)
    setEditCatDesc(category.description || '')
    setEditCatSort(String(category.sort_order ?? 0))
    setEditCatError('')
  }

  async function submitEditCategory(event) {
    event.preventDefault()
    if (!editingCat || editCatBusy) return
    const name = editCatName.trim()
    const sortOrder = Number.parseInt(editCatSort, 10)
    if (!name) {
      setEditCatError('分类名称不能为空。')
      return
    }
    if (!Number.isInteger(sortOrder)) {
      setEditCatError('排序值需为整数。')
      return
    }
    setEditCatBusy(true)
    setEditCatError('')
    try {
      const { data } = await updateCategory(editingCat.id, {
        name,
        description: editCatDesc.trim() || null,
        sort_order: sortOrder,
      })
      setCategories((prev) => prev
        .map((item) => (item.id === data.id ? data : item))
        .sort((a, b) => (a.sort_order - b.sort_order) || a.name.localeCompare(b.name, 'zh-CN')))
      setEditingCat(null)
      setNotice(`已更新分类「${data.name}」。`)
    } catch (error) {
      setEditCatError(error.message || '暂时无法更新分类。')
    } finally {
      setEditCatBusy(false)
    }
  }

  async function confirmDeactivate() {
    if (!deactivateTarget || deactivateBusy) return
    const reason = deactivateReason.trim()
    if (!reason) {
      setDeactivateError('请简要填写停用原因。')
      return
    }
    setDeactivateBusy(true)
    setDeactivateError('')
    try {
      if (deactivateTarget.kind === 'category') {
        await updateCategory(deactivateTarget.item.id, { is_active: false, reason })
        setCategories((prev) => prev.filter((item) => item.id !== deactivateTarget.item.id))
        setNotice(`已停用分类「${deactivateTarget.item.name}」。`)
      } else {
        await updateTag(deactivateTarget.item.id, { is_active: false, reason })
        setTagRefresh((v) => v + 1)
        setNotice(`已停用标签「#${deactivateTarget.item.name}」。`)
      }
      setDeactivateTarget(null)
      setDeactivateReason('')
    } catch (error) {
      setDeactivateError(error.message || '暂时无法停用，请重试。')
    } finally {
      setDeactivateBusy(false)
    }
  }

  async function confirmMerge(event) {
    event.preventDefault()
    if (!mergeTarget || mergeBusy) return
    const targetId = Number(mergeDestId)
    const reason = mergeReason.trim()
    if (!targetId) {
      setMergeError('请选择要合并到的目标标签。')
      return
    }
    if (!reason) {
      setMergeError('请填写合并原因。')
      return
    }
    setMergeBusy(true)
    setMergeError('')
    try {
      const { data } = await mergeTag(mergeTarget.id, { target_id: targetId, reason })
      setMergeTarget(null)
      setMergeDestId('')
      setMergeReason('')
      setTagRefresh((v) => v + 1)
      setNotice(`已合并标签「#${mergeTarget.name}」，共迁移 ${data?.moved_posts ?? 0} 篇记录。`)
    } catch (error) {
      setMergeError(error.message || '暂时无法合并标签。')
    } finally {
      setMergeBusy(false)
    }
  }

  const mergeCandidates = mergeTarget
    ? tags.filter((item) => item.id !== mergeTarget.id && item.is_active !== false)
    : []

  return (
    <main className="ps-container studio-page studio-manage-page" id="main" tabIndex={-1}>
      <header className="studio-list-heading settle">
        <h1>主题管理</h1>
        <InkDropSticker />
      </header>

      <div className="ps-rule-head studio-manage-bar">
        <p className="ps-muted">管理文章分类与常用标签。首次随发布文章使用后，分类和标签的网址标识会固定下来。</p>
        <div className="studio-manage-links">
          <Link className="wood-tool-btn wood-save-btn" to="/categories" target="_blank" rel="noopener">
            <span>查看分类</span>
            <InkArrow direction="up-right" size={14} />
          </Link>
          <Link className="wood-tool-btn wood-save-btn" to="/tags" target="_blank" rel="noopener">
            <span>查看标签</span>
            <InkArrow direction="up-right" size={14} />
          </Link>
        </div>
      </div>

      {notice && <div className="studio-manage-notice"><State kind="ok">{notice}</State></div>}

      <section className="studio-taxonomy-section" aria-labelledby="studio-categories-heading">
        <div className="studio-taxonomy-head">
          <h2 id="studio-categories-heading" className="ps-h3">文章分类</h2>
          <span className="ps-muted">{categories.length} 个启用中</span>
        </div>

        <form className="studio-cat-create" onSubmit={handleCreateCategory}>
          <div className="studio-cat-create-grid">
            <label className="studio-setting-field">
              <span>新分类名称</span>
              <input
                maxLength={100}
                value={newName}
                placeholder="例如：系统与网络"
                disabled={creating}
                onChange={(event) => {
                  setNewName(event.target.value)
                  setCreateError('')
                }}
              />
            </label>
            <label className="studio-setting-field">
              <span>网址标识（Slug）</span>
              <input
                maxLength={120}
                value={newSlug}
                autoCapitalize="none"
                spellCheck={false}
                placeholder="例如：systems"
                disabled={creating}
                onChange={(event) => {
                  setNewSlug(event.target.value)
                  setSlugTouched(Boolean(event.target.value.trim()))
                  setCreateError('')
                }}
              />
            </label>
          </div>
          <label className="studio-setting-field">
            <span>简介（选填）</span>
            <input
              maxLength={500}
              value={newDesc}
              placeholder="一句话说明这个分类收哪些文章"
              disabled={creating}
              onChange={(event) => setNewDesc(event.target.value)}
            />
          </label>
          {createError && <State kind="error">{createError}</State>}
          <div className="studio-cat-create-actions">
            <button type="submit" className="wood-cta" disabled={creating || !newName.trim()}>
              <span>{creating ? '正在创建…' : '新建分类'}</span>
              <span className="wood-cta-arrow" aria-hidden="true"><InkArrow size={16} /></span>
            </button>
          </div>
        </form>

        {catLoading && <p className="ps-muted" role="status">正在读取分类…</p>}
        {catError && <State kind="error">{catError}</State>}
        {!catLoading && !catError && categories.length === 0 && (
          <State>还没有启用中的分类，可以在上方新建第一个。</State>
        )}
        {!catLoading && categories.length > 0 && (
          <ul className="studio-taxonomy-list">
            {categories.map((category) => (
              <li key={category.id} className="studio-taxonomy-row">
                <div className="studio-taxonomy-main">
                  <div className="studio-taxonomy-title">
                    <strong>{category.name}</strong>
                    <code lang="en">/{category.slug}</code>
                    {category.first_used_at && <span className="wood-stamp-tag">已固定网址</span>}
                  </div>
                  {category.description && <p className="ps-muted">{category.description}</p>}
                </div>
                <div className="studio-taxonomy-actions">
                  <button type="button" className="wood-mini-btn" onClick={() => startEditCategory(category)}>
                    编辑
                  </button>
                  <button
                    type="button"
                    className="wood-mini-btn"
                    onClick={() => {
                      setDeactivateTarget({ kind: 'category', item: category })
                      setDeactivateReason('')
                      setDeactivateError('')
                    }}
                  >
                    停用
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="studio-taxonomy-section" aria-labelledby="studio-tags-heading">
        <div className="studio-taxonomy-head">
          <h2 id="studio-tags-heading" className="ps-h3">标签整理</h2>
          <input
            type="search"
            className="studio-taxonomy-search"
            aria-label="筛选标签"
            placeholder="搜索标签名…"
            maxLength={80}
            value={tagQuery}
            onChange={(event) => setTagQuery(event.target.value)}
          />
        </div>

        {tagLoading && <p className="ps-muted" role="status">正在读取标签…</p>}
        {tagError && <State kind="error">{tagError}</State>}
        {!tagLoading && !tagError && tags.length === 0 && (
          <State>{tagQuery.trim() ? '没有找到匹配的标签。' : '写文章或随记时输入标签名会自动创建。'}</State>
        )}
        {!tagLoading && tags.length > 0 && (
          <ul className="studio-taxonomy-list">
            {tags.map((tag) => (
              <li key={tag.id} className="studio-taxonomy-row">
                <div className="studio-taxonomy-main">
                  <div className="studio-taxonomy-title">
                    <strong>#{tag.name}</strong>
                    <code lang="en">/{tag.slug}</code>
                    <span className="ps-muted">{tag.visible_post_count ?? 0} 条公开</span>
                    {tag.is_active === false && <span className="wood-stamp-tag">已停用</span>}
                  </div>
                </div>
                {tag.is_active !== false && (
                  <div className="studio-taxonomy-actions">
                    {tags.filter((item) => item.is_active !== false).length > 1 && (
                      <button
                        type="button"
                        className="wood-mini-btn"
                        onClick={() => {
                          setMergeTarget(tag)
                          setMergeDestId('')
                          setMergeReason('')
                          setMergeError('')
                        }}
                      >
                        合并到…
                      </button>
                    )}
                    <button
                      type="button"
                      className="wood-mini-btn"
                      onClick={() => {
                        setDeactivateTarget({ kind: 'tag', item: tag })
                        setDeactivateReason('')
                        setDeactivateError('')
                      }}
                    >
                      停用
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <Dialog
        open={Boolean(editingCat)}
        dismissible={!editCatBusy}
        onClose={() => setEditingCat(null)}
        title={`编辑分类「${editingCat?.name ?? ''}」`}
        className="studio-dialog"
      >
        <form className="studio-dialog-form" onSubmit={submitEditCategory}>
          <label className="studio-setting-field">
            <span>分类名称</span>
            <input maxLength={100} value={editCatName} onChange={(e) => setEditCatName(e.target.value)} />
          </label>
          <label className="studio-setting-field">
            <span>简介</span>
            <input maxLength={500} value={editCatDesc} onChange={(e) => setEditCatDesc(e.target.value)} />
          </label>
          <label className="studio-setting-field">
            <span>排序值（数字越小越靠前）</span>
            <input type="number" value={editCatSort} onChange={(e) => setEditCatSort(e.target.value)} />
          </label>
          {editCatError && <State kind="error">{editCatError}</State>}
          <div className="studio-dialog-actions">
            <button type="button" className="wood-tool-btn wood-save-btn" disabled={editCatBusy} onClick={() => setEditingCat(null)}>
              取消
            </button>
            <button type="submit" className="wood-cta" disabled={editCatBusy}>
              <span>{editCatBusy ? '正在保存…' : '保存'}</span>
            </button>
          </div>
        </form>
      </Dialog>

      <Dialog
        open={Boolean(deactivateTarget)}
        dismissible={!deactivateBusy}
        onClose={() => setDeactivateTarget(null)}
        title={`停用${deactivateTarget?.kind === 'category' ? '分类' : '标签'}「${deactivateTarget?.item?.name ?? ''}」`}
        className="studio-dialog"
      >
        <p className="studio-dialog-copy">停用后该主题会从公开索引中隐藏，已有内容本身不会被删除。</p>
        <label className="studio-setting-field">
          <span>停用原因</span>
          <input
            maxLength={120}
            value={deactivateReason}
            placeholder="例如：合并归类 / 暂不使用"
            onChange={(e) => {
              setDeactivateReason(e.target.value)
              setDeactivateError('')
            }}
          />
        </label>
        {deactivateError && <State kind="error">{deactivateError}</State>}
        <div className="studio-dialog-actions">
          <button type="button" className="wood-tool-btn wood-save-btn" disabled={deactivateBusy} onClick={() => setDeactivateTarget(null)}>
            取消
          </button>
          <button type="button" className="wood-cta wood-cta--danger" disabled={deactivateBusy} onClick={confirmDeactivate}>
            <span>{deactivateBusy ? '正在处理…' : '确认停用'}</span>
          </button>
        </div>
      </Dialog>

      <Dialog
        open={Boolean(mergeTarget)}
        dismissible={!mergeBusy}
        onClose={() => setMergeTarget(null)}
        title={`合并标签「#${mergeTarget?.name ?? ''}」`}
        className="studio-dialog"
      >
        <form className="studio-dialog-form" onSubmit={confirmMerge}>
          <p className="studio-dialog-copy">该标签下的所有文章与随记会迁移到目标标签，原标签将自动停用。</p>
          <label className="studio-setting-field">
            <span>合并到目标标签</span>
            <select value={mergeDestId} onChange={(e) => { setMergeDestId(e.target.value); setMergeError('') }}>
              <option value="">请选择目标标签</option>
              {mergeCandidates.map((item) => (
                <option key={item.id} value={item.id}>#{item.name}（{item.visible_post_count ?? 0} 条公开）</option>
              ))}
            </select>
          </label>
          <label className="studio-setting-field">
            <span>合并原因</span>
            <input
              maxLength={120}
              value={mergeReason}
              placeholder="例如：同义标签合并"
              onChange={(e) => { setMergeReason(e.target.value); setMergeError('') }}
            />
          </label>
          {mergeError && <State kind="error">{mergeError}</State>}
          <div className="studio-dialog-actions">
            <button type="button" className="wood-tool-btn wood-save-btn" disabled={mergeBusy} onClick={() => setMergeTarget(null)}>
              取消
            </button>
            <button type="submit" className="wood-cta" disabled={mergeBusy}>
              <span>{mergeBusy ? '正在合并…' : '确认合并'}</span>
            </button>
          </div>
        </form>
      </Dialog>
    </main>
  )
}
