export function scrollArticleContent(event) {
  if (event.defaultPrevented || event.target !== event.currentTarget
    || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return

  const scroller = event.currentTarget
  if (scroller.scrollWidth <= scroller.clientWidth) return
  event.preventDefault()
  scroller.scrollLeft += event.key === 'ArrowLeft' ? -40 : 40
}
