/* global window, document, URL, CSS, DOMParser, XMLSerializer */

let library
let elkLibrary
let diagramNumber = 0
let colorProbe

const FONT = '"Times New Roman", "Songti SC", SimSun, STSong, "Noto Serif SC", "Noto Serif CJK SC", serif'

// Diagram kinds with an editorial stylesheet. Others keep the light paper palette below.
const KINDS = {
  'flowchart-v2': 'flowchart', flowchart: 'flowchart', sequence: 'sequence', classDiagram: 'class',
  stateDiagram: 'state', er: 'er', gantt: 'gantt', pie: 'pie', journey: 'journey', timeline: 'timeline',
  gitGraph: 'gitGraph', quadrantChart: 'quadrant', xychart: 'xychart',
}
const TONES = 6
const GROUPS = 4

// The light paper tokens, so layout and any unstyled diagram already print in monochrome.
// The stylesheet from the reading page repaints styled kinds with live tokens for dark mode.
function lightPaper() {
  const paper = '#FBFAF6'
  const sheet = '#F5F3EC'
  const ink = '#121210'
  const body = '#33312C'
  const muted = '#5D5950'
  const rule = '#898680'
  const hair = '#D6D5D1'
  const tones = [ink, '#454543', '#6F6F6C', '#A2A29F', '#C8C7C3', '#E4E3DF']
  const series = (prefix, count, pick) => Object.fromEntries(
    Array.from({ length: count }, (_, index) => [prefix + index, pick(index)]))
  return {
    darkMode: false,
    fontFamily: FONT,
    fontSize: '16px',
    background: paper,
    primaryColor: sheet,
    secondaryColor: sheet,
    tertiaryColor: paper,
    primaryTextColor: body,
    secondaryTextColor: body,
    tertiaryTextColor: body,
    primaryBorderColor: rule,
    secondaryBorderColor: rule,
    tertiaryBorderColor: hair,
    lineColor: rule,
    textColor: body,
    titleColor: ink,
    mainBkg: sheet,
    nodeBorder: rule,
    clusterBkg: paper,
    clusterBorder: hair,
    edgeLabelBackground: paper,
    labelBackgroundColor: paper,
    noteBkgColor: sheet,
    noteBorderColor: sheet,
    noteTextColor: body,
    actorBkg: paper,
    actorBorder: rule,
    actorTextColor: ink,
    actorLineColor: rule,
    signalColor: body,
    signalTextColor: body,
    labelBoxBkgColor: ink,
    labelBoxBorderColor: ink,
    labelTextColor: paper,
    loopTextColor: muted,
    activationBkgColor: sheet,
    activationBorderColor: rule,
    sequenceNumberColor: paper,
    sectionBkgColor: sheet,
    altSectionBkgColor: paper,
    sectionBkgColor2: sheet,
    excludeBkgColor: sheet,
    gridColor: hair,
    taskBkgColor: paper,
    taskBorderColor: rule,
    taskTextColor: body,
    taskTextOutsideColor: body,
    taskTextLightColor: paper,
    taskTextDarkColor: body,
    activeTaskBkgColor: paper,
    activeTaskBorderColor: ink,
    doneTaskBkgColor: tones[4],
    doneTaskBorderColor: tones[4],
    critBkgColor: ink,
    critBorderColor: ink,
    todayLineColor: ink,
    personBkg: sheet,
    personBorder: rule,
    rowOdd: paper,
    rowEven: sheet,
    transitionColor: rule,
    transitionLabelColor: muted,
    stateBkg: sheet,
    stateLabelColor: body,
    compositeBackground: paper,
    compositeTitleBackground: sheet,
    compositeBorder: hair,
    altBackground: sheet,
    errorBkgColor: sheet,
    errorTextColor: body,
    requirementBackground: sheet,
    requirementBorderColor: rule,
    requirementTextColor: body,
    relationColor: rule,
    relationLabelBackground: paper,
    relationLabelColor: muted,
    ...series('cScale', 12, () => sheet),
    ...series('cScaleLabel', 12, () => body),
    ...series('cScalePeer', 12, () => rule),
    ...series('fillType', 8, () => sheet),
    ...Object.fromEntries(Array.from({ length: 12 }, (_, index) => ['pie' + (index + 1), tones[index % TONES]])),
    pieStrokeColor: paper,
    pieOuterStrokeColor: rule,
    pieOpacity: '1',
    pieTitleTextColor: ink,
    pieSectionTextColor: ink,
    pieLegendTextColor: body,
    ...series('git', 8, index => tones[[0, 2, 3, 1, 4, 2, 0, 2][index]]),
    ...series('gitInv', 8, () => paper),
    ...series('gitBranchLabel', 8, () => ink),
    branchLabelColor: ink,
    quadrant1Fill: paper,
    quadrant2Fill: paper,
    quadrant3Fill: paper,
    quadrant4Fill: paper,
    quadrant1TextFill: muted,
    quadrant2TextFill: muted,
    quadrant3TextFill: muted,
    quadrant4TextFill: muted,
    quadrantPointFill: ink,
    quadrantPointTextFill: body,
    quadrantXAxisTextFill: muted,
    quadrantYAxisTextFill: muted,
    quadrantInternalBorderStrokeFill: hair,
    quadrantExternalBorderStrokeFill: hair,
    quadrantTitleFill: ink,
    xyChart: {
      backgroundColor: paper,
      titleColor: ink,
      xAxisLabelColor: muted,
      xAxisTitleColor: muted,
      xAxisTickColor: rule,
      xAxisLineColor: rule,
      yAxisLabelColor: muted,
      yAxisTitleColor: muted,
      yAxisTickColor: rule,
      yAxisLineColor: rule,
      plotColorPalette: [tones[4], ink, tones[2], tones[1], tones[3]].join(','),
    },
  }
}

function loadScript(name) {
  const page = new URL(window.location.href)
  const asset = new URL(page.searchParams.get(name), page)
  return new Promise((resolve, reject) => {
    if (asset.origin !== page.origin) {
      reject(new Error('Mermaid library must be served by Yingmo'))
      return
    }
    const script = document.createElement('script')
    script.src = asset.href
    script.onload = () => resolve(window.mermaid)
    script.onerror = reject
    document.head.append(script)
  })
}

function loadMermaid() {
  return loadScript('library').then(mermaid => {
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      suppressErrorRendering: true,
      logLevel: 'fatal',
      htmlLabels: false,
      fontFamily: FONT,
      theme: 'base',
      themeVariables: lightPaper(),
      flowchart: { curve: 'basis', nodeSpacing: 24, rankSpacing: 54, padding: 10 },
      sequence: { actorMargin: 56, messageMargin: 38, noteMargin: 12, boxMargin: 10, mirrorActors: true },
      // The frame is 1px wide. Gantt charts size themselves to it unless given the reading column.
      gantt: { useWidth: 720, barHeight: 22, barGap: 6, fontSize: 13, sectionFontSize: 14 },
      journey: { taskFontFamily: FONT },
      pie: { textPosition: 0.7 },
    })
    return mermaid
  })
}

function touchesNode(point, { left, top, right, bottom }) {
  // Layout points can fall a fraction of a pixel outside the node they meet.
  return point.x >= left - 1 && point.x <= right + 1 && point.y >= top - 1 && point.y <= bottom + 1
}

function addInputRule(node, box, start, x, y) {
  const { left, top, right, bottom } = box
  const sides = [
    { distance: Math.abs(start.x - left), points: [left, top, left, bottom] },
    { distance: Math.abs(start.x - right), points: [right, top, right, bottom] },
    { distance: Math.abs(start.y - top), points: [left, top, right, top] },
    { distance: Math.abs(start.y - bottom), points: [left, bottom, right, bottom] },
  ]
  const { points } = sides.reduce((closest, side) => side.distance < closest.distance ? side : closest)
  const [x1, y1, x2, y2] = points
  const rule = node.ownerDocument.createElementNS(node.namespaceURI, 'line')
  for (const [name, value] of Object.entries({ x1: x1 - x, y1: y1 - y, x2: x2 - x, y2: y2 - y })) {
    rule.setAttribute(name, value)
  }
  rule.setAttribute('class', 'diagram-input-rule')
  node.setAttribute('data-diagram-role', 'input')
  node.append(rule)
}

function markFlowchartEndpoints(figure) {
  const graphs = figure.querySelectorAll('.root')
  // Author groups already sort the nodes, so endpoints keep their group paint.
  if (figure.querySelector('[data-diagram-group]')) return
  if (graphs.length !== 1 || graphs[0].querySelector('.cluster')) return
  const [graph] = graphs
  const paths = [...graph.querySelectorAll(':scope > :is(.edgePaths, .edges) > path.flowchart-link')]
  if (!paths.length || paths.some(path => !path.hasAttribute('data-points') || path.hasAttribute('marker-start')
    || !path.getAttribute('marker-end')?.endsWith('-pointEnd)'))) return

  let edges
  try {
    edges = paths.map(path => {
      const points = JSON.parse(window.atob(path.getAttribute('data-points')))
      return { start: points[0], end: points.at(-1) }
    })
  } catch {
    // Flowcharts with other layout metadata can still use the ink and paper styles.
    return
  }
  if (edges.some(({ start, end }) => !start || !end)) return

  const outputs = []
  for (const node of graph.querySelectorAll(':scope > .nodes > .node')) {
    const rect = node.querySelector(':scope > rect.basic.label-container:not([rx], [ry])')
    const translation = /^translate\(([^)]+)\)$/.exec(node.getAttribute('transform') || '')
    if (!rect || !translation) continue
    const [x, y] = translation[1].trim().split(/[\s,]+/).map(Number)
    const left = x + Number(rect.getAttribute('x'))
    const top = y + Number(rect.getAttribute('y'))
    const right = left + Number(rect.getAttribute('width'))
    const bottom = top + Number(rect.getAttribute('height'))
    const box = { left, top, right, bottom }
    const incoming = edges.some(({ end }) => touchesNode(end, box))
    const outgoing = edges.filter(({ start }) => touchesNode(start, box))
    if (!incoming && outgoing.length === 1) addInputRule(node, box, outgoing[0].start, x, y)
    if (incoming && outgoing.length === 0) outputs.push(node)
  }
  if (outputs.length === 1) outputs[0].setAttribute('data-diagram-role', 'output')
}

function paintKey(value) {
  if (!value) return ''
  colorProbe ??= document.body.appendChild(document.createElement('i'))
  colorProbe.style.color = ''
  colorProbe.style.color = value
  return colorProbe.style.color && window.getComputedStyle(colorProbe).color
}

function tonePieSlices(figure) {
  // Slices follow one ink ramp. Legend swatches carry the same paint as their slice.
  const tones = new Map()
  const labels = figure.querySelectorAll('text.slice')
  figure.querySelectorAll('path.pieCircle').forEach((slice, index) => {
    const tone = String(index % TONES)
    slice.setAttribute('data-tone', tone)
    labels[index]?.setAttribute('data-on-tone', tone)
    const key = paintKey(slice.getAttribute('fill'))
    if (key && !tones.has(key)) tones.set(key, tone)
  })
  for (const swatch of figure.querySelectorAll('.legend rect')) {
    const tone = tones.get(paintKey(swatch.style.fill))
    if (tone) swatch.setAttribute('data-tone', tone)
  }
}

function placeGanttMilestones(figure) {
  // Mermaid can anchor a milestone label at its end while placing it after the diamond.
  for (const label of figure.querySelectorAll('text.milestoneText[id$="-text"]')) {
    const mark = figure.querySelector(`rect[id="${CSS.escape(label.id.slice(0, -5))}"]`)
    const x = Number(label.getAttribute('x'))
    const left = Number(mark?.getAttribute('x'))
    const right = left + Number(mark?.getAttribute('width'))
    if (![x, left, right].every(Number.isFinite)) continue
    if (x >= right) label.style.textAnchor = 'start'
    else if (x <= left) label.style.textAnchor = 'end'
  }
}

function markEnds(figure, part) {
  for (const end of ['marker-start', 'marker-end']) {
    const id = /^url\(#(.+)\)$/.exec(part.getAttribute(end) || '')?.[1]
    if (id) figure.querySelector(`marker[id="${CSS.escape(id)}"]`)?.setAttribute('data-diagram-mark', '')
  }
}

function markAuthorPaint(figure) {
  // classDef, style and linkStyle write inline paint. Keep geometry and stroke patterns,
  // and turn the author's colors into ink: a few painted nodes become an ink outline,
  // several classes that each paint more than one node become monochrome groups.
  const painted = new Map()
  for (const part of figure.querySelectorAll('[style]')) {
    const edge = part.hasAttribute('data-edge')
    const paints = []
    for (const property of ['fill', 'stroke', 'color', 'stroke-width']) {
      if (!edge && part.style.getPropertyPriority(property) !== 'important') continue
      const paint = part.style.getPropertyValue(property)
      if (!paint) continue
      part.style.removeProperty(property)
      if (property !== 'stroke-width' && !['none', 'transparent'].includes(paint)) paints.push(`${property}:${paintKey(paint)}`)
    }
    if (!paints.length) continue
    const node = part.closest('.node')
    if (!node) {
      part.setAttribute('data-diagram-mark', '')
      markEnds(figure, part)
    } else if (!painted.has(node)) {
      // The shape comes before its label, so a class is keyed by the paint of its shape.
      painted.set(node, paints.join(';'))
    }
  }

  const classes = new Map()
  for (const [node, key] of painted) classes.set(key, [...(classes.get(key) || []), node])
  // Larger classes take the quieter treatments, so heavier ink stays on fewer nodes.
  const groups = [...classes.values()].filter(nodes => nodes.length > 1).sort((a, b) => b.length - a.length)
  if (groups.length > 1) {
    groups.forEach((nodes, index) => {
      for (const node of nodes) node.setAttribute('data-diagram-group', String(index % GROUPS))
    })
  }
  const total = figure.querySelectorAll('.node').length
  for (const [node, key] of painted) {
    if (node.hasAttribute('data-diagram-group')) continue
    // One class over every node only restyles the whole diagram, so it marks nothing.
    if (classes.size === 1 && classes.get(key).length === total) continue
    node.setAttribute('data-diagram-mark', '')
  }
}

function applyPaperStyles(figure, kind, styles) {
  if (kind === 'pie') tonePieSlices(figure)
  if (kind === 'gantt') placeGanttMilestones(figure)
  markAuthorPaint(figure)
  figure.setAttribute('data-kind', kind)
  const sheet = figure.ownerDocument.createElementNS(figure.namespaceURI, 'style')
  sheet.textContent = styles
  figure.append(sheet)
  if (kind === 'flowchart') markFlowchartEndpoints(figure)
}

window.addEventListener('message', async event => {
  const [port] = event.ports
  const request = typeof event.data === 'string' ? { source: event.data } : event.data
  if (!port || event.source !== window.parent || event.origin !== window.location.origin
    || typeof request?.source !== 'string') return

  try {
    const mermaid = await (library ??= loadMermaid().catch(error => {
      library = undefined
      throw error
    }))
    const draw = source => mermaid.render(`ym-mermaid-${++diagramNumber}`, source)
    let output
    let fallback = false
    try {
      if (request.smart) {
        await (elkLibrary ??= loadScript('elk').catch(error => {
          elkLibrary = undefined
          throw error
        }))
      }
      output = await draw(request.source)
    } catch (error) {
      if (!request.original) throw error
      fallback = true
      output = await draw(request.original)
    }
    const { svg } = output
    const figure = new DOMParser().parseFromString(svg, 'text/html').body.firstElementChild
    const [, , width, height] = (figure?.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number)
    if (figure?.localName !== 'svg' || ![width, height].every(value => Number.isFinite(value) && value > 0)) {
      throw new Error('Invalid Mermaid SVG')
    }
    figure.setAttribute('width', width)
    figure.setAttribute('height', height)
    const kind = KINDS[figure.getAttribute('aria-roledescription')]
    const editorial = Boolean(kind) && typeof request.styles === 'string'
    if (editorial) applyPaperStyles(figure, kind, request.styles)
    port.postMessage({
      svg: new XMLSerializer().serializeToString(figure),
      width: Math.ceil(width),
      height: Math.ceil(height),
      title: figure.querySelector('title')?.textContent,
      description: figure.querySelector('desc')?.textContent,
      editorial, fallback,
    })
  } catch {
    port.postMessage(null)
  } finally {
    port.close()
  }
})
