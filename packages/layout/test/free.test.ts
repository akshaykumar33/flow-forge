import { MODEL_VERSION, type Direction, type GraphModel, type GraphNode } from '@flowforge/core';
import { describe, expect, it } from 'vitest';
import { layoutModel, overlaps, routeEdges, type Box } from '../src/index.js';

const node = (id: string, x?: number, y?: number, more: Partial<GraphNode> = {}): GraphNode => ({
  id,
  label: id,
  shape: 'rectangle',
  inferences: [],
  ...(x !== undefined && y !== undefined && { position: { x, y } }),
  ...more,
});
const model = (
  nodes: GraphNode[],
  pairs: [string, string][] = [],
  direction: Direction = 'LR',
  groups: GraphModel['groups'] = [],
): GraphModel => ({
  version: MODEL_VERSION,
  diagramType: 'flowchart',
  direction,
  nodes,
  groups,
  edges: pairs.map(([source, target], i) => ({
    id: `e${i}`,
    source,
    target,
    label: i === 0 ? 'calls' : '',
    stroke: 'solid',
    arrowStart: 'none',
    arrowEnd: 'arrow',
  })),
});
const middle = (b: Box) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 });

describe('nodes placed by hand', () => {
  it('stay exactly where they were put, wherever the others are', async () => {
    const nodes = [node('a', -300, 40), node('b', 200, 40), node('c', 200, 400)];
    const { layout } = await layoutModel(model(nodes, [['a', 'b']]));
    const origin = layout.origin!;
    for (const { id, position } of nodes) {
      const at = middle(layout.nodes[id]!);
      expect({ x: at.x + origin.x, y: at.y + origin.y }).toEqual(position);
    }
    for (const box of Object.values(layout.nodes)) {
      expect(Math.min(box.x, box.y)).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(layout.width);
      expect(box.y + box.height).toBeLessThanOrEqual(layout.height);
    }
  });

  it('makes room for the rest next to what they are connected to', async () => {
    const nodes = [node('a', 0, 0), node('b'), node('c'), node('d'), node('alone')];
    const { layout } = await layoutModel(
      model(nodes, [
        ['a', 'b'],
        ['a', 'c'],
        ['d', 'a'],
      ]),
    );
    const { a, b, c, d, alone } = layout.nodes;
    expect(b!.x).toBeGreaterThan(a!.x + a!.width);
    expect(c!.x).toBe(b!.x);
    expect(d!.x + d!.width).toBeLessThan(a!.x);
    expect(alone!.y).toBeGreaterThan(a!.y + a!.height);
    const boxes = Object.values(layout.nodes);
    boxes.forEach((p, i) => boxes.slice(i + 1).forEach((q) => expect(overlaps(p, q)).toBe(false)));
  });

  it('draws every group around its members, groups inside groups included', async () => {
    const groups = [
      { id: 'outer', label: 'Outer' },
      { id: 'inner', label: 'Inner', parentId: 'outer' },
    ];
    const nodes = [
      node('a', 0, 0, { groupId: 'inner' }),
      node('b', 400, 300, { groupId: 'outer' }),
    ];
    const { layout } = await layoutModel(model(nodes, [], 'LR', groups));
    const holds = (o: Box, i: Box) =>
      o.x < i.x && o.y < i.y && o.x + o.width > i.x + i.width && o.y + o.height > i.y + i.height;
    expect(holds(layout.groups['inner']!, layout.nodes['a']!)).toBe(true);
    expect(holds(layout.groups['outer']!, layout.groups['inner']!)).toBe(true);
    expect(holds(layout.groups['outer']!, layout.nodes['b']!)).toBe(true);
    expect(overlaps(layout.groups['inner']!, layout.nodes['b']!)).toBe(false);
  });

  it('takes a size, but never one too small for the label', async () => {
    const big = node('a', 0, 0, { size: { width: 300, height: 150 } });
    const tiny = node('a long label', 0, 400, { size: { width: 5, height: 5 } });
    const { layout } = await layoutModel(model([big, tiny]));
    expect(layout.nodes['a']).toMatchObject({ width: 300, height: 150 });
    expect(layout.nodes['a long label']!.width).toBeGreaterThan(90);
    const flowing = await layoutModel(model([{ ...node('a'), size: big.size }]));
    expect(flowing.layout.nodes['a']).toMatchObject({ width: 300, height: 150 });
    expect(flowing.layout.origin).toBeUndefined();
  });
});

describe('routeEdges', () => {
  const box = (x: number, y: number): Box => ({ x, y, width: 100, height: 50 });
  const route = (boxes: Record<string, Box>, pairs: [string, string][]) =>
    routeEdges(
      pairs.map(([source, target], i) => ({ id: String(i), source, target })),
      new Map(Object.entries(boxes)),
      { direction: 'LR', obstacles: Object.keys(boxes) },
    );

  it('joins nodes on any side of each other with square corners, through neither', () => {
    for (const [x, y] of [
      [300, 0],
      [-300, 0],
      [0, 200],
      [0, -200],
      [300, 200],
      [-300, -200],
      [130, 30],
    ] as const) {
      const boxes = { a: box(0, 0), b: box(x, y) };
      const { points } = route(boxes, [['a', 'b']]).get('0')!;
      expect(points.length).toBeGreaterThanOrEqual(2);
      points.slice(1).forEach((q, i) => {
        const p = points[i]!;
        expect(p.x === q.x || p.y === q.y).toBe(true);
        for (const b of Object.values(boxes)) {
          const through =
            Math.max(p.x, q.x) > b.x + 1 &&
            Math.min(p.x, q.x) < b.x + b.width - 1 &&
            Math.max(p.y, q.y) > b.y + 1 &&
            Math.min(p.y, q.y) < b.y + b.height - 1;
          expect(through, `${x},${y}`).toBe(false);
        }
      });
    }
  });

  it('draws one straight line between nodes that are level, or nearly', () => {
    for (const y of [0, 6]) {
      const { points } = route({ a: box(0, 0), b: box(300, y) }, [['a', 'b']]).get('0')!;
      expect(points).toHaveLength(2);
    }
  });

  it('goes around a node that is in the way', () => {
    const boxes = { a: box(0, 0), wall: box(200, 0), b: box(400, 0) };
    const { points } = route(boxes, [['a', 'b']]).get('0')!;
    expect(points.length).toBeGreaterThan(2);
    expect(points.some((p) => p.y < 0 || p.y > 50)).toBe(true);
  });

  it('spreads lines out along a side they share, without crossing them', () => {
    const boxes = { a: box(0, 200), low: box(300, 400), high: box(300, 0) };
    const lines = route(boxes, [
      ['a', 'low'],
      ['a', 'high'],
    ]);
    const start = (id: string) => lines.get(id)!.points[0]!;
    if (start('0').x === start('1').x) expect(start('1').y).toBeLessThan(start('0').y);
    expect(start('0')).not.toEqual(start('1'));
  });

  it('draws a loop, and leaves out lines to nothing', () => {
    const lines = route({ a: box(0, 0) }, [
      ['a', 'a'],
      ['a', 'ghost'],
    ]);
    expect(lines.get('0')!.points).toHaveLength(5);
    expect(lines.has('1')).toBe(false);
  });
});
