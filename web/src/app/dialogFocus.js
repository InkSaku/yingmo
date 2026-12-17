export function cycleDialogFocus(event) {
  const controls = [...event.currentTarget.querySelectorAll('button, a[href], [tabindex="0"]')]
    .filter((element) => !element.disabled && element.tabIndex >= 0 && element.getClientRects().length > 0
      && getComputedStyle(element).visibility !== 'hidden')
  const first = controls[0]
  const last = controls.at(-1)
  const active = document.activeElement
  const target = event.shiftKey ? (active === first && last) : (active === last && first)
  if (!target) return
  event.preventDefault()
  target.focus({ preventScroll: true })
}
