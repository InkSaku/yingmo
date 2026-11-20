import { useEffect, useReducer, useState } from 'react'
import { getPostBySlug } from '../api/posts.js'

export function usePost(slug) {
  const [settled, setSettled] = useState(null)
  const [attempt, retry] = useReducer((value) => value + 1, 0)
  const result = settled?.attempt === attempt && (settled.slug === slug || settled.post?.slug === slug)
    ? settled : null

  useEffect(() => {
    if (result) return
    const controller = new AbortController()

    getPostBySlug(slug, { signal: controller.signal }).then(({ data }) => {
      if (!controller.signal.aborted) setSettled({ slug, attempt, post: data })
    }, (error) => {
      if (!controller.signal.aborted) setSettled({ slug, attempt, error })
    })

    return () => controller.abort()
  }, [slug, attempt, result])

  return { post: result?.post, error: result?.error, loading: !result, retry }
}
