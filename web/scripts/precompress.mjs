import { readdir, readFile, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { brotliCompress, constants, gzip } from 'node:zlib'
import { promisify } from 'node:util'

// 构建后为文本资源预先写好 .br 和 .gz（D-182）。
// Nginx 开 brotli_static / gzip_static 后直接发这两份，不用每次请求现压，压缩率也比现压的默认档高。
// 没开的话 Nginx 照旧现压，这两份文件不会被用到。
const TEXT = /\.(?:js|mjs|css|svg|json|webmanifest|txt|xml|map)$/
const MIN_BYTES = 1024
const brotli = promisify(brotliCompress)
const gz = promisify(gzip)

async function* files(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) {
      // .vite 里是给后端读的清单，不对外发。
      if (entry.name !== '.vite') yield* files(path)
    } else if (TEXT.test(entry.name)) {
      yield path
    }
  }
}

export function precompress() {
  let outDir
  return {
    name: 'precompress',
    apply: 'build',
    configResolved(config) {
      outDir = join(config.root, config.build.outDir)
    },
    async closeBundle() {
      const jobs = []
      for await (const path of files(outDir)) {
        jobs.push((async () => {
          if ((await stat(path)).size < MIN_BYTES) return
          const source = await readFile(path)
          const [br, gzipped] = await Promise.all([
            brotli(source, { params: { [constants.BROTLI_PARAM_QUALITY]: 11, [constants.BROTLI_PARAM_SIZE_HINT]: source.length } }),
            gz(source, { level: 9 }),
          ])
          // 压不小的就不写，Nginx 找不到时会发原文件。
          if (br.length < source.length) await writeFile(path + '.br', br)
          if (gzipped.length < source.length) await writeFile(path + '.gz', gzipped)
        })())
      }
      await Promise.all(jobs)
    },
  }
}
