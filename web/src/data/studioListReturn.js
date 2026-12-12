// 从后台列表打开稿件，返回时回到原来的页签和搜索词。只记在当前标签页里，关掉就忘。
const STORAGE_PREFIX = 'yingmo:studio-list:'
const KEPT_PARAMS = ['group', 'q']

function listSearch(search) {
  const source = new URLSearchParams(search)
  const kept = new URLSearchParams()
  for (const name of KEPT_PARAMS) {
    const value = source.get(name)?.trim()
    if (value) kept.set(name, value.slice(0, 100))
  }
  const text = kept.toString()
  return text ? `?${text}` : ''
}

/** 列表每次换页签或搜索词时记一下；网址没写页签时不补，回去仍按默认规则挑页签。 */
export function rememberStudioList(base, search) {
  try {
    sessionStorage.setItem(STORAGE_PREFIX + base, listSearch(search))
  } catch {
    // 存不了就回默认列表。
  }
}

export function studioListPath(base) {
  try {
    return base + listSearch(sessionStorage.getItem(STORAGE_PREFIX + base) ?? '')
  } catch {
    return base
  }
}
