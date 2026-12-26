import type { Direction, NodeShape } from '@flowforge/core';
import type { Box, Point } from './types.js';

/** One step of a closed outline, in absolute coordinates. The last point joins the first. */
export type PathCommand =
  | readonly ['M' | 'L', number, number]
  | readonly ['C', number, number, number, number, number, number];

const { PI, cos, sin, tan, sqrt, ceil, abs, max } = Math;

/** Heights of the parts that decorate a shape, shared by sizing, outlines and drawing. */
export const HEADER = 18;
const WAVE = 6;
const TAIL = 11;
export const BASE = 9;
export const DEPTH = 12;
const ROOF = 20;
export const RACK = 13;
const STACK = 4;

/** An elliptical arc as cubic curves. Angles are clockwise from the right, in radians. */
export function arc(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  from: number,
  to: number,
): PathCommand[] {
  const steps = max(1, ceil(abs(to - from) / (PI / 2) - 1e-9));
  const step = (to - from) / steps;
  const k = (4 / 3) * tan(step / 4);
  return Array.from({ length: steps }, (_, i) => {
    const a = from + i * step;
    const b = a + step;
    return [
      'C',
      cx + rx * (cos(a) - k * sin(a)),
      cy + ry * (sin(a) + k * cos(a)),
      cx + rx * (cos(b) + k * sin(b)),
      cy + ry * (sin(b) - k * cos(b)),
      cx + rx * cos(b),
      cy + ry * sin(b),
    ] as const;
  });
}

const polygon = (...points: [number, number][]): PathCommand[] =>
  points.map(([x, y], i) => [i === 0 ? 'M' : 'L', x, y] as const);

function roundedRect({ x, y, width: w, height: h }: Box, radius: number): PathCommand[] {
  const r = Math.min(radius, w / 2, h / 2);
  return [
    ['M', x + r, y],
    ['L', x + w - r, y],
    ...arc(x + w - r, y + r, r, r, -PI / 2, 0),
    ['L', x + w, y + h - r],
    ...arc(x + w - r, y + h - r, r, r, 0, PI / 2),
    ['L', x + r, y + h],
    ...arc(x + r, y + h - r, r, r, PI / 2, PI),
    ['L', x, y + r],
    ...arc(x + r, y + r, r, r, PI, (3 * PI) / 2),
  ];
}

const ellipse = ({ x, y, width: w, height: h }: Box): PathCommand[] => [
  ['M', x + w, y + h / 2],
  ...arc(x + w / 2, y + h / 2, w / 2, h / 2, 0, 2 * PI),
];

/** One gentle S-curve, `WAVE` px above and below its line. */
function wave(fromX: number, toX: number, y: number, sign = 1): PathCommand {
  const reach = (sign * WAVE) / 0.2887;
  const dx = (toX - fromX) / 3;
  return ['C', fromX + dx, y + reach, toX - dx, y - reach, toX, y];
}

function cylinder({ x, y, width: w, height: h }: Box, ry: number): PathCommand[] {
  return [
    ['M', x, y + ry],
    ...arc(x + w / 2, y + ry, w / 2, ry, PI, 2 * PI),
    ['L', x + w, y + h - ry],
    ...arc(x + w / 2, y + h - ry, w / 2, ry, 0, PI),
  ];
}

/** The sheets of a stack, back to front. */
export function stackBoxes({ x, y, width, height }: Box): Box[] {
  const [w, h] = [width - 2 * STACK, height - 2 * STACK];
  return [2, 1, 0].map((i) => ({ x: x + i * STACK, y: y + (2 - i) * STACK, width: w, height: h }));
}

/** The closed outline of a shape filling `box`. Drawing and arrow ends both use it. */
export function shapeOutline(shape: NodeShape, box: Box): PathCommand[] {
  const { x, y, width: w, height: h } = box;
  const [right, bottom, cx, cy] = [x + w, y + h, x + w / 2, y + h / 2];
  const slant = h / 4;
  /** Corners, and curves, as fractions of the box. */
  const part = (...points: [number, number][]) =>
    polygon(...points.map(([px, py]): [number, number] => [x + px * w, y + py * h]));
  const part6 = (...f: [number, number, number, number, number, number]): PathCommand => [
    'C',
    x + f[0] * w,
    y + f[1] * h,
    x + f[2] * w,
    y + f[3] * h,
    x + f[4] * w,
    y + f[5] * h,
  ];
  switch (shape) {
    case 'rounded':
      return roundedRect(box, 14);
    case 'stadium':
      return roundedRect(box, h / 2);
    case 'cylinder':
    case 'lined-cylinder':
      return cylinder(box, 8);
    case 'circle':
    case 'double-circle':
    case 'start':
    case 'stop':
    case 'junction':
    case 'summary':
      return ellipse(box);
    case 'asymmetric':
      return polygon([x, y], [right, y], [right, bottom], [x, bottom], [x + h / 3, cy]);
    case 'diamond':
      return polygon([cx, y], [right, cy], [cx, bottom], [x, cy]);
    case 'hexagon':
      return polygon(
        [x + slant, y],
        [right - slant, y],
        [right, cy],
        [right - slant, bottom],
        [x + slant, bottom],
        [x, cy],
      );
    case 'parallelogram':
      return polygon([x + slant, y], [right, y], [right - slant, bottom], [x, bottom]);
    case 'parallelogram-alt':
      return polygon([x, y], [right - slant, y], [right, bottom], [x + slant, bottom]);
    case 'trapezoid':
      return polygon([x + slant, y], [right - slant, y], [right, bottom], [x, bottom]);
    case 'trapezoid-alt':
      return polygon([x, y], [right, y], [right - slant, bottom], [x + slant, bottom]);
    case 'document':
    case 'lined-document':
    case 'tagged-document':
      return [
        ['M', x, y],
        ['L', right, y],
        ['L', right, bottom - WAVE],
        wave(right, x, bottom - WAVE),
      ];
    case 'documents':
    case 'processes': {
      const front = stackBoxes(box)[2]!;
      const [fr, fb] = [x + front.width, y + h];
      const s = STACK;
      const top: PathCommand[] = polygon(
        [x, y + 2 * s],
        [x + s, y + 2 * s],
        [x + s, y + s],
        [x + 2 * s, y + s],
        [x + 2 * s, y],
        [right, y],
      );
      const end = shape === 'documents' ? fb - WAVE : fb;
      return [
        ...top,
        ['L', right, end - 2 * s],
        ['L', right - s, end - 2 * s],
        ['L', right - s, end - s],
        ['L', fr, end - s],
        ['L', fr, end],
        shape === 'documents' ? wave(fr, x, end) : ['L', x, end],
      ];
    }
    case 'card':
      return polygon([x + 12, y], [right, y], [right, bottom], [x, bottom], [x, y + 12]);
    case 'stored-data':
      return [
        ['M', x + 8, y],
        ['L', right, y],
        ...arc(right, cy, 8, h / 2, -PI / 2, (-3 * PI) / 2),
        ['L', x + 8, bottom],
        ...arc(x + 8, cy, 8, h / 2, PI / 2, (3 * PI) / 2),
      ];
    case 'horizontal-cylinder':
      return [
        ['M', x + 9, y],
        ['L', right - 9, y],
        ...arc(right - 9, cy, 9, h / 2, -PI / 2, PI / 2),
        ['L', x + 9, bottom],
        ...arc(x + 9, cy, 9, h / 2, PI / 2, (3 * PI) / 2),
      ];
    case 'bucket':
      return [
        ['M', x, y + 7],
        ...arc(cx, y + 7, w / 2, 7, PI, 2 * PI),
        ['L', right - 10, bottom - 5],
        ...arc(cx, bottom - 5, w / 2 - 10, 5, 0, PI),
      ];
    case 'manual-input':
      return polygon([x, y + 14], [right, y], [right, bottom], [x, bottom]);
    case 'display':
      return [
        ['M', x + h / 3, y],
        ['L', right - h / 3, y],
        ...arc(right - h / 3, cy, h / 3, h / 2, -PI / 2, PI / 2),
        ['L', x + h / 3, bottom],
        ['L', x, cy],
      ];
    case 'delay':
      return [
        ['M', x, y],
        ['L', right - h / 2, y],
        ...arc(right - h / 2, cy, h / 2, h / 2, -PI / 2, PI / 2),
        ['L', x, bottom],
      ];
    case 'loop-limit':
      return polygon(
        [x + 12, y],
        [right - 12, y],
        [right, y + 12],
        [right, bottom],
        [x, bottom],
        [x, y + 12],
      );
    case 'paper-tape':
      return [
        ['M', x, y + WAVE],
        wave(x, right, y + WAVE),
        ['L', right, bottom - WAVE],
        // Backwards along the same curve as the top, so the tape keeps one width.
        wave(right, x, bottom - WAVE, -1),
      ];
    case 'triangle':
      return polygon([cx, y], [right, bottom], [x, bottom]);
    case 'triangle-down':
      return polygon([x, y], [right, y], [cx, bottom]);
    case 'collate':
      return polygon([x, y], [right, y], [cx, cy], [right, bottom], [x, bottom], [cx, cy]);
    case 'bolt':
      return polygon(
        [x + w * 0.62, y],
        [x, y + h * 0.58],
        [x + w * 0.46, y + h * 0.54],
        [x + w * 0.36, bottom],
        [right, y + h * 0.4],
        [x + w * 0.54, y + h * 0.44],
      );
    case 'cloud': {
      // Two puffs on top, a rounded end on each side and a flat base, as fractions of the box.
      return [
        ['M', x + 0.18 * w, bottom],
        part6(0.06, 1, 0, 0.86, 0, 0.7),
        part6(0, 0.52, 0.07, 0.4, 0.17, 0.38),
        part6(0.16, 0.1, 0.38, -0.02, 0.5, 0.14),
        part6(0.6, -0.1, 0.86, 0, 0.84, 0.34),
        part6(0.95, 0.36, 1, 0.5, 1, 0.68),
        part6(1, 0.86, 0.94, 1, 0.82, 1),
      ];
    }
    case 'bang':
      return polygon(
        ...Array.from({ length: 24 }, (_, i): [number, number] => {
          const [angle, r] = [(i * PI) / 12, i % 2 ? 0.84 : 1];
          return [cx + (w / 2) * r * cos(angle), cy + (h / 2) * r * sin(angle)];
        }),
      );
    case 'person': {
      const [head, shoulder] = [14, 24];
      const neck = Math.atan2(shoulder - head, sqrt(head ** 2 - (shoulder - head) ** 2));
      const r = 12;
      return [
        ['M', x + r, y + shoulder],
        ['L', cx + head * cos(PI - neck), y + shoulder],
        ...arc(cx, y + head, head, head, PI - neck, 2 * PI + neck),
        ['L', right - r, y + shoulder],
        ...arc(right - r, y + shoulder + r, r, r, -PI / 2, 0),
        ['L', right, bottom - 6],
        ...arc(right - 6, bottom - 6, 6, 6, 0, PI / 2),
        ['L', x + 6, bottom],
        ...arc(x + 6, bottom - 6, 6, 6, PI / 2, PI),
        ['L', x, y + shoulder + r],
        ...arc(x + r, y + shoulder + r, r, r, PI, (3 * PI) / 2),
      ];
    }
    case 'folder': {
      const tab = Math.min(48, w * 0.45);
      return polygon(
        [x, y],
        [x + tab - 8, y],
        [x + tab, y + 9],
        [right, y + 9],
        [right, bottom],
        [x, bottom],
      );
    }
    case 'ellipse':
      return ellipse(box);
    case 'pentagon':
      return part([0.5, 0], [1, 0.4], [0.82, 1], [0.18, 1], [0, 0.4]);
    case 'octagon': {
      const c = Math.min(w, h) * 0.28;
      return polygon(
        [x + c, y],
        [right - c, y],
        [right, y + c],
        [right, bottom - c],
        [right - c, bottom],
        [x + c, bottom],
        [x, bottom - c],
        [x, y + c],
      );
    }
    case 'star':
      return part(
        ...Array.from({ length: 10 }, (_, i): [number, number] => {
          const [angle, r] = [(i * PI) / 5 - PI / 2, i % 2 ? 0.6 : 1];
          // A five-pointed star reaches 0.951 to each side and 0.809 down.
          return [0.5 + (r * cos(angle)) / 1.902, (1 + r * sin(angle)) / 1.809];
        }),
      );
    case 'plus':
      return part(
        ...([
          [0.28, 0],
          [0.72, 0],
          [0.72, 0.25],
          [1, 0.25],
          [1, 0.75],
          [0.72, 0.75],
          [0.72, 1],
          [0.28, 1],
          [0.28, 0.75],
          [0, 0.75],
          [0, 0.25],
          [0.28, 0.25],
        ] as [number, number][]),
      );
    case 'heart':
      return [
        ['M', cx, bottom],
        part6(0.2, 0.8, 0, 0.6, 0, 0.32),
        part6(0, 0.12, 0.12, 0, 0.27, 0),
        part6(0.38, 0, 0.46, 0.06, 0.5, 0.16),
        part6(0.54, 0.06, 0.62, 0, 0.73, 0),
        part6(0.88, 0, 1, 0.12, 1, 0.32),
        part6(1, 0.6, 0.8, 0.8, 0.5, 1),
      ];
    case 'shield':
      return [
        ['M', cx, y],
        part6(0.62, 0.07, 0.8, 0.1, 1, 0.1),
        ['L', right, y + h * 0.5],
        part6(1, 0.78, 0.76, 0.92, 0.5, 1),
        part6(0.24, 0.92, 0, 0.78, 0, 0.5),
        ['L', x, y + h * 0.1],
        part6(0.2, 0.1, 0.38, 0.07, 0.5, 0),
      ];
    case 'arrow-right':
    case 'arrow-left':
    case 'arrow-both': {
      const [head, edge] = [h * 0.4, h * 0.18];
      const pointRight: [number, number][] = [
        [right - head, y + edge],
        [right - head, y],
        [right, cy],
        [right - head, bottom],
        [right - head, bottom - edge],
      ];
      const pointLeft: [number, number][] = [
        [x + head, bottom - edge],
        [x + head, bottom],
        [x, cy],
        [x + head, y],
        [x + head, y + edge],
      ];
      return polygon(
        ...(shape === 'arrow-left'
          ? ([
              [right, y + edge],
              [right, bottom - edge],
            ] as [number, number][])
          : pointRight),
        ...(shape === 'arrow-right'
          ? ([
              [x, bottom - edge],
              [x, y + edge],
            ] as [number, number][])
          : pointLeft),
      );
    }
    case 'chevron':
      return polygon(
        [x, y],
        [right - h / 3, y],
        [right, cy],
        [right - h / 3, bottom],
        [x, bottom],
        [x + h / 3, cy],
      );
    case 'ticket':
      return [
        ['M', x, y],
        ['L', right, y],
        ['L', right, cy - 7],
        ...arc(right, cy, 7, 7, -PI / 2, (-3 * PI) / 2),
        ['L', right, bottom],
        ['L', x, bottom],
        ['L', x, cy + 7],
        ...arc(x, cy, 7, 7, PI / 2, -PI / 2),
      ];
    case 'speech': {
      const bubble = roundedRect({ x, y, width: w, height: h - TAIL }, 9);
      // The tail hangs from the lower edge, which is the sixth step of a rounded rectangle.
      const tail = polygon([x + 34, bottom - TAIL], [x + 18, bottom], [x + 20, bottom - TAIL]);
      return [
        ...bubble.slice(0, 5),
        ...tail.map(([, px, py]) => ['L', px!, py!] as const),
        ...bubble.slice(5),
      ];
    }
    case 'laptop':
      return polygon(
        [x + 10, y],
        [right - 10, y],
        [right - 10, bottom - BASE],
        [right, bottom - BASE],
        [right - 6, bottom],
        [x + 6, bottom],
        [x, bottom - BASE],
        [x + 10, bottom - BASE],
      );
    case 'cube':
      return polygon(
        [x, y + DEPTH],
        [x + DEPTH, y],
        [right, y],
        [right, bottom - DEPTH],
        [right - DEPTH, bottom],
        [x, bottom],
      );
    case 'house':
      return polygon([cx, y], [right, y + ROOF], [right, bottom], [x, bottom], [x, y + ROOF]);
    case 'gear':
      return part(
        ...Array.from({ length: 40 }, (_, i): [number, number] => {
          // Ten teeth of four points each: up, across, down, along.
          const angle = ((i + ((i % 4) - 1.5) * 0.12) * PI) / 20;
          const r = i % 4 === 1 || i % 4 === 2 ? 0.5 : 0.43;
          return [0.5 + r * cos(angle), 0.5 + r * sin(angle)];
        }),
      );
    case 'server':
      return roundedRect(box, 5);
    case 'phone':
      return roundedRect(box, 12);
    case 'envelope':
      return roundedRect(box, 4);
    case 'fork':
      return roundedRect(box, 3);
    case 'data-store':
    case 'text':
    case 'comment':
    case 'comment-right':
    case 'comment-both':
      return roundedRect(box, 0);
    case 'browser':
    case 'console':
      return roundedRect(box, 8);
    default:
      return roundedRect(box, 6);
  }
}

/** The outline as straight pieces, close enough that the difference cannot be seen. */
export function flattenOutline(outline: readonly PathCommand[]): Point[] {
  const points: Point[] = [];
  for (const command of outline) {
    if (command[0] !== 'C') {
      points.push({ x: command[1], y: command[2] });
      continue;
    }
    const [, ax, ay, bx, by, ex, ey] = command;
    const s = points.at(-1)!;
    for (let i = 1; i <= 12; i++) {
      const t = i / 12;
      const u = 1 - t;
      const mix = (p: number, a: number, b: number, e: number) =>
        i === 12 ? e : u ** 3 * p + 3 * u * u * t * a + 3 * u * t * t * b + t ** 3 * e;
      points.push({ x: mix(s.x, ax, bx, ex), y: mix(s.y, ay, by, ey) });
    }
  }
  return points;
}

/**
 * Where a line that ends at `end`, on the edge of a node's box, meets the shape inside that box.
 * ELK only knows boxes, so without this arrows stop in the air beside a diamond's sloping sides.
 */
export function meetOutline(before: Point, end: Point, shape: NodeShape, box: Box): Point {
  const length = Math.hypot(end.x - before.x, end.y - before.y);
  if (length === 0) return end;
  const dir = { x: (end.x - before.x) / length, y: (end.y - before.y) / length };
  const points = flattenOutline(shapeOutline(shape, box));
  let nearest = Infinity;
  points.forEach((a, i) => {
    const b = points[(i + 1) % points.length]!;
    const [ex, ey] = [b.x - a.x, b.y - a.y];
    const cross = dir.x * ey - dir.y * ex;
    if (abs(cross) < 1e-9) return;
    const [ox, oy] = [a.x - end.x, a.y - end.y];
    const along = (ox * ey - oy * ex) / cross;
    const across = (ox * dir.y - oy * dir.x) / cross;
    if (along > -1 && across >= -1e-6 && across <= 1 + 1e-6) nearest = Math.min(nearest, along);
  });
  // Further than halfway in means the line passes beside the shape; the box edge is better.
  const reach = (abs(dir.x) * box.width + abs(dir.y) * box.height) / 2;
  if (nearest > reach + 1) return end;
  return { x: end.x + dir.x * nearest, y: end.y + dir.y * nearest };
}

/** Space a shape's own decoration takes on each side: top, right, bottom, left. */
type Insets = readonly [number, number, number, number];
const INSETS: Partial<Record<NodeShape, Insets>> = {
  document: [0, 0, 12, 0],
  'lined-document': [0, 0, 12, 10],
  'tagged-document': [0, 0, 14, 0],
  documents: [8, 8, 12, 0],
  processes: [8, 8, 0, 0],
  'lined-process': [0, 0, 0, 10],
  'divided-process': [12, 0, 0, 0],
  'tagged-process': [0, 0, 6, 0],
  card: [4, 0, 0, 4],
  'internal-storage': [10, 0, 0, 10],
  'stored-data': [0, 8, 0, 8],
  'horizontal-cylinder': [0, 22, 0, 8],
  'lined-cylinder': [24, 0, 8, 0],
  bucket: [14, 12, 6, 12],
  'manual-input': [12, 0, 0, 0],
  'loop-limit': [6, 0, 0, 0],
  'paper-tape': [12, 0, 12, 0],
  person: [26, 0, 0, 0],
  browser: [HEADER, 0, 0, 0],
  console: [HEADER, 0, 0, 0],
  folder: [9, 0, 0, 0],
  comment: [0, 0, 0, 8],
  'comment-right': [0, 8, 0, 0],
  'comment-both': [0, 8, 0, 8],
  ticket: [0, 8, 0, 8],
  speech: [0, 0, TAIL, 0],
  server: [RACK, 0, RACK, 0],
  phone: [RACK, 0, RACK, 0],
  laptop: [0, 14, BASE, 14],
  cube: [DEPTH, DEPTH, 0, 0],
  house: [ROOF, 0, 0, 0],
  envelope: [14, 0, 0, 0],
};

/** How far the middle of a shape's content is from the middle of its box. */
export function contentOffset(shape: NodeShape, height: number): Point {
  if (shape === 'cloud') return { x: 0, y: height * 0.1 };
  if (shape === 'triangle') return { x: 0, y: height / 4 };
  if (shape === 'triangle-down') return { x: 0, y: -height / 4 };
  if (shape === 'pentagon') return { x: 0, y: height * 0.1 };
  if (shape === 'star') return { x: 0, y: height * 0.05 };
  if (shape === 'heart') return { x: 0, y: -height * 0.1 };
  if (shape === 'shield') return { x: 0, y: -height * 0.05 };
  if (shape === 'arrow-right') return { x: -height * 0.12, y: 0 };
  if (shape === 'arrow-left') return { x: height * 0.12, y: 0 };
  if (shape === 'delay') return { x: -height / 8, y: 0 };
  const [top, right, bottom, left] = INSETS[shape] ?? [0, 0, 0, 0];
  return { x: (left - right) / 2, y: (top - bottom) / 2 };
}

/** The size of a shape around padded content, or undefined when the content's own size will do. */
export function sizeAround(
  shape: NodeShape,
  content: { width: number; height: number; textWidth: number },
  direction: Direction,
): { width: number; height: number } | undefined {
  const { width, height, textWidth } = content;
  const size = (w: number, h: number) => ({ width: ceil(w), height: ceil(h) });
  const insets = INSETS[shape];
  if (insets) return size(width + insets[1] + insets[3], height + insets[0] + insets[2]);
  switch (shape) {
    case 'delay':
      return size(width + height / 4, height);
    case 'display':
      return size(width + (height * 2) / 3, height);
    case 'cloud':
      return size(width * 1.25, height * 1.5);
    case 'bang':
      return size(width * 1.4, height * 1.6);
    case 'triangle':
    case 'triangle-down':
      return size(textWidth * 2 + 24, height * 2);
    case 'ellipse':
      return size(width * 1.3, height * 1.4);
    case 'pentagon':
      return size(width * 1.4, height * 1.6);
    case 'octagon':
      return size(width + height / 3, height * 1.15);
    case 'star':
      return size(width * 2, height * 2.3);
    case 'plus':
      return size(width * 1.1, height * 2);
    case 'heart':
      return size(width * 1.45, height * 1.9);
    case 'shield':
      return size(width * 1.2, height * 1.6);
    case 'arrow-right':
    case 'arrow-left':
      return size(width + height * 0.7, height * 1.55);
    case 'arrow-both':
      return size(width + height * 1.3, height * 1.55);
    case 'chevron':
      return size(width + (height * 2) / 3, height);
    case 'gear':
      return size(width * 1.5, height * 1.75);
    case 'start':
    case 'junction':
      return size(16, 16);
    case 'stop':
      return size(22, 22);
    case 'summary':
      return size(32, 32);
    case 'collate':
      return size(32, 36);
    case 'bolt':
      return size(28, 40);
    case 'fork':
      // A bar across the flow.
      return direction === 'LR' || direction === 'RL' ? size(8, 72) : size(72, 8);
    default:
      return undefined;
  }
}
