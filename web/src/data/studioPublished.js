import { cleanPlainExcerpt } from './feedFormat.js'

const FENCED_CODE = /^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^ {0,3}\1[^\n]*$|(?![\s\S]))/gm
const DISPLAY_MATH = /\$\$[\s\S]*?\$\$/g
// 标题、表格、分隔线、脚注定义和 HTML 行都不是一句话。
const NOT_PROSE = /^\s*(?:#{1,6}\s|\||<|\[\^?[^\]]+\]:|(?:[-*_]\s*){3,}$|=+\s*$)/

function plainLine(line) {
  return line
    .replace(/\[\[ym-(?:media|file):\d+\]\]/g, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/^\s*(?:>\s?|[-*+]\s+(?:\[[ xX]\]\s+)?|\d{1,9}[.)]\s+)+/, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\[\^[^\]]+\]/g, '')
    .replace(/<[^>]+>/g, '')
    .replace(/(`+)(.+?)\1/g, '$2')
    .replace(/(\*\*|__|~~)(?=\S)(.+?)\1/g, '$2')
    .replace(/(^|[^*\w])\*(?=\S)([^*]+?)\*(?!\*)/g, '$1$2')
    .replace(/\\([\\`*_{}[\]()#+\-.!$|~>])/g, '$1')
}

// 发布提示左页的那句话：写了导语用导语，否则取正文里第一段能读的文字。带公式的段落跳过，免得露出 LaTeX。
export function publishedLead({ summary, body, content_format: format } = {}) {
  const written = String(summary || '').trim()
  if (written) return written.replace(/\s+/g, ' ')
  const text = String(body || '').replace(/\r\n?/g, '\n')
  if (format === 'plain') return cleanPlainExcerpt(text.split(/\n\s*\n/).find(part => part.trim())).slice(0, 200)
  for (const block of text.replace(FENCED_CODE, '\n\n').replace(DISPLAY_MATH, '\n\n').split(/\n\s*\n/)) {
    const prose = block.split('\n').filter(line => !NOT_PROSE.test(line)).map(plainLine).join('\n')
    if (/(?<!\\)\$[^$\n]+\$/.test(prose)) continue
    const lead = cleanPlainExcerpt(prose)
    if (lead) return lead.slice(0, 200)
  }
  return ''
}

// 已发布的稿子换了可见范围：opened 是从仅自己改成公开，closed 是收回来。没换就返回 null（D-194）。
export function audienceChange(post, visibility) {
  if (post?.status !== 'published' || post.visibility === visibility) return null
  return visibility === 'public' ? 'opened' : 'closed'
}

// 取提交时的状态。保存草稿、没有改动时点保存，都不算更新了文章。
export function articleSaveFeedback(post, visibility, { mode, dirty }) {
  if (mode === 'publish' || mode === 'verify') return 'published'
  if (mode !== 'manual' || !dirty || post?.status !== 'published') return null
  return audienceChange(post, visibility) ?? 'updated'
}

// 串了前后篇的文章改可见范围，整串一起生效。
export function seriesCount(post) {
  const others = post?.continuation?.chain_posts?.length ?? 0
  return others ? others + 1 : 0
}
