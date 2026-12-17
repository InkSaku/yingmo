export const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
export const photoEase = (element) => getComputedStyle(element).getPropertyValue('--ps-ease-out').trim()
// 翻面有分量：起手慢，过了侧面再落下。发布小书的封面和相册的照片共用（D-193、D-196）。
export const TURN = 'cubic-bezier(.5, 0, .22, 1)'
