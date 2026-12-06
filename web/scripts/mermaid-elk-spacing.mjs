/* global window */
import ELK from 'elkjs/lib/elk.bundled'

// layout-elk 0.2 uses a fixed base spacing. Map the active diagram's two
// Mermaid distances to ELK at layout time, including nested groups.
export default class SpacedELK extends ELK {
  layout(graph, options) {
    const { nodeSpacing, rankSpacing } = window.mermaid.mermaidAPI.getConfig().flowchart
    // Prefer the author's order to break ties when routing feedback loops.
    graph.layoutOptions['elk.layered.cycleBreaking.strategy'] = 'GREEDY_MODEL_ORDER'
    graph.layoutOptions['elk.layered.considerModelOrder.strategy'] = 'NODES_AND_EDGES'
    graph.layoutOptions['elk.layered.mergeEdges'] = false
    return super.layout(graph, {
      ...options,
      layoutOptions: {
        ...options?.layoutOptions,
        'elk.spacing.nodeNode': String(nodeSpacing),
        'elk.layered.spacing.nodeNodeBetweenLayers': String(rankSpacing),
      },
    })
  }
}
