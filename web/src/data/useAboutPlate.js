import { useEffect, useState } from 'react'
import { getAlbumPhotos } from '../api/album.js'
import { photoCaption } from './albumLayout.js'
import { monthDayPair, photoSourceTitle } from './feedFormat.js'

const EMPTY_PLATE = {
  photo: null,
  label: '',
  dateText: '',
}

function trimPlateLabel(raw) {
  const clean = String(raw || '').trim()
  if (!clean) return '照片'
  const chars = Array.from(clean)
  return chars.length > 14 ? `${chars.slice(0, 13).join('')}…` : clean
}

export function useAboutPlate() {
  const [plate, setPlate] = useState(EMPTY_PLATE)

  useEffect(() => {
    const controller = new AbortController()
    let active = true

    getAlbumPhotos({ pageSize: 1, signal: controller.signal })
      .then(({ data }) => {
        if (!active || controller.signal.aborted) return
        const first = Array.isArray(data) ? data[0] : null
        if (!first) {
          setPlate(EMPTY_PLATE)
          return
        }
        const caption = photoCaption(first) || photoSourceTitle(first.post)
        const pair = monthDayPair(first.created_at)
        setPlate({
          photo: first,
          label: trimPlateLabel(caption),
          dateText: pair ? `${pair.month}.${pair.day}` : '',
        })
      })
      .catch(() => {
        if (active && !controller.signal.aborted) setPlate(EMPTY_PLATE)
      })

    return () => {
      active = false
      controller.abort()
    }
  }, [])

  return plate
}
