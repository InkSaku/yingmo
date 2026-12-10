export const SPARK_PATH = '/tools/spark'

const readingPath = /^\/(?:posts(?:\/[^/]+)?|notes(?:\/[0-9]+)?|album|archive|about|categories(?:\/[^/]+)?|tags(?:\/[^/]+)?|search)\/?$/

function returnUrl(search) {
  const next = new URLSearchParams(search).get('next')
  if (!next?.startsWith('/') || next.startsWith('//')) return null
  try {
    const url = new URL(next, window.location.origin)
    return url.origin === window.location.origin ? url : null
  } catch {
    return null
  }
}

export function sparkDestination(search) {
  const url = returnUrl(search)
  if (url?.pathname === SPARK_PATH || url?.pathname === `${SPARK_PATH}/`) {
    return `${SPARK_PATH}${url.search}${url.hash}`
  }
  return SPARK_PATH
}

export function sparkAccountPath(page, next = SPARK_PATH) {
  const path = `${SPARK_PATH}/${page}`
  return next === SPARK_PATH ? path : `${path}?${new URLSearchParams({ next })}`
}

export function legacyReadingDestination(search) {
  const url = returnUrl(search)
  if (url && readingPath.test(url.pathname)) return `${url.pathname}${url.search}${url.hash}`
  return null
}
