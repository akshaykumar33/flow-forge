import type { LayoutResult, Point } from '@flowforge/layout';
import { distanceTo } from './flow/geometry';

/** What a pointer is over, in diagram coordinates. */
export function hit(layout: LayoutResult, { x, y }: Point): { nodeId?: string; groupId?: string } {
  const over = (boxes: LayoutResult['nodes'] | LayoutResult['groups']) =>
    Object.entries(boxes)
      .filter(([, b]) => x >= b.x && x <= b.x + b.width && y >= b.y && y <= b.y + b.height)
      // Groups contain each other; the smallest is the innermost.
      .sort(([, a], [, b]) => a.width * a.height - b.width * b.height)[0]?.[0];
  const nodeId = over(layout.nodes);
  const groupId = over(layout.groups);
  return { ...(nodeId !== undefined && { nodeId }), ...(groupId !== undefined && { groupId }) };
}

/** The nodes a frame between two corners touches. */
export function within(layout: LayoutResult, a: Point, b: Point): string[] {
  return Object.entries(layout.nodes)
    .filter(
      ([, n]) =>
        n.x < Math.max(a.x, b.x) &&
        n.x + n.width > Math.min(a.x, b.x) &&
        n.y < Math.max(a.y, b.y) &&
        n.y + n.height > Math.min(a.y, b.y),
    )
    .map(([id]) => id);
}

/** The group whose title is at a point. It is the handle for the whole group. */
export function titleAt(layout: LayoutResult, point: Point): string | undefined {
  const { nodeId, groupId } = hit(layout, point);
  if (nodeId !== undefined || groupId === undefined) return undefined;
  const { y, title } = layout.groups[groupId]!;
  return point.y <= Math.max(y + 32, title.y + title.height + 4) ? groupId : undefined;
}

/** The connection within reach of a point, if any. */
export function edgeAt(layout: LayoutResult, point: Point, reach: number): string | undefined {
  return Object.entries(layout.edges)
    .map(([id, { points }]) => ({ id, far: distanceTo(points, point) }))
    .filter(({ far }) => far <= reach)
    .sort((a, b) => a.far - b.far)[0]?.id;
}
