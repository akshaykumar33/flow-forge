import type { Direction, GraphEdge } from '@flowforge/core';
import type { Box, Point } from './types.js';

export interface Route {
  points: Point[];
  label?: Box;
}

interface Options {
  direction: Direction;
  /** Ids of the boxes that lines should go around. */
  obstacles: readonly string[];
  labelSizes?: ReadonlyMap<string, { width: number; height: number }>;
  /** Look for ways around obstacles. Off while something is being dragged, to keep up. */
  careful?: boolean;
}

type Side = 'left' | 'right' | 'top' | 'bottom';
const SIDES: Side[] = ['right', 'left', 'bottom', 'top'];
const OUT: Record<Side, Point> = {
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
  top: { x: 0, y: -1 },
  bottom: { x: 0, y: 1 },
};
/** Sides a line leaves from and arrives at when the diagram is read forwards. */
const FLOW: Record<Direction, [Side, Side]> = {
  LR: ['right', 'left'],
  RL: ['left', 'right'],
  TB: ['bottom', 'top'],
  BT: ['top', 'bottom'],
};

/** How far a line goes straight out of a node before it may turn. */
const STUB = 18;
/** Room left between a line and a node it goes around. */
const CLEAR = 14;
/** Above this many boxes, only the plain routes are tried, so that work stays bounded. */
const MANY = 80;

const COST = { bend: 30, against: 60, near: 150, through: 2000, back: 1500 };
/** Closer to a box than this, a line looks like part of its border. */
const NEAR = 8;

/**
 * Draws a line with square corners for every connection. For each one it compares the ways of
 * joining two sides of two boxes and keeps the cheapest: short, few corners, through no box.
 * The same boxes always give the same lines.
 */
export function routeEdges(
  edges: readonly Pick<GraphEdge, 'id' | 'source' | 'target'>[],
  boxes: ReadonlyMap<string, Box>,
  { direction, obstacles, labelSizes, careful = true }: Options,
): Map<string, Route> {
  const walls = obstacles.flatMap((id) => {
    const box = boxes.get(id);
    return box ? [box] : [];
  });
  const tries = careful && walls.length <= MANY ? walls : [];
  const drawn = edges.filter((e) => boxes.has(e.source) && boxes.has(e.target));

  // First which sides to use, measured from their middles.
  const sides = new Map(
    drawn.map((edge) => {
      const [a, b] = [boxes.get(edge.source)!, boxes.get(edge.target)!];
      if (edge.source === edge.target) return [edge.id, ['right', 'top'] as [Side, Side]];
      let best: { cost: number; pair: [Side, Side] } | undefined;
      for (const from of SIDES) {
        for (const to of SIDES) {
          const forwards = from === FLOW[direction][0] && to === FLOW[direction][1];
          const { cost } = cheapest(port(a, from, 0.5), from, port(b, to, 0.5), to, walls, tries, [
            a,
            b,
          ]);
          const total = cost + (forwards ? 0 : COST.against);
          if (!best || total < best.cost) best = { cost: total, pair: [from, to] };
        }
      }
      return [edge.id, best!.pair];
    }),
  );

  // Then share each side out between the lines on it, in the order of where they go.
  const ends = new Map<string, { edgeId: string; end: 0 | 1; towards: number }[]>();
  for (const edge of drawn) {
    const pair = sides.get(edge.id)!;
    for (const end of [0, 1] as const) {
      const [own, other] = end === 0 ? [edge.source, edge.target] : [edge.target, edge.source];
      const far = boxes.get(other)!;
      const key = `${own}\n${pair[end]}`;
      const upright = OUT[pair[end]].x !== 0;
      const towards = upright ? far.y + far.height / 2 : far.x + far.width / 2;
      ends.set(key, [...(ends.get(key) ?? []), { edgeId: edge.id, end, towards }]);
    }
  }
  const places = new Map<string, [number, number]>(drawn.map((e) => [e.id, [0.5, 0.5]]));
  for (const list of ends.values()) {
    list.sort((a, b) => a.towards - b.towards);
    list.forEach(({ edgeId, end }, i) => {
      places.get(edgeId)![end] = (i + 1) / (list.length + 1);
    });
  }

  return new Map(
    drawn.map((edge) => {
      const [a, b] = [boxes.get(edge.source)!, boxes.get(edge.target)!];
      const [from, to] = sides.get(edge.id)!;
      const [atA, atB] = places.get(edge.id)!;
      const start = port(a, from, atA);
      const finish = straighten(start, from, port(b, to, atB), to, b);
      const points =
        edge.source === edge.target
          ? loop(start, finish)
          : cheapest(start, from, finish, to, walls, tries, [a, b]).points;
      const size = labelSizes?.get(edge.id);
      return [edge.id, { points, ...(size && { label: labelBox(points, size, walls) }) }];
    }),
  );
}

function port(box: Box, side: Side, at: number): Point {
  switch (side) {
    case 'left':
      return { x: box.x, y: box.y + box.height * at };
    case 'right':
      return { x: box.x + box.width, y: box.y + box.height * at };
    case 'top':
      return { x: box.x + box.width * at, y: box.y };
    case 'bottom':
      return { x: box.x + box.width * at, y: box.y + box.height };
  }
}

/** Two nodes that are nearly level get a straight line, not one with a tiny step in it. */
function straighten(start: Point, from: Side, end: Point, to: Side, box: Box): Point {
  if (OUT[from].x + OUT[to].x !== 0 || OUT[from].y + OUT[to].y !== 0) return end;
  if (OUT[from].x !== 0) {
    const inside = start.y > box.y + 8 && start.y < box.y + box.height - 8;
    return inside && Math.abs(start.y - end.y) < 12 ? { ...end, y: start.y } : end;
  }
  const inside = start.x > box.x + 8 && start.x < box.x + box.width - 8;
  return inside && Math.abs(start.x - end.x) < 12 ? { ...end, x: start.x } : end;
}

const loop = (start: Point, end: Point): Point[] => [
  start,
  { x: start.x + 28, y: start.y },
  { x: start.x + 28, y: end.y - 28 },
  { x: end.x, y: end.y - 28 },
  end,
];

/** The best line from one port to another, leaving and arriving squarely. */
function cheapest(
  start: Point,
  from: Side,
  end: Point,
  to: Side,
  walls: readonly Box[],
  tries: readonly Box[],
  ends: readonly Box[],
): { points: Point[]; cost: number } {
  const [u, v] = [OUT[from], OUT[to]];
  // Facing each other, the two ends share the gap between them.
  const facing = u.x + v.x === 0 && u.y + v.y === 0;
  const gap = (end.x - start.x) * u.x + (end.y - start.y) * u.y;
  const stub = facing && gap > 0 ? Math.min(STUB, gap / 2) : STUB;
  const p = { x: start.x + u.x * stub, y: start.y + u.y * stub };
  const q = { x: end.x + v.x * stub, y: end.y + v.y * stub };

  const xs = new Set([(p.x + q.x) / 2, p.x, q.x]);
  const ys = new Set([(p.y + q.y) / 2, p.y, q.y]);
  for (const wall of tries) {
    xs.add(wall.x - CLEAR).add(wall.x + wall.width + CLEAR);
    ys.add(wall.y - CLEAR).add(wall.y + wall.height + CLEAR);
  }
  let best: { points: Point[]; cost: number } | undefined;
  const consider = (...middle: Point[]) => {
    const points = tidy([start, p, ...middle, q, end]);
    const cost = costOf(points, walls, ends, best?.cost ?? Infinity);
    if (!best || cost < best.cost) best = { points, cost };
  };
  for (const x of xs) consider({ x, y: p.y }, { x, y: q.y });
  for (const y of ys) consider({ x: p.x, y }, { x: q.x, y });
  return best!;
}

/** Without repeated points and points in the middle of a straight run. */
function tidy(points: readonly Point[]): Point[] {
  const kept: Point[] = [];
  for (const point of points) {
    const [a, b] = [kept.at(-2), kept.at(-1)];
    if (b && b.x === point.x && b.y === point.y) continue;
    const onward =
      a &&
      b &&
      ((a.x === b.x && b.x === point.x && (b.y - a.y) * (point.y - b.y) > 0) ||
        (a.y === b.y && b.y === point.y && (b.x - a.x) * (point.x - b.x) > 0));
    if (onward) kept.pop();
    kept.push(point);
  }
  return kept;
}

function costOf(
  points: readonly Point[],
  walls: readonly Box[],
  ends: readonly Box[],
  limit: number,
): number {
  let cost = (points.length - 2) * COST.bend;
  for (let i = 1; i < points.length; i++) {
    const [a, b, c] = [points[i - 1]!, points[i]!, points[i + 1]];
    cost += Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
    // Going back over itself.
    if (c && (b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y) < 0) cost += COST.back;
  }
  if (cost >= limit) return cost;
  for (let i = 1; i < points.length; i++) {
    const [a, b] = [points[i - 1]!, points[i]!];
    for (const wall of walls) {
      if (crosses(a, b, wall)) cost += COST.through;
      else if (!ends.includes(wall) && crosses(a, b, grown(wall))) cost += COST.near;
    }
    if (cost >= limit) return cost;
  }
  return cost;
}

const grown = ({ x, y, width, height }: Box): Box => ({
  x: x - NEAR,
  y: y - NEAR,
  width: width + 2 * NEAR,
  height: height + 2 * NEAR,
});

/** Whether a level or upright line goes through a box. Touching its edge does not count. */
const crosses = (a: Point, b: Point, { x, y, width, height }: Box) =>
  Math.max(a.x, b.x) > x + 1 &&
  Math.min(a.x, b.x) < x + width - 1 &&
  Math.max(a.y, b.y) > y + 1 &&
  Math.min(a.y, b.y) < y + height - 1;

/** Beside the longest part of the line that leaves the label clear of the nodes. */
function labelBox(
  points: readonly Point[],
  { width, height }: { width: number; height: number },
  walls: readonly Box[],
): Box {
  const spots = points
    .slice(1)
    .map((b, i) => ({ a: points[i]!, b }))
    .map(({ a, b }) => ({ a, b, long: Math.abs(b.x - a.x) + Math.abs(b.y - a.y) }))
    .sort((s, t) => t.long - s.long)
    .flatMap(({ a, b }) => {
      const [x, y] = [(a.x + b.x) / 2, (a.y + b.y) / 2];
      return a.y === b.y
        ? [
            { x: x - width / 2, y: y + 5, width, height },
            { x: x - width / 2, y: y - 5 - height, width, height },
          ]
        : [
            { x: x + 6, y: y - height / 2, width, height },
            { x: x - 6 - width, y: y - height / 2, width, height },
          ];
    });
  const free = (s: Box) =>
    !walls.some(
      (w) =>
        s.x < w.x + w.width && w.x < s.x + s.width && s.y < w.y + w.height && w.y < s.y + s.height,
    );
  return spots.find(free) ?? spots[0]!;
}
