import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { anthologyFlipKeys } from '../data/postsStream.js'
import { prefersReducedMotion } from './photoMotion.js'

const PENDING_DELAY = 180
const EXIT_MS = 120
const MOVE_MS = 320
const INK_MS = 360
const FADE = 'posts-category-fade'
const MOVE = 'posts-category-move'
const INK = 'posts-category-ink'
const paperEase = (element) => getComputedStyle(element).getPropertyValue('--posts-ease-paper').trim()

export function usePostsCategoryPending(request) {
  const [announced, setAnnounced] = useState(null)

  useEffect(() => {
    if (!request) return undefined
    const timer = window.setTimeout(() => setAnnounced(request), PENDING_DELAY)
    return () => window.clearTimeout(timer)
  }, [request])

  return request !== null && announced === request
}

function cancelAnimation(element, id) {
  element.getAnimations?.().find((animation) => animation.id === id)?.cancel()
}

function cancelCategoryAnimations(scope) {
  for (const animation of scope.getAnimations?.({ subtree: true }) ?? []) {
    if (animation.id.startsWith('posts-category-')) animation.cancel()
  }
}

function placeInk(tabs, first) {
  const ink = tabs?.querySelector('.posts-tab-ink')
  const tab = tabs?.querySelector('.posts-tab[aria-pressed="true"]')
  if (!ink || !tab) return

  const group = tabs.getBoundingClientRect()
  const target = tab.getBoundingClientRect()
  const left = target.left - group.left
  const top = target.bottom - group.top - 1
  const width = target.width
  const closeTo = (property, target) => Math.abs(parseFloat(ink.style[property]) - target) < 0.1
  if (closeTo('left', left) && closeTo('top', top) && closeTo('width', width)) return

  cancelAnimation(ink, INK)
  Object.assign(ink.style, { left: `${left}px`, top: `${top}px`, width: `${width}px` })
  tabs.dataset.ink = ''
  // Multiline tabs place the line directly on the new row.
  if (!first?.width || Math.abs(top - first.top) > 1 || !width) return

  const start = first.left - group.left
  const end = start + first.width
  const right = left + width
  const movesRight = left + width / 2 >= start + first.width / 2
  const stretchLeft = movesRight ? start + (left - start) * 0.3 : left
  const stretchRight = movesRight ? right : end + (right - end) * 0.3
  const frame = (l, r, offset) => ({
    transform: `translateX(${l - left}px) scaleX(${Math.max(0, r - l) / width})`,
    offset,
  })
  ink.animate([frame(start, end, 0), frame(stretchLeft, stretchRight, 0.55), frame(left, right, 1)], {
    id: INK,
    duration: INK_MS,
    easing: paperEase(tabs),
  })
}

function readItems(scope) {
  return new Map(Array.from(scope.querySelectorAll('[data-posts-flip-key]'), (element) => [
    element.dataset.postsFlipKey, element,
  ]))
}

function addColophon(scope, items) {
  const colophon = scope.querySelector('.posts-colophon-zone')
  if (colophon) items.set('colophon', colophon)
  return items
}

function inView(element, top) {
  const { top: start, bottom } = element.getBoundingClientRect()
  return Math.min(bottom, window.innerHeight) - Math.max(start, top) >= 24
}

function playList(scope, positions, easing) {
  const items = addColophon(scope, readItems(scope))
  for (const element of items.values()) cancelAnimation(element, MOVE)
  const destinations = Array.from(items, ([key, element]) => ({ key, element, rect: element.getBoundingClientRect() }))

  for (const { key, element, rect } of destinations) {
    const first = positions.get(key)
    if (!first) {
      if (key === 'colophon' || element.contains(document.activeElement)) continue
      element.animate([{ opacity: 0 }, { opacity: 1 }], {
        id: FADE, duration: MOVE_MS * 0.55, delay: MOVE_MS * 0.45, easing, fill: 'backwards',
      })
      continue
    }
    const x = Math.max(-rect.left, Math.min(first.left - rect.left, document.documentElement.clientWidth - rect.right))
    const y = first.top - rect.top
    if (Math.abs(x) < 0.5 && Math.abs(y) < 0.5) continue
    element.animate([{ translate: `${x}px ${y}px` }, { translate: '0px 0px' }], {
      id: MOVE, duration: MOVE_MS, easing,
    })
  }
}

function fadeFromCurrent(element, target, easing) {
  const opacity = Number(getComputedStyle(element).opacity)
  cancelAnimation(element, FADE)
  return element.animate([{ opacity }, { opacity: target }], {
    id: FADE,
    duration: EXIT_MS * Math.abs(target - opacity),
    easing,
    fill: target === 0 ? 'forwards' : 'none',
  })
}

const articleId = (element) => element.dataset.postId ?? element.dataset.openPostId

function restoreArticleFocus(scope, previous, postId) {
  const active = document.activeElement
  if (!previous || (active !== document.body && active !== previous)) return
  if (previous.isConnected && articleId(previous) === postId) {
    if (active !== previous) previous.focus({ preventScroll: true })
    return
  }

  let link
  if (postId) {
    const id = CSS.escape(postId)
    const selector = `a:is([data-post-id="${id}"], [data-open-post-id="${id}"])`
    link = scope.querySelector(`.posts-anthology ${selector}`) ?? scope.querySelector(selector)
  }
  const target = link ?? scope.querySelector('.posts-tab[aria-pressed="true"]') ?? scope.querySelector('.posts-ruler-title')
  target?.focus({ preventScroll: true })
}

export function usePostsCategoryTransition({ root, categories, shownCategory, incoming, requestedCategory, animate, commit }) {
  const beforeCommit = useRef(null)

  useLayoutEffect(() => {
    const scope = root.current
    const tabs = scope?.querySelector('.posts-tabs')
    if (!tabs) return undefined
    const sync = () => placeInk(tabs)
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(sync)
    observer?.observe(tabs)
    for (const tab of tabs.querySelectorAll('.posts-tab')) observer?.observe(tab)
    window.addEventListener('resize', sync)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', sync)
    }
  }, [categories, root])

  // Runs after the page restores the location of the ruler.
  useLayoutEffect(() => {
    const scope = root.current
    const frame = beforeCommit.current?.category === shownCategory ? beforeCommit.current : null
    if (frame) beforeCommit.current = null
    const tabs = scope.querySelector('.posts-tabs')
    const motion = frame?.motion && !prefersReducedMotion()
    if (frame && (!motion || !frame.positions)) cancelCategoryAnimations(scope)
    placeInk(tabs, motion ? frame.ink : null)
    if (!frame) return

    restoreArticleFocus(scope, frame.focus, frame.postId)
    if (!motion) return
    const easing = paperEase(scope)
    if (frame.positions) playList(scope, frame.positions, easing)
    const count = scope.querySelector('.posts-sup--title')
    if (count && count.textContent !== frame.count) {
      cancelAnimation(count, FADE)
      count.animate([{ opacity: 0.5, translate: '0px 4px' }, { opacity: 1, translate: '0px 0px' }], {
        id: FADE, duration: 192, easing,
      })
    }
  }, [categories, root, shownCategory])

  useLayoutEffect(() => {
    if (incoming.category === shownCategory || incoming.category !== requestedCategory) return undefined

    const scope = root.current
    const motion = animate && typeof scope.animate === 'function' && !prefersReducedMotion()
    const items = motion ? readItems(scope) : new Map()
    const nextKeys = new Set(motion ? anthologyFlipKeys(incoming.blocks) : [])
    const headerBottom = scope.querySelector('.site-header')?.getBoundingClientRect().bottom ?? 0
    // Without a shared item on screen, keep the list readable and switch it directly.
    const moveList = [...items].some(([key, element]) => nextKeys.has(key) && inView(element, headerBottom))
    const easing = motion ? paperEase(scope) : undefined
    const exits = moveList
      ? [...items].filter(([key]) => !nextKeys.has(key)).map(([, element]) => ({
        element, animation: fadeFromCurrent(element, 0, easing),
      }))
      : []
    let cancelled = false
    let committed = false

    function finish() {
      if (cancelled) return
      const tabs = scope.querySelector('.posts-tabs')
      const mark = tabs?.querySelector('.posts-tab-ink')?.getBoundingClientRect()
      const focus = document.activeElement?.closest('.posts-main') ? document.activeElement : null
      beforeCommit.current = {
        category: incoming.category,
        motion,
        ink: mark ? { left: mark.left, width: mark.width, top: mark.top - tabs.getBoundingClientRect().top } : null,
        count: scope.querySelector('.posts-sup--title')?.textContent,
        focus,
        postId: focus ? articleId(focus) : null,
        positions: moveList
          ? new Map(Array.from(addColophon(scope, readItems(scope)), ([key, element]) => [key, element.getBoundingClientRect()]))
          : null,
      }
      committed = true
      commit(incoming)
    }

    if (exits.length) {
      Promise.all(exits.map(({ animation }) => animation.finished.catch(() => {}))).then(() => {
        if (!cancelled) flushSync(finish)
      })
    } else finish()

    return () => {
      cancelled = true
      for (const { element, animation } of exits) {
        if (!committed && element.isConnected && !prefersReducedMotion()) fadeFromCurrent(element, 1, easing)
        else animation.cancel()
      }
    }
  }, [animate, commit, incoming, requestedCategory, root, shownCategory])

  useEffect(() => {
    const scope = root.current
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)')
    function stopMoving() {
      if (preference.matches) cancelCategoryAnimations(scope)
    }
    preference.addEventListener('change', stopMoving)
    return () => preference.removeEventListener('change', stopMoving)
  }, [root])
}
