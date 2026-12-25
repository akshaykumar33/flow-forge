import type { ArrowHead, GraphEdge, GraphModel } from '@flowforge/core';
import { describe, expect, it } from 'vitest';
import { planFlow } from '../src/index.js';

/** Edges as `a>b`, `a<b`, `a-b` (no heads), `a=b` (heads at both ends) or `a~b` (invisible). */
function graph(edges: string[], nodes?: string[], groups: string[] = []): GraphModel {
  const parsed = edges.map((text, i): GraphEdge => {
    const [, source, kind, target] = /^(\w+)([><=~-])(\w+)$/.exec(text)!;
    const head = (on: boolean): ArrowHead => (on ? 'arrow' : 'none');
    return {
      id: `e${i}`,
      source: source!,
      target: target!,
      label: '',
      stroke: kind === '~' ? 'invisible' : 'solid',
      arrowStart: head(kind === '<' || kind === '='),
      arrowEnd: head(kind === '>' || kind === '=' || kind === '~'),
    };
  });
  const ids = nodes ?? [...new Set(parsed.flatMap((e) => [e.source, e.target]))];
  return {
    version: 1,
    diagramType: 'flowchart',
    direction: 'LR',
    nodes: ids
      .filter((id) => !groups.includes(id))
      .map((id) => ({ id, label: id, shape: 'rectangle', inferences: [] })),
    edges: parsed,
    groups: groups.map((id) => ({ id, label: id })),
  };
}

const show = (model: GraphModel, from?: string[]) =>
  planFlow(model, from && { from }).stages.map((s) => s.hops.map((h) => `${h.from}>${h.to}`));

describe('planFlow', () => {
  it('groups hops by distance from the start', () => {
    expect(show(graph(['a>b', 'b>c', 'b>d', 'c>e', 'd>e']))).toEqual([
      ['a>b'],
      ['b>c', 'b>d'],
      ['c>e', 'd>e'],
    ]);
  });

  it('follows arrowheads, not the order an edge is written in', () => {
    const plan = planFlow(graph(['a<b', 'c>b']));
    expect(plan.starts).toEqual(['c']);
    expect(plan.stages.map((s) => s.hops)).toEqual([
      [{ edgeId: 'e1', from: 'c', to: 'b', reversed: false }],
      [{ edgeId: 'e0', from: 'b', to: 'a', reversed: true }],
    ]);
  });

  it('ends on cycles and self-loops, using each connection once', () => {
    expect(show(graph(['a>b', 'b>c', 'c>a', 'b>b']))).toEqual([['a>b'], ['b>c', 'b>b'], ['c>a']]);
  });

  it('starts separate parts together, even one that is only a cycle', () => {
    const plan = planFlow(graph(['x>y', 'y>x', 'a>b']));
    expect(plan.starts).toEqual(['x', 'a']);
    expect(plan.stages[0]!.hops.map((h) => h.from)).toEqual(['x', 'a']);
  });

  it('crosses undirected and two-headed edges once, from the end reached first', () => {
    expect(show(graph(['a>b', 'c-b', 'd=c']), ['a'])).toEqual([['a>b'], ['b>c'], ['c>d']]);
  });

  it('skips invisible edges and unconnected nodes', () => {
    const plan = planFlow(graph(['a>b', 'b~c'], ['a', 'b', 'c', 'alone']));
    expect(plan).toMatchObject({ starts: ['a'], stages: [{ hops: [{ edgeId: 'e0' }] }] });
    expect(planFlow(graph([], ['alone']))).toEqual({ starts: [], stages: [] });
  });

  it('follows only what is downstream of a chosen element', () => {
    const model = graph(['a>b', 'b>c', 'a>d']);
    expect(show(model, ['b'])).toEqual([['b>c']]);
    expect(show(model, ['c'])).toEqual([]);
    expect(show(model, ['missing'])).toEqual([]);
  });

  it('lets an edge end at a group', () => {
    expect(show(graph(['a>g', 'g>b'], ['a', 'b'], ['g']))).toEqual([['a>g'], ['g>b']]);
  });

  it('covers every visible edge exactly once and is deterministic on a large graph', () => {
    // A fixed linear congruential sequence: arbitrary structure, same graph every run.
    let seed = 7;
    const next = () => (seed = (seed * 1103515245 + 12345) % 2147483648) % 300;
    const kinds = ['>', '<', '-', '='];
    const model = graph(
      Array.from({ length: 1500 }, (_, i) => `n${next()}${kinds[i % 4]}n${next()}`),
    );
    const plan = planFlow(model);
    const ids = plan.stages.flatMap((s) => s.hops.map((h) => h.edgeId));
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBe(1500);
    expect(planFlow(model)).toEqual(plan);
  });
});
