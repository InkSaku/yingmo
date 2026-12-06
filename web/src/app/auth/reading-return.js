const readingPath = /^\/(?:posts(?:\/[^/]+)?|notes(?:\/[0-9]+)?|album|archive|about|categories(?:\/[^/]+)?|tags(?:\/[^/]+)?|search|tools\/spark)\/?$/

export function readingDestination(search) {
  const next = new URLSearchParams(search).get('next')
  if (!next?.startsWith('/')) return '/posts'
  try {
    const url = new URL(next, window.location.origin)
    if (url.origin === window.location.origin && readingPath.test(url.pathname)) {
      return `${url.pathname}${url.search}${url.hash}`
    }
  } catch { /* Use the article list if the incoming address is malformed. */ }
  return '/posts'
}

export function accountPage(path, next) {
  return next === '/posts' ? path : `${path}?${new URLSearchParams({ next })}`
}
