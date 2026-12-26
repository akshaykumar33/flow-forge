import type { PathCommand, Point } from '@flowforge/layout';
import type { Look } from './look.js';

/**
 * Largest corner per style. A curve with legs of length r cuts r/4 into the inside of its corner,
 * and layout keeps nodes 20 px from lines, so 60 can never touch a node.
 */
const RADIUS = { sharp: 0, rounded: 10, curved: 60 } as const;
/** Kept straight before each end, so arrowheads point along their line. */
const STRAIGHT = 14;

/** The line drawn for a route. Everything that follows a connection must use this. */
export function connectorPath(
  points: readonly Point[],
  style: Look['connectors'] = 'sharp',
): PathCommand[] {
  return points.flatMap((b, i): PathCommand[] => {
    const a = points[i - 1];
    const c = points[i + 1];
    if (!a) return [['M', b.x, b.y]];
    if (!c) return [['L', b.x, b.y]];
    const before = Math.hypot(b.x - a.x, b.y - a.y);
    const after = Math.hypot(c.x - b.x, c.y - b.y);
    const r = Math.min(
      RADIUS[style],
      i === 1 ? before - STRAIGHT : before / 2,
      i === points.length - 2 ? after - STRAIGHT : after / 2,
    );
    if (r < 1) return [['L', b.x, b.y]];
    const from = { x: b.x + ((a.x - b.x) * r) / before, y: b.y + ((a.y - b.y) * r) / before };
    const to = { x: b.x + ((c.x - b.x) * r) / after, y: b.y + ((c.y - b.y) * r) / after };
    const towards = (p: Point) =>
      [p.x + ((b.x - p.x) * 2) / 3, p.y + ((b.y - p.y) * 2) / 3] as const;
    return [
      ['L', from.x, from.y],
      ['C', ...towards(from), ...towards(to), to.x, to.y],
    ];
  });
}
