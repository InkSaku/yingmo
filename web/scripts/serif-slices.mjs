import { readdir, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

// 宋体按需子集（D-182）。
// fontsource 把思源宋体可变字体按字频切成一百来片。这里不再把一百来条 @font-face 写进入口样式表，
// 而是生成一张「字 → 分片」映射给前端：页面上出现哪些字，就只向后端要这些字的子集。
// 构建时把原分片照常输出到 assets/（后端从这里切子集，切不了时前端直接用原分片），
// 并在 .vite/serif-slices.json 里写下每片的文件名和码位，供后端核对网址。
const PACKAGE = fileURLToPath(new URL('../node_modules/@fontsource-variable/noto-serif-sc/', import.meta.url))
const STYLES = fileURLToPath(new URL('../src/styles/', import.meta.url))
const FAMILY = 'Noto Serif SC Variable'
const ID = 'virtual:serif-slices'
// 常用标点先放进第一批，免得每页再为它们补一次。
const PUNCTUATION = '，。、：；？！“”‘’（）《》—…·'

function codepoints(range) {
  const out = new Set()
  for (const part of range.split(',')) {
    const [start, end = start] = part.trim().replace(/^U\+/i, '').split('-')
    for (let cp = parseInt(start, 16); cp <= parseInt(end, 16); cp += 1) out.add(cp)
  }
  return [...out].sort((a, b) => a - b)
}

// 按样式表里的先后顺序读分片：同一个码位出现在几片里时，浏览器用后声明的那一片，这里照做。
async function readSlices() {
  const css = await readFile(PACKAGE + 'wght.css', 'utf8')
  const slices = []
  for (const block of css.split('@font-face').slice(1)) {
    const file = block.match(/url\(\.\/files\/(noto-serif-sc-(.+?)-wght-normal\.woff2)\)/)
    const range = block.match(/unicode-range:\s*([^;]+);/)
    if (!file || !range) throw new Error('无法读取思源宋体分片：' + block.slice(0, 80))
    slices.push({ id: file[2], file: file[1], codepoints: codepoints(range[1]) })
  }
  if (slices.length < 50) throw new Error('思源宋体分片数量异常：' + slices.length)
  return slices
}

// 伪元素 content 里写死的字不在 DOM 文本里，构建时收进第一批。
async function cssContentCharacters() {
  const chars = new Set()
  for (const name of await readdir(STYLES)) {
    if (!name.endsWith('.css')) continue
    const css = await readFile(STYLES + name, 'utf8')
    for (const match of css.matchAll(/(?<![\w-])content:\s*([^;}]+)/g)) {
      for (const literal of match[1].matchAll(/'([^']*)'|"([^"]*)"/g)) {
        for (const ch of literal[1] ?? literal[2]) chars.add(ch)
      }
    }
  }
  return [...chars].join('')
}

// 码位按差值写成 36 进制，连号写成「起点-个数」，整张表约 11 KB gzip。
function encode(points) {
  const parts = []
  let previous = 0
  for (let i = 0; i < points.length;) {
    let j = i
    while (j + 1 < points.length && points[j + 1] === points[j] + 1) j += 1
    const delta = (points[i] - previous).toString(36)
    parts.push(j === i ? delta : `${delta}-${(j - i).toString(36)}`)
    previous = points[j]
    i = j + 1
  }
  return parts.join(' ')
}

// 列表序号、计数器和伪元素里的字不在 DOM 文本里，先放进第一批；字母随页面出现再要。
function always(extra) {
  return [...new Set(' 0123456789.' + PUNCTUATION + extra)].join('')
}

export function serifSlices() {
  let slices
  const references = new Map()
  return {
    name: 'serif-slices',
    resolveId(source) { if (source === ID) return '\0' + ID },
    async load(source) {
      if (source !== '\0' + ID) return
      slices ??= await readSlices()
      const dev = this.environment.mode === 'dev'
      const rows = []
      for (const slice of slices) {
        let url
        if (dev) {
          url = JSON.stringify('/@fs' + PACKAGE + 'files/' + slice.file)
        } else {
          const ref = this.emitFile({ type: 'asset', name: slice.file, source: await readFile(PACKAGE + 'files/' + slice.file) })
          references.set(slice.id, ref)
          url = `import.meta.ROLLUP_FILE_URL_${ref}`
        }
        rows.push(`[${JSON.stringify(slice.id)}, ${url}, ${JSON.stringify(encode(slice.codepoints))}]`)
      }
      return [
        `export const SERIF_FAMILY = ${JSON.stringify(FAMILY)}`,
        `export const SERIF_ALWAYS = ${JSON.stringify(always(await cssContentCharacters()))}`,
        `export const SERIF_SLICES = [\n${rows.join(',\n')}\n]`,
      ].join('\n')
    },
    generateBundle() {
      if (!references.size) return
      const out = slices.map((slice) => {
        const file = this.getFileName(references.get(slice.id))
        const hash = file.match(/-wght-normal-([\w-]+)\.woff2$/)?.[1]
        if (!hash) throw new Error('思源宋体分片的文件名没有内容哈希：' + file)
        return { token: `${slice.id}.${hash}`, file, codepoints: slice.codepoints }
      })
      this.emitFile({
        type: 'asset',
        fileName: '.vite/serif-slices.json',
        source: JSON.stringify({ version: 1, family: FAMILY, slices: out }),
      })
    },
  }
}
