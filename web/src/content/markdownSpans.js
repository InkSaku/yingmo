// 写作选区、网页粘贴与着墨层使用相同的记号。公式与后端行内规则一致，避免把金额识别成公式。
export const CODE_SPAN = /(?<![\\`])(`+)(?!`)(.+?)(?<!`)\1(?!`)/
export const MATH_SPAN = /(?<![\\$])\$(?![\s$])(?:\\.|[^$\\\n])+?(?<![\s\\])\$(?![$\d])|(?<!\\)\\\(.+?\\\)/

export function codeFence(text, minimum) {
  const longest = (text.match(/`+/g) || []).reduce((size, run) => Math.max(size, run.length), 0)
  return '`'.repeat(Math.max(minimum, longest + 1))
}

export function codeSpan(text) {
  const fence = codeFence(text, 1)
  // 反引号本身在边缘时加隔离空格，避免和外层记号连在一起。
  const pad = text.startsWith('`') || text.endsWith('`') ? ' ' : ''
  return fence + pad + text + pad + fence
}
