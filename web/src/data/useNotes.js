import { getNotes } from '../api/notes.js'
import { useCursorPages } from './useCursorPages.js'

export function useNotes(initialSize = 12) {
  return useCursorPages(getNotes, 12, initialSize, { cacheKey: 'notes' })
}
