import type { GraphModel, GraphNode } from '@flowforge/core';
import type { Box, LayoutResult } from '@flowforge/layout';
import { describe, expect, it } from 'vitest';
import { titleAt, within } from '../src/hit';
import {
  aligned,
  clear,
  distributed,
  membersOf,
  moveBy,
  pins,
  regrouped,
  snap,
} from '../src/placing';
import { SHAPE_LIST, SHAPE_SECTIONS } from '../src/shapes';

const box = (x: number, y: number, width = 100, height = 50): Box => ({ x, y, width, height });
const layout = {
  width: 1000,
  height: 1000,
  origin: { x: -50, y: 10 },
  nodes: { a: box(20, 60), b: box(220, 63), c: box(500, 400, 60, 80), d: box(520, 700) },
  edges: {},
  groups: {
    g: { ...box(0, 0, 400, 200), title: { ...box(20, 10, 40, 16), lines: ['G'] } },
    h: { ...box(450, 350, 300, 200), title: { ...box(470, 360, 40, 16), lines: ['H'] } },
  },
} as unknown as LayoutResult;
const node = (id: string, groupId?: string, more: Partial<GraphNode> = {}) =>
  ({
    id,
    label: id,
    shape: 'rectangle',
    inferences: [],
    ...(groupId && { groupId }),
    ...more,
  }) as GraphNode;
const model = {
  nodes: [node('a', 'g'), node('b', 'g', { position: { x: 1, y: 2 } }), node('c', 'h'), node('d')],
  groups: [
    { id: 'g', label: 'G' },
    { id: 'h', label: 'H' },
  ],
  edges: [],
} as unknown as GraphModel;

describe('placing', () => {
  it('fixes every node where it is, in the coordinates of the source', () => {
    const { nodes } = pins(model, layout, moveBy(layout, ['d'], { x: 10, y: 0 }));
    expect(nodes).toEqual({
      a: { position: { x: 20, y: 95 } },
      // Already has a place and did not move, so nothing is written about b.
      c: { position: { x: 480, y: 450 } },
      d: { position: { x: 530, y: 735 } },
    });
    const wider = pins(model, layout, { d: box(520, 700, 160, 50) }).nodes['d'];
    expect(wider).toEqual({ position: { x: 550, y: 735 }, size: { width: 160, height: 50 } });
  });

  it('lines nodes up and spaces them out', () => {
    expect(aligned(layout, ['a', 'c'], 'right')['a']!.x).toBe(460);
    expect(aligned(layout, ['a', 'b'], 'middle')['b']!.y).toBe(
      aligned(layout, ['a', 'b'], 'middle')['a']!.y,
    );
    const spaced = distributed(layout, ['c', 'a', 'b'], 'x');
    expect(spaced['a']!.x).toBe(20);
    expect(spaced['c']!.x).toBe(500);
    expect(spaced['b']!.x - 120).toBe(500 - (spaced['b']!.x + 100));
  });

  it('pulls a move onto a neighbour that is close, and only then', () => {
    const near = snap(layout, ['b'], { x: 0, y: 0 }, 6);
    expect(near.by).toEqual({ x: 0, y: -3 });
    expect(near.guides).toMatchObject([{ axis: 'y' }]);
    expect(snap(layout, ['b'], { x: 0, y: 40 }, 6)).toEqual({ by: { x: 0, y: 40 }, guides: [] });
  });

  it('moves a node between groups, and a whole group as it is', () => {
    const to = (ids: string[], x: number, y: number) => [
      ...regrouped(model, layout, moveBy(layout, ids, { x, y })),
    ];
    expect(to(['a'], 20, 20)).toEqual([]);
    expect(to(['a'], 0, 600)).toEqual([['a', undefined]]);
    expect(to(['a'], 500, 350)).toEqual([['a', 'h']]);
    expect(to(['d'], 0, -250)).toEqual([['d', 'h']]);
    expect(to(['a', 'b'], 500, 350)).toEqual([]);
    expect(membersOf(model, 'g')).toEqual(['a', 'b']);
  });

  it('takes a group by its title', () => {
    expect(titleAt(layout, { x: 30, y: 15 })).toBe('g');
    expect(titleAt(layout, { x: 30, y: 150 })).toBeUndefined();
    expect(titleAt(layout, { x: 30, y: 70 })).toBeUndefined();
  });
});

it('has every shape in one section of the library', () => {
  const listed = SHAPE_SECTIONS.flatMap(([, shapes]) => shapes);
  expect([...listed].sort()).toEqual(SHAPE_LIST.map(([shape]) => shape).sort());
});

describe('making room for copies', () => {
  const row = [box(0, 0), box(200, 0)];
  it('puts a row below itself and a column beside itself', () => {
    expect(clear(row, row)).toEqual({ x: 0, y: 78 });
    const column = [box(0, 0), box(0, 200)];
    expect(clear(column, column)).toEqual({ x: 128, y: 0 });
  });
  it('goes past whatever is already there', () => {
    expect(clear(row, [...row, box(0, 78), box(320, 0)])).toEqual({ x: 0, y: -78 });
    expect(clear(row, [...row, box(0, 78), box(320, 0), box(0, -78), box(-120, 0)])).toEqual({
      x: 0,
      y: 156,
    });
  });
});

describe('selecting an area', () => {
  it('takes every node the frame touches, whichever corner it was drawn from', () => {
    expect(within(layout, { x: 0, y: 0 }, { x: 230, y: 70 })).toEqual(['a', 'b']);
    expect(within(layout, { x: 230, y: 70 }, { x: 0, y: 0 })).toEqual(['a', 'b']);
    expect(within(layout, { x: 130, y: 0 }, { x: 210, y: 300 })).toEqual([]);
  });
});
