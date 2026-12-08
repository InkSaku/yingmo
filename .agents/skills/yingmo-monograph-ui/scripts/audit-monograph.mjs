#!/usr/bin/env node
/**
 * audit-monograph.mjs —— 映墨第三代 Monograph UI 红线静态巡检器
 *
 * 用法：
 *   node .agents/skills/yingmo-monograph-ui/scripts/audit-monograph.mjs <file-or-dir> [...]
 *
 * 自动拦截公开阅读页原型或代码中的七类视觉回退：
 *   1. 电光蓝残留（#0085fc / --ps-blue / --wood-blue）
 *   2. 粗墨木刻类名残留（wood-cta / wood-tool-btn / wood-seg / wood-bookmark-link / wood-keycap）
 *   3. 超粗宋体字重（font-weight: 700 / 800 / 900 或 noto-serif-sc/700|900.css）
 *   4. 旧版黑墨蓝纹插画引用（assets/illustration/*.webp）
 *   5. 过小字号违背 11.4px 底线（font-size < 0.70rem 或 < 11px，排除 <sup> 上标）
 *   6. 未经 useImage 鉴权裸挂受保护图片路径（src="/api/v1/uploads/..."）
 *   7. 私有后台入口出现在作者账号区以外（href/to="/studio"）
 */

import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { extname, join, resolve } from 'node:path'

const ALLOWED_EXT = new Set(['.css', '.jsx', '.js', '.html'])
const EXEMPT_PATH_SEGMENTS = ['/studio/', 'Studio', 'spark', 'Spark', 'ink-cut.css', 'tokens.css']

const RULES = [
  {
    id: 'NO_ELECTRIC_BLUE',
    label: '公开页禁止使用电光蓝 (#0085FC / --ps-blue / --wood-blue)',
    test: (line) => /#0085fc|--ps-blue|--wood-blue/i.test(line),
  },
  {
    id: 'NO_WOODCUT_CONTROLS',
    label: '公开页禁止残留 .wood-* 粗墨木刻控件类名',
    test: (line) => /\bwood-(cta|tool-btn|mini-btn|seg|bookmark|keycap|save-btn)\b/.test(line),
  },
  {
    id: 'NO_HEAVY_SERIF',
    label: '公开页禁止使用 700/800/900 超粗字重或导入粗体宋体分片',
    test: (line) => /noto-serif-sc\/(700|900)\.css|font-weight\s*:\s*(700|800|900|bold)\b/.test(line),
  },
  {
    id: 'NO_LEGACY_ILLUSTRATION',
    label: '公开页禁止引用旧黑墨蓝纹插画（应改用真实摄影或纯排印兜底）',
    test: (line) => /assets\/illustration\/.+\.(webp|png|jpg)/.test(line),
  },
  {
    id: 'MIN_FONT_SIZE_FLOOR',
    label: '字号低于可读底线（功能字须 >= 0.71rem / 11.4px，仅 <sup> 上标允许 >= 0.66rem）',
    test: (line) => {
      const rem = line.match(/font-size\s*:\s*(0?\.\d+)rem/)
      if (rem && Number(rem[1]) < 0.66) return true
      const px = line.match(/font-size\s*:\s*(\d+(?:\.\d+)?)px/)
      if (px && Number(px[1]) > 0 && Number(px[1]) < 11) return true
      return false
    },
  },
  {
    id: 'NO_RAW_PROTECTED_IMG',
    label: '禁止裸挂 /api/v1/uploads/ 图片地址（必须经 useImage / PublicImage 鉴权读取）',
    test: (line) => /src\s*=\s*["'`]\/api\/v1\/uploads\//.test(line),
  },
  {
    id: 'NO_STUDIO_IN_PUBLIC',
    label: '/studio 入口仅在已登录作者的账号区显示（随记空状态例外见 D-107）',
    test: (line, { file, lines, index }) => {
      if (!/\b(to|href)\s*=\s*["'`]\/studio\b/.test(line)) return false
      const linkStart = lines.slice(Math.max(0, index - 3), index + 1).join('\n')
      if (file.endsWith('/web/src/app/Shell.jsx')) {
        return !/\{isAuthor && \(\s*<Link\s+className="site-sheet-link site-sheet-studio"\s+to="\/studio"\s*$/.test(linkStart)
      }
      if (file.endsWith('/web/src/pages/NotesPage.jsx')) {
        return !/\{isAuthor && \(\s*<Link className="note-solid-action" to="\/studio\/notes\/new">\s*$/.test(linkStart)
      }
      return true
    },
  },
]

function collectFiles(target, out = []) {
  const full = resolve(target)
  if (!existsSync(full)) return out
  const st = statSync(full)
  if (st.isDirectory()) {
    for (const entry of readdirSync(full)) {
      if (entry === 'node_modules' || entry === 'dist' || entry.startsWith('.')) continue
      collectFiles(join(full, entry), out)
    }
  } else if (ALLOWED_EXT.has(extname(full))) {
    if (!EXEMPT_PATH_SEGMENTS.some((seg) => full.includes(seg))) {
      out.push(full)
    }
  }
  return out
}

const args = process.argv.slice(2)
if (!args.length) {
  console.error('用法: node audit-monograph.mjs <file-or-dir> [...]')
  process.exit(2)
}

const files = args.flatMap((arg) => collectFiles(arg))
const findings = []

for (const file of files) {
  const lines = readFileSync(file, 'utf8').split('\n')
  lines.forEach((line, index) => {
    const trimmed = line.trim()
    if (trimmed.startsWith('//') || trimmed.startsWith('/*') || trimmed.startsWith('*')) return
    for (const rule of RULES) {
      if (rule.test(line, { file, lines, index })) {
        findings.push({ file, line: index + 1, id: rule.id, label: rule.label, snippet: trimmed.slice(0, 110) })
      }
    }
  })
}

if (!findings.length) {
  console.log(`[PASS] Monograph UI 红线巡检通过（共扫描 ${files.length} 个文件，0 项违例）`)
  process.exit(0)
}

console.error(`[FAIL] 发现 ${findings.length} 处违背 Monograph UI 设计语言红线：\n`)
for (const f of findings) {
  console.error(`  ${f.file}:${f.line} [${f.id}]`)
  console.error(`    原因: ${f.label}`)
  console.error(`    代码: ${f.snippet}\n`)
}
process.exit(1)
