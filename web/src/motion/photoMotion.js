export const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
export const photoEase = (element) => getComputedStyle(element).getPropertyValue('--ps-ease-out').trim()
// 相册保留原来的翻面曲线（D-196）。小书沿书脊弯曲，另算每一段的角度（D-206）。
export const TURN = 'cubic-bezier(.5, 0, .22, 1)'
