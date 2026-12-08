import { getAlbumPhotos } from '../api/album.js'
import { useCursorPages } from './useCursorPages.js'

// 牌盘需要整卷照片的元数据才能首尾相接，一页取 48 张；接口单页上限 100。
const PAGE_SIZE = 48

export function useAlbum(initialSize) {
  const first = Number.isSafeInteger(initialSize) ? Math.max(PAGE_SIZE, initialSize) : PAGE_SIZE
  return useCursorPages(getAlbumPhotos, PAGE_SIZE, first, { cacheKey: 'album' })
}

export function useAlbumPreview() {
  const { items, loading, reload } = useCursorPages(getAlbumPhotos, 1)
  return { photo: items[0], loading, reload }
}
