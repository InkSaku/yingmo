export const NOTEBOOK_ACCEPT = '.ipynb,application/x-ipynb+json'
export const MAX_NOTEBOOK_BYTES = 40 * 1024 * 1024
export const MAX_NOTEBOOK_BODY_BYTES = (1 << 24) - 1

export function isNotebookFile(file) {
  return Boolean(file) && (/\.ipynb$/i.test(file.name || '') || String(file.type || '').startsWith('application/x-ipynb'))
}
