import { useEffect, useId, useMemo, useState } from 'react'
import { searchTagOptions } from '../api/taxonomy.js'
import { MAX_POST_TAGS, MAX_TAG_LENGTH, normalizeTagName, selectedTagNames, tagKey } from '../data/taxonomy.js'
import { StudioEditorMark } from './StudioEditorMark.jsx'
import { WritingLines } from './StudioWaiting.jsx'

export function StudioTagPicker({ value = [], onChange, disabled = false, initialTags = [], active = true }) {
  const helpId = useId()
  const [query, setQuery] = useState('')
  const [retry, setRetry] = useState(0)
  const [known, setKnown] = useState(() => Object.fromEntries(initialTags.map((tag) => [tagKey(tag.name), tag])))
  const [result, setResult] = useState(null)

  const names = useMemo(() => selectedTagNames(value), [value])
  const normalized = normalizeTagName(query)
  const request = useMemo(() => (active ? { query: normalized, retry } : null), [active, normalized, retry])

  useEffect(() => {
    if (!request) return undefined
    const controller = new AbortController()
    const { query } = request
    const timer = window.setTimeout(() => {
      searchTagOptions({ q: query, limit: query ? 20 : 10, signal: controller.signal })
        .then(({ data }) => {
          if (controller.signal.aborted) return
          const items = data ?? []
          setKnown((prev) => ({ ...prev, ...Object.fromEntries(items.map((tag) => [tagKey(tag.name), tag])) }))
          setResult({ request, items, error: '' })
        })
        .catch((error) => {
          if (controller.signal.aborted || error.code === 'REQUEST_ABORTED') return
          setResult({ request, items: [], error: error.message || '标签暂时无法读取。' })
        })
    }, query ? 180 : 0)

    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [request])

  const current = result?.request === request ? result : null
  const items = current?.items ?? []
  const loading = active && !current
  const exact = items.find((tag) => tagKey(tag.name) === tagKey(normalized))
  const isSelected = (name) => names.some((item) => tagKey(item) === tagKey(name))
  const full = names.length >= MAX_POST_TAGS
  const blocked = full && Boolean(normalized) && !isSelected(exact?.name || normalized)

  function addNames(rawText) {
    if (disabled) return
    const incoming = selectedTagNames(rawText)
    if (!incoming.length) return
    let next = [...names]
    const left = []
    for (const candidate of incoming) {
      if (candidate.length > MAX_TAG_LENGTH) continue
      const match = items.find((tag) => tagKey(tag.name) === tagKey(candidate)) ?? known[tagKey(candidate)]
      if (match?.is_active === false) continue
      const canonical = match?.name || candidate
      if (next.some((item) => tagKey(item) === tagKey(canonical))) continue
      if (next.length >= MAX_POST_TAGS) left.push(candidate)
      else next = [...next, canonical]
    }
    if (next.length !== names.length) onChange(next)
    // 超出上限没加进去的留在输入框里，等作者移除几个再回车。
    setQuery(left.join('，'))
  }

  function toggleTag(name) {
    if (disabled) return
    if (isSelected(name)) {
      onChange(names.filter((item) => tagKey(item) !== tagKey(name)))
      return
    }
    if (full) return
    onChange([...names, normalizeTagName(name)])
    setQuery('')
  }

  function handleKeyDown(event) {
    if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return
    if (event.key === 'Enter' || event.key === ',' || event.key === '，') {
      if (!normalized) return
      event.preventDefault()
      if (exact?.is_active === false) return
      addNames(exact?.name || normalized)
    } else if (event.key === 'Backspace' && !query && names.length > 0 && !disabled) {
      onChange(names.slice(0, -1))
    }
  }

  const canCreate = Boolean(
    normalized
    && !loading
    && !disabled
    && !full
    && exact?.is_active !== false
    && !(exact && isSelected(exact.name)),
  )

  return (
    <div className="studio-tag-picker">
      <div className="studio-tag-input-row">
        <span className="studio-tag-hash" aria-hidden="true">#</span>
        <input
          type="text"
          className="studio-tag-input"
          aria-label="搜索或新建标签"
          aria-describedby={helpId}
          maxLength={MAX_TAG_LENGTH}
          disabled={disabled}
          value={query}
          placeholder="输入标签名，按回车添加"
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={handleKeyDown}
        />
        {normalized && (
          <button
            type="button"
            className="lp-btn is-sm"
            disabled={!canCreate}
            onClick={() => addNames(exact?.name || normalized)}
          >
            {exact ? (isSelected(exact.name) ? '已选' : '选择') : '添加'}
          </button>
        )}
      </div>

      <div className="studio-tag-meta" id={helpId} aria-live="polite">
        <span data-blocked={blocked || undefined}>
          {blocked
            ? `最多 ${MAX_POST_TAGS} 个标签，先移除一个再添加。`
            : loading
              ? '正在搜索标签…'
              : current?.error
                ? current.error
                : exact?.is_active === false
                  ? '该标签已停用，请换一个名称。'
                  : exact
                    ? `已有标签 · ${exact.visible_post_count ?? 0} 条公开`
                    : normalized
                      ? `按回车新建「${normalized}」`
                      : `已选 ${names.length} / ${MAX_POST_TAGS} 个标签${full ? '，已到上限' : ''}`}
        </span>
        {current?.error && !blocked && (
          <button type="button" className="lp-btn is-sm" disabled={disabled} onClick={() => setRetry((v) => v + 1)}>
            重试
          </button>
        )}
      </div>

      {names.length > 0 && (
        <ul className="studio-tag-selected" aria-label="已选标签">
          {names.map((name) => {
            const info = known[tagKey(name)]
            const inactive = info?.is_active === false
            return (
              <li key={tagKey(name)} className={`studio-tag-chip${inactive ? ' is-inactive' : ''}`}>
                <span>#{name}{inactive ? '（已停用）' : ''}</span>
                <button
                  type="button"
                  className="studio-tag-remove"
                  disabled={disabled}
                  aria-label={`移除标签 ${name}`}
                  onClick={() => toggleTag(name)}
                >
                  <StudioEditorMark name="close" size={13} />
                </button>
              </li>
            )
          })}
        </ul>
      )}

      {loading && <WritingLines local className="is-suggestions" lines={[38, 65]} label="正在匹配标签" />}
      {items.length > 0 && (
        <div className="studio-tag-suggestions" aria-label="常用与匹配标签">
          {items.map((tag) => {
            const picked = isSelected(tag.name)
            const unavailable = !picked && (full || tag.is_active === false)
            return (
              <button
                key={tag.id}
                type="button"
                className="studio-tag-option"
                aria-pressed={picked}
                disabled={disabled || unavailable}
                onClick={() => toggleTag(tag.name)}
              >
                <span className="studio-tag-option-name">{!picked && '#'}{tag.name}</span>
                <small>{tag.is_active === false ? '已停用' : `${tag.visible_post_count ?? 0}`}</small>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
