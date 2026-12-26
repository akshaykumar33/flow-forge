import { flattenOutline, shapeOutline, type Box, type PathCommand } from '@flowforge/layout';
import { num } from './escape.js';

/** Puts shapes on paper. Which pen is used decides whether they look printed or hand-drawn. */
export interface Pen {
  rect(box: Box, radius: number, attributes: string): string;
  circle(cx: number, cy: number, r: number, attributes: string): string;
  path(commands: readonly PathCommand[], attributes: string, closed?: boolean): string;
}

export const pathData = (commands: readonly PathCommand[]) =>
  commands.map(([op, ...at]) => `${op}${at.map(num).join(' ')}`).join('');

export const PRINT: Pen = {
  rect: ({ x, y, width, height }, radius, attributes) =>
    `<rect x="${num(x)}" y="${num(y)}" width="${num(width)}" height="${num(height)}" rx="${num(radius)}" ${attributes}/>`,
  circle: (cx, cy, r, attributes) =>
    `<circle cx="${num(cx)}" cy="${num(cy)}" r="${num(r)}" ${attributes}/>`,
  path: (commands, attributes, closed = false) =>
    `<path d="${pathData(commands)}${closed ? 'Z' : ''}" ${attributes}/>`,
};

/**
 * Where a slightly unsteady hand puts a point. It depends only on the place, so the same diagram
 * always looks the same and corners that meet still meet.
 */
function unsteady(x: number, y: number, pass: number): [number, number] {
  const p = pass * 2.4;
  return [
    x + 0.9 * Math.sin(x * 0.043 + y * 0.071 + p) + 0.5 * Math.sin(y * 0.13 - x * 0.021 + p),
    y + 0.9 * Math.sin(x * 0.067 - y * 0.038 + p) + 0.5 * Math.sin(x * 0.12 + y * 0.027 - p),
  ];
}

const STEP = 14;

export function roughen(
  commands: readonly PathCommand[],
  closed: boolean,
  pass: number,
): PathCommand[] {
  const parts: PathCommand[][] = [];
  for (const command of commands) {
    if (command[0] === 'M') parts.push([]);
    parts.at(-1)!.push(command);
  }
  return parts.flatMap((part) => {
    const points = flattenOutline(part);
    if (closed) points.push(points[0]!);
    return points.flatMap((b, i): PathCommand[] => {
      const a = points[i - 1];
      if (!a) return [['M', ...unsteady(b.x, b.y, pass)]];
      const steps = Math.max(1, Math.round(Math.hypot(b.x - a.x, b.y - a.y) / STEP));
      return Array.from({ length: steps }, (_, k) => {
        const t = (k + 1) / steps;
        return ['L', ...unsteady(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, pass)] as const;
      });
    });
  });
}

/** Goes over every outline twice, like someone sketching. */
export const SKETCH: Pen = {
  rect: (box, radius, attributes) =>
    SKETCH.path(
      shapeOutline(radius > 20 ? 'stadium' : radius > 8 ? 'rounded' : 'rectangle', box),
      attributes,
      true,
    ),
  circle: (cx, cy, r, attributes) =>
    SKETCH.path(
      shapeOutline('circle', { x: cx - r, y: cy - r, width: 2 * r, height: 2 * r }),
      attributes,
      true,
    ),
  path: (commands, attributes, closed = false) => {
    const once = (pass: number, a: string) =>
      `<path d="${pathData(roughen(commands, closed, pass))}${closed ? 'Z' : ''}" ${a} stroke-linecap="round" stroke-linejoin="round"/>`;
    return (
      once(0, attributes) +
      (attributes.includes('stroke=')
        ? once(1, `${attributes.replace(/fill="[^"]*"/, 'fill="none"')} stroke-opacity="0.55"`)
        : '')
    );
  },
};
