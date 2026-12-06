// Keep the author's declaration, front matter, directives and edges intact.
// Only this one comment is owned by the editor. Other Mermaid viewers ignore it.
const SETTING = /^([ \t]*)%% yingmo-layout: (smart|basis|step|linear) (TD|TB|BT|LR|RL) (compact|normal|loose)[ \t]*\r?\n/m
const HEADER = /^([ \t]*)(flowchart|graph)\b(?:[ \t]+(TD|TB|BT|LR|RL)\b)?/i
const DISTANCES = { compact: [20, 38], normal: [40, 64], loose: [68, 96] }

export function flowchartLayout(source) {
  // Only match the first declaration, never text in a label or another diagram.
  const prefix = /^(?:\s*---[ \t]*\r?\n[\s\S]*?\n[ \t]*---[ \t]*\r?\n)?(?:[ \t]*(?:%%\{[\s\S]*?\}%%[ \t]*|%%[^\n]*)?\r?\n)*/.exec(source)[0]
  const header = HEADER.exec(source.slice(prefix.length))
  if (!header) return null
  const saved = SETTING.exec(prefix)
  return {
    offset: prefix.length, header: header[0], indent: header[1], keyword: header[2],
    direction: header[3]?.toUpperCase() || 'TD',
    saved: saved ? { mode: saved[2], direction: saved[3], density: saved[4] } : null,
  }
}

export function setLayout(source, settings) {
  const info = flowchartLayout(source)
  if (!info) return source
  const prefix = source.slice(0, info.offset).replace(SETTING, '')
  const eol = source.includes('\r\n') ? '\r\n' : '\n'
  const line = settings
    ? `${info.indent}%% yingmo-layout: ${settings.mode} ${settings.direction} ${settings.density}${eol}`
    : ''
  return prefix + line + source.slice(info.offset)
}

export function layoutRequest(source) {
  if (!source.includes('%% yingmo-layout:')) return { source }
  const info = flowchartLayout(source)
  if (!info?.saved) return { source }
  const { mode, direction, density } = info.saved
  const smart = mode === 'smart'
  const [nodeSpacing, rankSpacing] = DISTANCES[density]
  const config = {
    layout: smart ? 'yingmo-elk' : 'dagre',
    flowchart: { nodeSpacing, rankSpacing, curve: smart ? 'linear' : mode },
  }
  const prefix = source.slice(0, info.offset).replace(SETTING, '')
  const rest = source.slice(info.offset + info.header.length)
  return {
    source: `${prefix}%%{init: ${JSON.stringify(config)}}%%\n${info.keyword} ${direction}${rest}`,
    smart, original: setLayout(source, null),
  }
}
