export const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
export const photoEase = (element) => getComputedStyle(element).getPropertyValue('--ps-ease-out').trim()
