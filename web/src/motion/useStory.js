import { useEffect } from 'react'
import { mountStory } from './story-motion.js'

// 把 story-motion 装到 ref 指向的根元素上；组件卸载（路由切走）时整套收掉。
// options 只在挂载时读一次，传模块级常量即可。
export function useStory(ref, options) {
  useEffect(() => {
    const root = ref.current
    if (!root) return undefined
    return mountStory(root, options)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ref])
}
