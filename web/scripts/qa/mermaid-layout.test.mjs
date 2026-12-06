import assert from 'node:assert/strict'
import test from 'node:test'
import { flowchartLayout, layoutRequest, setLayout } from '../../src/content/mermaidLayout.js'
import { applyLayout, diagramBlocks } from '../../src/content/studioDiagramBlocks.js'

const smart = { mode: 'smart', direction: 'LR', density: 'loose' }

test('preserves author directives, labels, and original direction on reset', () => {
  const original = [
    '---', 'title: 示例', '---', '%% 说明', '%%{init: {"theme": "base"}}%%',
    'graph BT; A[flowchart TD] --> B', 'B --> A', '',
  ].join('\r\n')
  const next = setLayout(original, smart)
  assert.deepEqual(flowchartLayout(next).saved, smart)
  assert.equal(setLayout(next, smart), next)
  assert.equal(setLayout(next, null), original)
  const request = layoutRequest(next)
  assert.equal(request.original, original)
  assert.equal(request.smart, true)
  assert.match(request.source, /graph LR; A\[flowchart TD\] --> B/)
  assert.match(request.source, /"nodeSpacing":68/)
  assert.doesNotMatch(request.source, /yingmo-layout:/)
})

test('plain diagrams and other diagram types retain their own configuration', () => {
  for (const source of ['sequenceDiagram\n A->>B: flowchart TD', 'classDiagram\nclass graph', 'pie\n "A":1']) {
    assert.equal(flowchartLayout(source), null)
    assert.equal(setLayout(source, smart), source)
  }
  const source = 'flowchart TB\n A --> B'
  assert.deepEqual(layoutRequest(source), { source })
  const updated = setLayout(setLayout(source, smart), { ...smart, mode: 'step' })
  assert.equal(layoutRequest(updated).smart, false)
  assert.equal(updated.match(/yingmo-layout/g).length, 1)
  assert.equal(setLayout(updated, null), source)
})

test('only edits the selected fence, even with duplicate code and nested examples', () => {
  const graph = 'flowchart TD\n  A --> B\n'
  const fence = '```mermaid\n' + graph + '```\n'
  const prefix = '````markdown\n' + fence + '````\n\n' + fence + '\n'
  const body = prefix + '~~~Mermaid\n' + graph + '~~~\n\n尾段'
  const blocks = diagramBlocks(body)
  assert.equal(blocks.length, 2)
  assert.equal(blocks[1].source, graph)
  const updated = applyLayout(body, blocks[1], smart)
  assert.equal(updated, prefix + '~~~Mermaid\n' + setLayout(graph, smart) + '~~~\n\n尾段')
  assert.equal(applyLayout(updated, diagramBlocks(updated)[1], null), body)
})

test('a list diagram keeps its indentation, tabs and line endings', () => {
  const body = '1. 例子\r\n   ```mermaid\r\n   graph LR\r\n   \tA --> B\r\n   ```'
  const [block] = diagramBlocks(body)
  assert.equal(block.source, 'graph LR\n A --> B\n')
  const updated = applyLayout(body, block, smart)
  assert.ok(updated.includes('   %% yingmo-layout: smart LR loose\r\n   graph LR'))
  assert.equal(applyLayout(updated, diagramBlocks(updated)[0], null), body)
})
