import type { GraphModel } from '@flowforge/core';
import type { Box, LayoutResult, Point } from '@flowforge/layout';
import type { Edit, Position, Size } from '@flowforge/parser';
import { hit } from './hit';

export type Boxes = Readonly<Record<string, Box>>;
export type Alignment = 'left' | 'centre' | 'right' | 'top' | 'middle' | 'bottom';
export type Axis = 'x' | 'y';

export const middleOf = ({ x, y, width, height }: Box): Point => ({
  x: x + width / 2,
  y: y + height / 2,
});

/** From a point in the drawing to the coordinates that the source uses. */
export function toSource({ origin = { x: 0, y: 0 } }: LayoutResult, { x, y }: Point): Position {
  // Adding 0 turns -0 into 0.
  return { x: Math.round(x + origin.x) + 0, y: Math.round(y + origin.y) + 0 };
}

/**
 * Keeps every node where it is and puts some somewhere else. All of them, because a diagram that
 * is partly arranged by FlowForge would move under the person who is arranging it.
 */
export function pins(
  model: GraphModel,
  layout: LayoutResult,
  moved: Boxes = {},
): Extract<Edit, { type: 'place' }> {
  const nodes: Record<string, { position?: Position; size?: Size }> = {};
  for (const { id, position } of model.nodes) {
    const was = layout.nodes[id];
    const box = moved[id] ?? was;
    if (!box || !was || (position && !moved[id])) continue;
    const resized = box.width !== was.width || box.height !== was.height;
    nodes[id] = {
      position: toSource(layout, middleOf(box)),
      ...(resized && {
        size: { width: Math.round(box.width), height: Math.round(box.height) },
      }),
    };
  }
  return { type: 'place', nodes };
}

const pick = (layout: LayoutResult, ids: readonly string[]): [string, Box][] =>
  ids.flatMap((id) => {
    const box = layout.nodes[id];
    return box ? [[id, box] as [string, Box]] : [];
  });

export const moveBy = (layout: LayoutResult, ids: readonly string[], { x, y }: Point): Boxes =>
  Object.fromEntries(
    pick(layout, ids).map(([id, b]) => [id, { ...b, x: b.x + x, y: b.y + y }] as const),
  );

export function around(boxes: readonly Box[]): Box {
  const x = Math.min(...boxes.map((b) => b.x));
  const y = Math.min(...boxes.map((b) => b.y));
  return {
    x,
    y,
    width: Math.max(...boxes.map((b) => b.x + b.width)) - x,
    height: Math.max(...boxes.map((b) => b.y + b.height)) - y,
  };
}

/** Space between what is copied and its copy. */
const GAP = 28;

/**
 * The nearest move that takes boxes clear of everything in the drawing: across their short side
 * first, so that a row is copied below itself and a column beside itself.
 */
export function clear(boxes: readonly Box[], taken: readonly Box[]): Point {
  const { width, height } = around(boxes);
  const [down, right] = [
    { x: 0, y: height + GAP },
    { x: width + GAP, y: 0 },
  ];
  const ways = width >= height ? [down, right] : [right, down];
  const free = ({ x, y }: Point) =>
    boxes.every((b) =>
      taken.every(
        (t) =>
          b.x + x >= t.x + t.width + GAP / 2 ||
          b.x + x + b.width + GAP / 2 <= t.x ||
          b.y + y >= t.y + t.height + GAP / 2 ||
          b.y + y + b.height + GAP / 2 <= t.y,
      ),
    );
  for (let far = 1; far < 50; far++) {
    for (const sign of [1, -1]) {
      for (const way of ways) {
        // Adding 0 turns -0 into 0.
        const by = { x: way.x * far * sign + 0, y: way.y * far * sign + 0 };
        if (free(by)) return by;
      }
    }
  }
  return ways[0]!;
}

export function aligned(layout: LayoutResult, ids: readonly string[], how: Alignment): Boxes {
  const chosen = pick(layout, ids);
  const all = around(chosen.map(([, b]) => b));
  const to: Record<Alignment, (b: Box) => Partial<Box>> = {
    left: () => ({ x: all.x }),
    centre: (b) => ({ x: all.x + (all.width - b.width) / 2 }),
    right: (b) => ({ x: all.x + all.width - b.width }),
    top: () => ({ y: all.y }),
    middle: (b) => ({ y: all.y + (all.height - b.height) / 2 }),
    bottom: (b) => ({ y: all.y + all.height - b.height }),
  };
  return Object.fromEntries(chosen.map(([id, b]) => [id, { ...b, ...to[how](b) }]));
}

/** Leaves the outer two where they are and makes the gaps between all of them equal. */
export function distributed(layout: LayoutResult, ids: readonly string[], axis: Axis): Boxes {
  const long = axis === 'x' ? 'width' : 'height';
  const chosen = pick(layout, ids).sort(([, a], [, b]) => a[axis] - b[axis]);
  const all = around(chosen.map(([, b]) => b));
  const filled = chosen.reduce((sum, [, b]) => sum + b[long], 0);
  const gap = (all[long] - filled) / Math.max(1, chosen.length - 1);
  let at = all[axis];
  return Object.fromEntries(
    chosen.map(([id, b]) => {
      const box = { ...b, [axis]: at };
      at += b[long] + gap;
      return [id, box];
    }),
  );
}

export interface Guide {
  axis: Axis;
  at: number;
  from: number;
  to: number;
}

/** Pulls a move onto the edges and middles of the other nodes when it comes close to them. */
export function snap(
  layout: LayoutResult,
  ids: readonly string[],
  by: Point,
  reach: number,
): { by: Point; guides: Guide[] } {
  const moving = new Set(ids);
  const own = around(Object.values(moveBy(layout, ids, by)));
  const others = Object.entries(layout.nodes)
    .filter(([id]) => !moving.has(id))
    .map(([, b]) => b);
  const guides: Guide[] = [];
  const next = { ...by };
  for (const axis of ['x', 'y'] as const) {
    const [long, across, wide] =
      axis === 'x' ? (['width', 'y', 'height'] as const) : (['height', 'x', 'width'] as const);
    const lines = (b: Box) => [b[axis] + b[long] / 2, b[axis], b[axis] + b[long]];
    let best: { off: number; at: number; other: Box } | undefined;
    for (const other of others) {
      for (const at of lines(other)) {
        for (const line of lines(own)) {
          const off = at - line;
          if (Math.abs(off) <= reach && (!best || Math.abs(off) < Math.abs(best.off))) {
            best = { off, at, other };
          }
        }
      }
    }
    if (!best) continue;
    next[axis] += best.off;
    guides.push({
      axis,
      at: best.at,
      from: Math.min(own[across], best.other[across]),
      to: Math.max(own[across] + own[wide], best.other[across] + best.other[wide]),
    });
  }
  return { by: next, guides };
}

/** Every node in a group, and in the groups inside it. */
export const membersOf = (model: GraphModel, groupId: string): string[] => [
  ...model.nodes.filter((n) => n.groupId === groupId).map((n) => n.id),
  ...model.groups.filter((g) => g.parentId === groupId).flatMap((g) => membersOf(model, g.id)),
];

/** Groups that move as a whole, because everything in them does. */
export function groupsWithin(model: GraphModel, ids: readonly string[]): Set<string> {
  const moving = new Set(ids);
  return new Set(
    model.groups
      .filter((g) => membersOf(model, g.id).every((id) => moving.has(id)))
      .map((g) => g.id),
  );
}

/**
 * The group each moved node ends up in, where that is a different one. A node dropped in a group's
 * frame joins it and one dragged out leaves it. A group whose nodes all move goes along with them.
 */
export function regrouped(
  model: GraphModel,
  layout: LayoutResult,
  moved: Boxes,
): Map<string, string | undefined> {
  const whole = groupsWithin(model, Object.keys(moved));
  const standing = {
    ...layout,
    groups: Object.fromEntries(Object.entries(layout.groups).filter(([id]) => !whole.has(id))),
  };
  const changes = new Map<string, string | undefined>();
  for (const { id, groupId } of model.nodes) {
    const box = moved[id];
    if (!box || (groupId !== undefined && whole.has(groupId))) continue;
    const to = hit(standing, middleOf(box)).groupId;
    if (to !== groupId) changes.set(id, to);
  }
  return changes;
}
