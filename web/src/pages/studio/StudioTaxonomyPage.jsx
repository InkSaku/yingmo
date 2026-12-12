import { useCallback, useEffect, useRef, useState } from 'react'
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
import { State } from '../../ui/Primitives.jsx'
import { StudioEditorMark } from '../../ui/StudioEditorMark.jsx'
import { StudioEmptyState } from '../../ui/StudioEmptyState.jsx'
import '../../styles/studio-manage.css'

function TaxonomyRowsSkeleton({ count = 3 }) {
  return (
    <div className="studio-taxonomy-skeleton" role="status" aria-label="正在读取列表">
      {Array.from({ length: count }, (_, idx) => (
        <div key={idx} className="studio-taxonomy-skel-row" aria-hidden="true">
          <div className="studio-taxonomy-skel-main">
            <span className="studio-skeleton-bar is-title" />
            <span className="studio-skeleton-bar is-sub" />
          </div>
          <span className="studio-skeleton-bar is-actions" />
        </div>
      ))}
    </div>
  )
}

export default function StudioTaxonomyPage() {
  const titleRef = useRef(null)
  const [categories, setCategories] = useState([])
  const [catLoading, setCatLoading] = useState(true)
  const [catError, setCatError] = useState('')
  const [notice, setNotice] = useState('')

  const [showTags, setShowTags] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)
  const createToggle = useRef(null)
  const nameInput = useRef(null)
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
  const [allActiveTags, setAllActiveTags] = useState([])
  const [tagLoading, setTagLoading] = useState(true)
  const [tagError, setTagError] = useState('')
  const [tagRefresh, setTagRefresh] = useState(0)

  const [mergeTarget, setMergeTarget] = useState(null)
  const [mergeDest, setMergeDest] = useState(null)
  const [mergeQuery, setMergeQuery] = useState('')
  const [mergeOptions, setMergeOptions] = useState([])
  const [mergeFocusedId, setMergeFocusedId] = useState(null)
  const [mergeLoading, setMergeLoading] = useState(false)
  const [mergeListError, setMergeListError] = useState('')
  const [mergeReason, setMergeReason] = useState('')
  const [mergeBusy, setMergeBusy] = useState(false)
  const [mergeError, setMergeError] = useState('')
  const mergeSearchRef = useRef(null)
  const mergeOptionRefs = useRef(new Map())
  const mergeTerm = mergeQuery.trim()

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
    searchTagOptions({ q: '', limit: 20, signal: controller.signal })
      .then(({ data }) => {
        if (!controller.signal.aborted) {
          setAllActiveTags((data ?? []).filter((item) => item.is_active !== false))
        }
      })
      .catch(() => {})
    return () => controller.abort()
  }, [tagRefresh])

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

  useEffect(() => {
    if (!mergeTarget) return undefined
    const controller = new AbortController()
    let alive = true
    const timer = window.setTimeout(() => {
      if (!alive) return
      setMergeLoading(true)
      setMergeListError('')
      searchTagOptions({ q: mergeTerm, limit: 20, signal: controller.signal })
        .then(({ data }) => {
          if (!alive || controller.signal.aborted) return
          const filtered = (data ?? []).filter((item) => item.id !== mergeTarget.id && item.is_active !== false)
          setMergeOptions(filtered)
          setMergeLoading(false)
        })
        .catch((error) => {
          if (!alive || controller.signal.aborted || error.code === 'REQUEST_ABORTED') return
          setMergeListError(error.message || '暂时无法读取可选目标标签。')
          setMergeLoading(false)
        })
    }, mergeTerm ? 160 : 0)
    return () => {
      alive = false
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [mergeTarget, mergeTerm])

  useEffect(() => {
    if (createOpen) nameInput.current?.focus()
  }, [createOpen])

  function closeCreate() {
    setCreateOpen(false)
    createToggle.current?.focus()
  }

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
      closeCreate()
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

  function openMergeDialog(tag) {
    setMergeTarget(tag)
    setMergeDest(null)
    setMergeQuery('')
    setMergeOptions(allActiveTags.filter((item) => item.id !== tag.id && item.is_active !== false))
    setMergeFocusedId(null)
    setMergeListError('')
    setMergeReason('')
    setMergeError('')
  }

  function updateMergeQuery(value) {
    setMergeQuery(value)
    if (value.trim() === mergeTerm) return
    setMergeOptions([])
    setMergeFocusedId(null)
    setMergeListError('')
    setMergeLoading(true)
  }

  function handleMergeOptionKeyDown(event, index) {
    if (!mergeOptions.length) return
    let next = -1
    if (event.key === 'ArrowDown') next = (index + 1) % mergeOptions.length
    else if (event.key === 'ArrowUp') next = (index - 1 + mergeOptions.length) % mergeOptions.length
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = mergeOptions.length - 1
    if (next < 0) return
    event.preventDefault()
    const targetItem = mergeOptions[next]
    if (targetItem) mergeOptionRefs.current.get(targetItem.id)?.focus()
  }

  async function confirmMerge() {
    if (!mergeTarget || mergeBusy) return
    const targetId = Number(mergeDest?.id)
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
      const sourceName = mergeTarget.name
      const destName = mergeDest?.name || ''
      setMergeTarget(null)
      setMergeDest(null)
      setMergeQuery('')
      setMergeReason('')
      setTagRefresh((v) => v + 1)
      setNotice(`已将「#${sourceName}」合并到「#${destName}」，共迁移 ${data?.moved_posts ?? 0} 篇记录。`)
    } catch (error) {
      setMergeError(error.message || '暂时无法合并标签。')
    } finally {
      setMergeBusy(false)
    }
  }

  const canMergeTags = allActiveTags.length > 1 || tags.filter((item) => item.is_active !== false).length > 1
  const tabbableMergeOption = mergeOptions.find((item) => item.id === mergeFocusedId) ?? mergeOptions[0]

  return (
    <main className="studio-page studio-manage-page studio-taxonomy" id="main" tabIndex={-1}>
      <header className="studio-library-index">
        <h1 ref={titleRef} tabIndex={-1} className="studio-masthead-title">主题</h1>
        <div className="lp-seg studio-group" role="group" aria-label="主题类型">
          <button type="button" className="lp-seg-btn" aria-pressed={!showTags} onClick={() => setShowTags(false)}>
            文章分类 <span className="lp-seg-count">{categories.length}</span>
          </button>
          <button type="button" className="lp-seg-btn" aria-pressed={showTags} onClick={() => setShowTags(true)}>
            标签 <span className="lp-seg-count">{allActiveTags.length}{allActiveTags.length >= 20 ? '+' : ''}</span>
          </button>
        </div>
      </header>

      <div className="studio-taxonomy-pane">
        {notice && <div className="studio-manage-notice"><State kind="ok">{notice}</State></div>}

        <section className="studio-taxonomy-section" hidden={showTags} aria-labelledby="studio-categories-heading">
          <div className="studio-taxonomy-head">
            <h2 id="studio-categories-heading" className="studio-manage-section-title">文章分类</h2>
            <button
              type="button"
              ref={createToggle}
              className="lp-cta studio-cat-toggle"
              aria-expanded={createOpen}
              aria-controls="studio-create-category"
              aria-disabled={creating}
              onClick={() => {
                if (creating) return
                if (createOpen) closeCreate()
                else setCreateOpen(true)
              }}
            >
              <StudioEditorMark name={createOpen ? 'chevron' : 'plus'} size={14} />
              {createOpen ? '收起表单' : '新建分类'}
            </button>
          </div>

          <form
            id="studio-create-category"
            className="studio-cat-create"
            hidden={!createOpen}
            onSubmit={handleCreateCategory}
            onKeyDown={event => {
              if (event.key === 'Escape' && !creating && !event.nativeEvent.isComposing) closeCreate()
            }}
          >
            <div className="studio-cat-create-grid">
              <label className="studio-setting-field">
                <span>新分类名称</span>
                <input
                  ref={nameInput}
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
              <button type="submit" className="lp-cta" disabled={creating || !newName.trim()}>
                <span>{creating ? '正在创建…' : '新建分类'}</span>
                <StudioEditorMark name="right" size={14} />
              </button>
            </div>
          </form>

          {catLoading && <TaxonomyRowsSkeleton count={3} />}
          {!catLoading && catError && (
            <StudioEmptyState
              tone="error"
              compact
              title="分类没加载出来"
              description={catError}
              actions={(
                <button type="button" className="lp-btn" onClick={() => void loadCategories()}>
                  再试一次
                </button>
              )}
            />
          )}
          {!catLoading && !catError && categories.length === 0 && (
            <StudioEmptyState
              compact
              title="还没有启用中的分类"
              description={createOpen ? '填好分类名称和网址标识即可创建。' : '点「新建分类」添加第一个分类。'}
            />
          )}
          {!catLoading && categories.length > 0 && (
            <ul className="studio-taxonomy-list">
              {categories.map((category) => (
                <li key={category.id} className="studio-taxonomy-row">
                  <div className="studio-taxonomy-main">
                    <div className="studio-taxonomy-title">
                      <strong>{category.name}</strong>
                      <code lang="en">/{category.slug}</code>
                      {category.first_used_at && <span className="lp-stamp">已固定网址</span>}
                    </div>
                    {category.description && <p className="studio-taxonomy-desc">{category.description}</p>}
                  </div>
                  <div className="studio-taxonomy-actions">
                    <button
                      type="button"
                      className="lp-row-act"
                      onClick={() => startEditCategory(category)}
                      aria-label={`编辑分类「${category.name}」`}
                    >
                      <span className="lp-row-plate" aria-hidden="true">
                        <StudioEditorMark name="settings" size={14} />
                      </span>
                      <span>编辑</span>
                    </button>
                    <button
                      type="button"
                      className="lp-row-act is-danger"
                      onClick={() => {
                        setDeactivateTarget({ kind: 'category', item: category })
                        setDeactivateReason('')
                        setDeactivateError('')
                      }}
                      aria-label={`停用分类「${category.name}」`}
                    >
                      <span className="lp-row-plate" aria-hidden="true">
                        <StudioEditorMark name="trash" size={14} />
                      </span>
                      <span>停用</span>
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="studio-taxonomy-section" hidden={!showTags} aria-labelledby="studio-tags-heading">
          <div className="studio-taxonomy-head">
            <h2 id="studio-tags-heading" className="studio-manage-section-title">标签整理</h2>
            <div className="lp-search-wrap studio-taxonomy-search">
              <StudioEditorMark name="search" size={14} />
              <input
                type="search"
                aria-label="筛选标签"
                placeholder="搜索标签名…"
                maxLength={80}
                value={tagQuery}
                onChange={(event) => setTagQuery(event.target.value)}
              />
              {tagQuery && (
                <button
                  type="button"
                  className="lp-search-clear"
                  aria-label="清空标签搜索"
                  onClick={() => setTagQuery('')}
                >
                  <StudioEditorMark name="close" size={13} />
                </button>
              )}
            </div>
          </div>

          {tagLoading && <TaxonomyRowsSkeleton count={4} />}
          {!tagLoading && tagError && (
            <StudioEmptyState
              tone="error"
              compact
              title="标签没加载出来"
              description={tagError}
              actions={(
                <button type="button" className="lp-btn" onClick={() => setTagRefresh((v) => v + 1)}>
                  再试一次
                </button>
              )}
            />
          )}
          {!tagLoading && !tagError && tags.length === 0 && (
            <StudioEmptyState
              compact
              title={tagQuery.trim() ? `没有找到包含「${tagQuery.trim()}」的标签` : '还没有标签'}
              description={tagQuery.trim() ? '换个关键词试试。' : '写东西时输入标签名会自动创建。'}
              actions={tagQuery.trim() ? (
                <button type="button" className="lp-btn" onClick={() => setTagQuery('')}>
                  查看全部标签
                </button>
              ) : null}
            />
          )}
          {!tagLoading && tags.length > 0 && (
            <ul className="studio-taxonomy-list">
              {tags.map((tag) => (
                <li key={tag.id} className="studio-taxonomy-row">
                  <div className="studio-taxonomy-main">
                    <div className="studio-taxonomy-title">
                      <strong>#{tag.name}</strong>
                      <code lang="en">/{tag.slug}</code>
                      <span className="studio-taxonomy-count">{tag.visible_post_count ?? 0} 条公开</span>
                      {tag.is_active === false && <span className="lp-stamp is-dashed">已停用</span>}
                    </div>
                  </div>
                  {tag.is_active !== false && (
                    <div className="studio-taxonomy-actions">
                      {canMergeTags && (
                        <button
                          type="button"
                          className="lp-row-act"
                          onClick={() => openMergeDialog(tag)}
                          aria-label={`合并标签「#${tag.name}」`}
                        >
                          <span className="lp-row-plate" aria-hidden="true">
                            <StudioEditorMark name="continue" size={14} />
                          </span>
                          <span>合并到…</span>
                        </button>
                      )}
                      <button
                        type="button"
                        className="lp-row-act is-danger"
                        onClick={() => {
                          setDeactivateTarget({ kind: 'tag', item: tag })
                          setDeactivateReason('')
                          setDeactivateError('')
                        }}
                        aria-label={`停用标签「#${tag.name}」`}
                      >
                        <span className="lp-row-plate" aria-hidden="true">
                          <StudioEditorMark name="trash" size={14} />
                        </span>
                        <span>停用</span>
                      </button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        <footer className="studio-taxonomy-foot">
          <span>分类和标签首次用于已发布的内容后，网址就会固定。</span>
          <Link className="lp-btn" to={showTags ? '/tags' : '/categories'} target="_blank" rel="noopener">
            {showTags ? '查看标签页' : '查看分类页'}
            <StudioEditorMark name="upRight" size={13} />
          </Link>
        </footer>
      </div>

      <Dialog
        open={Boolean(editingCat)}
        dismissible={!editCatBusy}
        onClose={() => setEditingCat(null)}
        title={`编辑分类「${editingCat?.name ?? ''}」`}
        icon={<span className="studio-dialog-plate"><StudioEditorMark name="archive" size={15} /></span>}
        closeIcon={<StudioEditorMark name="close" size={15} />}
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
            <button type="button" className="lp-btn" disabled={editCatBusy} onClick={() => setEditingCat(null)}>
              取消
            </button>
            <button type="submit" className="lp-cta" disabled={editCatBusy}>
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
        icon={<span className="studio-dialog-plate is-danger"><StudioEditorMark name="trash" size={15} /></span>}
        closeIcon={<StudioEditorMark name="close" size={15} />}
        className="studio-dialog"
      >
        <div className="studio-dialog-form">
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
            <button type="button" className="lp-btn" disabled={deactivateBusy} onClick={() => setDeactivateTarget(null)}>
              取消
            </button>
            <button type="button" className="lp-cta is-danger" disabled={deactivateBusy} onClick={confirmDeactivate}>
              <span>{deactivateBusy ? '正在处理…' : '确认停用'}</span>
            </button>
          </div>
        </div>
      </Dialog>

      <Dialog
        open={Boolean(mergeTarget)}
        dismissible={!mergeBusy}
        onClose={() => setMergeTarget(null)}
        title={`合并标签「#${mergeTarget?.name ?? ''}」`}
        icon={<span className="studio-dialog-plate"><StudioEditorMark name="tag" size={15} /></span>}
        closeIcon={<StudioEditorMark name="close" size={15} />}
        className="studio-dialog studio-merge-dialog"
      >
        <div className="studio-dialog-form">
          <p className="studio-dialog-copy">该标签下的所有文章与随记会迁移到目标标签，原标签将自动停用。</p>

          <div className="studio-setting-field">
            <div className="studio-merge-label-row">
              <span>合并到目标标签</span>
              {mergeDest && <span className="lp-stamp is-solid">已选 #{mergeDest.name}</span>}
            </div>
            <div className="lp-search-wrap studio-merge-search-box">
              <StudioEditorMark name="search" size={14} />
              <input
                ref={mergeSearchRef}
                type="search"
                aria-label="筛选目标标签"
                placeholder="输入名称筛选目标标签…"
                maxLength={80}
                value={mergeQuery}
                disabled={mergeBusy}
                onChange={(event) => updateMergeQuery(event.target.value)}
              />
              {mergeQuery && (
                <button
                  type="button"
                  className="lp-search-clear"
                  aria-label="清空目标标签筛选"
                  disabled={mergeBusy}
                  onClick={() => {
                    mergeSearchRef.current?.focus()
                    updateMergeQuery('')
                  }}
                >
                  <StudioEditorMark name="close" size={13} />
                </button>
              )}
            </div>
            {mergeListError && <State kind="error">{mergeListError}</State>}
            {!mergeListError && mergeLoading && mergeOptions.length === 0 && (
              <p className="studio-merge-status" role="status">正在读取可选标签…</p>
            )}
            {!mergeListError && !mergeLoading && mergeOptions.length === 0 && (
              <p className="studio-merge-status">没有匹配的可选目标标签。</p>
            )}
            {mergeOptions.length > 0 && (
              <div className="studio-merge-listbox" role="listbox" aria-label="目标标签列表">
                {mergeOptions.map((item, index) => {
                  const selected = mergeDest?.id === item.id
                  return (
                    <button
                      key={item.id}
                      ref={(el) => {
                        if (el) mergeOptionRefs.current.set(item.id, el)
                        else mergeOptionRefs.current.delete(item.id)
                      }}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      className="studio-merge-option"
                      disabled={mergeBusy}
                      tabIndex={item.id === tabbableMergeOption?.id ? 0 : -1}
                      onFocus={() => setMergeFocusedId(item.id)}
                      onClick={() => {
                        setMergeDest(item)
                        setMergeFocusedId(item.id)
                        setMergeError('')
                      }}
                      onKeyDown={(event) => handleMergeOptionKeyDown(event, index)}
                    >
                      <span className="studio-merge-check" aria-hidden="true" />
                      <span className="studio-merge-option-main">
                        <span className="studio-merge-option-name">#{item.name}</span>
                        <code className="studio-merge-option-slug" lang="en">/{item.slug}</code>
                      </span>
                      <span className="studio-merge-option-count">{item.visible_post_count ?? 0} 条公开</span>
                    </button>
                  )
                })}
              </div>
            )}
          </div>

          <label className="studio-setting-field">
            <span>合并原因</span>
            <input
              maxLength={120}
              value={mergeReason}
              placeholder="例如：同义标签合并"
              disabled={mergeBusy}
              onChange={(e) => { setMergeReason(e.target.value); setMergeError('') }}
            />
          </label>
          {mergeError && <State kind="error">{mergeError}</State>}
          <div className="studio-dialog-actions">
            <button type="button" className="lp-btn" disabled={mergeBusy} onClick={() => setMergeTarget(null)}>
              取消
            </button>
            <button type="button" className="lp-cta" disabled={mergeBusy || !mergeDest} onClick={confirmMerge}>
              <span>{mergeBusy ? '正在合并…' : '确认合并'}</span>
            </button>
          </div>
        </div>
      </Dialog>
    </main>
  )
}
