// 还没对上焦的字（D-201）：按真实的字号、行高和折行先排出来，虚得读不出内容，到了原地对上焦。
// 假字只放在属性里，由伪元素显示：不进读屏和复制，也不会让宋体子集多取字。
const GALLEY = '雨停以后街灯一盏盏亮起来我把白天拍的照片摊在桌上慢慢挑有一张虚了窗边那杯茶还冒着热气远处的山只剩一道影子舍不得扔就夹进了本子里等哪天再翻出来看看'

export function Soft({ chars = 8, turn = 0, block = false, className = '' }) {
  const from = (turn * 11) % GALLEY.length
  return (
    <span className={`soft${block ? ' soft--block' : ''} ${className}`.trim()} aria-hidden="true"
      data-soft={(GALLEY + GALLEY + GALLEY).slice(from, from + chars)}
      style={{ '--turn': turn, '--soft-width': `${chars}em` }} />
  )
}
