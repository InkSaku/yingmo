import { useLayoutEffect, useRef, useState } from 'react'

// 拼音候选只参与当前输入框的排版。保存、离开补存和其他字段的更新只读已确认的值。
// 部分安卓输入法会漏发 compositionend，或在未发 compositionstart 时直接发 isComposing=true；
// 用失焦和后续非组字输入收尾，避免 marked 滞留导致草稿停止同步。
export function stepDraftInput(state, action) {
  const { marked, composing, lastCommitted } = state
  if (action.type === 'start') {
    return { marked: action.text, composing: true, lastCommitted, commit: null }
  }
  if (action.type === 'change') {
    const active = action.isComposing ?? composing
    if (active) return { marked: action.text, composing: true, lastCommitted, commit: null }
    const changed = action.text !== lastCommitted
    return {
      marked: null,
      composing: false,
      lastCommitted: changed ? action.text : lastCommitted,
      commit: changed ? action.text : null,
    }
  }
  if (action.type === 'end') {
    const changed = action.text !== lastCommitted
    return {
      marked: null,
      composing: false,
      lastCommitted: changed ? action.text : lastCommitted,
      commit: changed ? action.text : null,
    }
  }
  if (action.type === 'blur') {
    if (!composing && marked === null) return { ...state, commit: null }
    const changed = action.text !== lastCommitted
    return {
      marked: null,
      composing: false,
      lastCommitted: changed ? action.text : lastCommitted,
      commit: changed ? action.text : null,
    }
  }
  return { ...state, commit: null }
}

export function useDraftInput(value, commit, afterInput) {
  const [draft, setDraft] = useState(null)
  const [tracked, setTracked] = useState(value)
  const stateRef = useRef({ marked: null, composing: false, lastCommitted: value })

  if (value !== tracked) {
    setTracked(value)
    if (draft && !draft.composing) setDraft(null)
  }

  useLayoutEffect(() => {
    stateRef.current.lastCommitted = value
    if (!stateRef.current.composing) stateRef.current.marked = null
  }, [value])

  function apply(action) {
    const next = stepDraftInput(stateRef.current, action)
    stateRef.current = { marked: next.marked, composing: next.composing, lastCommitted: next.lastCommitted }
    setDraft(next.marked === null ? null : { text: next.marked, composing: next.composing })
    if (next.commit !== null) commit(next.commit)
  }

  return {
    value: draft?.text ?? value,
    onCompositionStart(event) {
      apply({ type: 'start', text: event.currentTarget.value })
    },
    onChange(event) {
      apply({ type: 'change', text: event.currentTarget.value, isComposing: event.nativeEvent?.isComposing })
      afterInput?.()
    },
    onCompositionEnd(event) {
      apply({ type: 'end', text: event.currentTarget.value })
      afterInput?.()
    },
    onBlur(event) {
      apply({ type: 'blur', text: event.currentTarget.value })
    },
  }
}
