import { getAlbumPhotos } from '../api/album.js'
import { useCursorPages } from './useCursorPages.js'

export function useAlbum(initialSize) {
  return useCursorPages(getAlbumPhotos, 12, initialSize)
}
