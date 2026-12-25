import type { GraphModel } from '@flowforge/core';
import { expect, it } from 'vitest';
import { themes } from '@flowforge/renderer';
import { iconColour, tonesIn, traceNode, traceTone } from '../src/trace';

const node = (id: string, category?: string): GraphModel['nodes'][number] => ({
  id,
  label: id,
  shape: 'rectangle',
  inferences: category
    ? [{ key: 'category', value: category, confidence: 1, provenance: 'user', reason: '' }]
    : [],
});
const edge = (id: string, source: string, target: string): GraphModel['edges'][number] => ({
  id,
  source,
  target,
  label: '',
  stroke: 'solid',
  arrowStart: 'none',
  arrowEnd: 'arrow',
});
const model: GraphModel = {
  version: 1,
  diagramType: 'flowchart',
  direction: 'LR',
  nodes: [node('app', 'compute'), node('db', 'database'), node('cache', 'cache'), node('x')],
  edges: [edge('1', 'app', 'db'), edge('2', 'db', 'cache'), edge('3', 'x', 'x')],
  groups: [],
};

it('traces a node to its direct neighbours only', () => {
  expect(traceNode(model, 'app')).toEqual({ nodes: new Set(['app', 'db']), edges: new Set(['1']) });
  expect(traceNode(model, 'x')).toEqual({ nodes: new Set(['x']), edges: new Set(['3']) });
});

it('groups categories into kinds and traces a kind with its inner connections', () => {
  expect(tonesIn(model)).toEqual(['compute', 'data']);
  expect(traceTone(model, 'data')).toEqual({
    nodes: new Set(['db', 'cache']),
    edges: new Set(['2']),
  });
});

it('colours icons by kind only where a legend explains the colours', () => {
  const [app, , , unknown] = model.nodes;
  expect(iconColour(model, app!, themes.clay)).toBe(themes.clay.tones.compute);
  expect(iconColour(model, unknown!, themes.clay)).toBe(themes.clay.nodeStroke);
  expect(iconColour(model, app!, themes.paper)).toBe(themes.paper.accent);
  const plain = { ...model, nodes: [unknown!] };
  expect(iconColour(plain, unknown!, themes.clay)).toBe(themes.clay.accent);
});
