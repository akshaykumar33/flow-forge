import type { NodeShape } from '@flowforge/core';
import {
  arc,
  BASE,
  DEPTH,
  flattenOutline,
  HEADER,
  RACK,
  shapeOutline,
  stackBoxes,
  type Box,
  type PathCommand,
} from '@flowforge/layout';
import type { Pen } from './pen.js';

/** Fill and stroke attribute strings, already validated by the caller. */
export interface Paint {
  fill: string;
  stroke: string;
  /** Fill attribute in the outline's colour, for solid symbols. */
  solid: string;
}

const line = (x1: number, y1: number, x2: number, y2: number): PathCommand[] => [
  ['M', x1, y1],
  ['L', x2, y2],
];

/** SVG markup for a node outline filling `box`. */
export function shapeMarkup(shape: NodeShape, box: Box, colours: Paint, pen: Pen): string {
  const paint = `${colours.fill} ${colours.stroke}`;
  const outline = `fill="none" ${colours.stroke}`;
  const { x, y, width: w, height: h } = box;
  const path = (commands: readonly PathCommand[], attributes = paint) =>
    pen.path(commands, attributes, true);
  const body = () => path(shapeOutline(shape, box));
  /** Open lines drawn on top of the shape. */
  const lines = (...parts: PathCommand[][]) => pen.path(parts.flat(), outline);
  /** The visible half of a rim, curving down from the left edge. */
  const rim = (at: number, rx: number, ry: number): PathCommand[] => [
    ['M', cx - rx, at],
    ...arc(cx, at, rx, ry, Math.PI, 0),
  ];
  const [right, bottom, cx, cy] = [x + w, y + h, x + w / 2, y + h / 2];

  switch (shape) {
    case 'rectangle':
      return pen.rect(box, 6, paint);
    case 'rounded':
      return pen.rect(box, 14, paint);
    case 'stadium':
      return pen.rect(box, h / 2, paint);
    case 'unknown':
      return pen.rect(box, 6, `${paint} stroke-dasharray="5 4"`);
    case 'subroutine':
      return (
        pen.rect(box, 4, paint) +
        lines(line(x + 8, y, x + 8, bottom), line(right - 8, y, right - 8, bottom))
      );
    case 'cylinder':
      return body() + lines(rim(y + 8, w / 2, 8));
    case 'circle':
      return pen.circle(cx, cy, Math.min(w, h) / 2, paint);
    case 'double-circle': {
      const r = Math.min(w, h) / 2;
      return pen.circle(cx, cy, r, paint) + pen.circle(cx, cy, r - 5, outline);
    }
    case 'document':
    case 'card':
    case 'manual-input':
    case 'display':
    case 'delay':
    case 'loop-limit':
    case 'paper-tape':
    case 'triangle':
    case 'triangle-down':
    case 'cloud':
    case 'person':
    case 'folder':
    case 'bang':
    case 'stored-data':
    case 'collate':
    case 'bolt':
    case 'asymmetric':
    case 'diamond':
    case 'hexagon':
    case 'parallelogram':
    case 'parallelogram-alt':
    case 'trapezoid':
    case 'trapezoid-alt':
    case 'ellipse':
    case 'pentagon':
    case 'octagon':
    case 'star':
    case 'plus':
    case 'heart':
    case 'shield':
    case 'arrow-right':
    case 'arrow-left':
    case 'arrow-both':
    case 'chevron':
    case 'ticket':
    case 'speech':
    case 'house':
    case 'gear':
      return body();
    case 'laptop':
      return body() + lines(line(x + 10, bottom - BASE, right - 10, bottom - BASE));
    case 'cube':
      return (
        body() +
        lines(
          [
            ['M', x, y + DEPTH],
            ['L', right - DEPTH, y + DEPTH],
            ['L', right - DEPTH, bottom],
          ],
          line(right - DEPTH, y + DEPTH, right, y),
        )
      );
    case 'envelope':
      return (
        body() +
        lines([
          ['M', x + 1, y + 1],
          ['L', cx, y + 15],
          ['L', right - 1, y + 1],
        ])
      );
    case 'server':
      return (
        body() +
        lines(line(x, y + RACK, right, y + RACK), line(x, bottom - RACK, right, bottom - RACK)) +
        [y, bottom - RACK]
          .flatMap((top) => [10, 18].map((at) => [x + at, top + RACK / 2] as const))
          .map(([dx, dy]) => pen.circle(dx, dy, 1.8, colours.solid))
          .join('')
      );
    case 'phone':
      return (
        body() +
        lines(line(cx - 9, y + 7, cx + 9, y + 7)) +
        pen.circle(cx, bottom - 7.5, 2.6, outline)
      );
    case 'documents':
    case 'processes': {
      const sheet = shape === 'documents' ? 'document' : 'text';
      return stackBoxes(box)
        .map((b) => path(shapeOutline(sheet, b)))
        .join('');
    }
    case 'lined-document':
    case 'tagged-document': {
      // Follow the wavy lower edge rather than guess its height.
      const edge = flattenOutline(shapeOutline(shape, box)).slice(3);
      const bottomAt = (at: number) =>
        edge.reduce((a, b) => (Math.abs(b.x - at) < Math.abs(a.x - at) ? b : a));
      if (shape === 'lined-document') {
        return body() + lines(line(x + 10, y, x + 10, bottomAt(x + 10).y));
      }
      const foot = bottomAt(right - 22);
      return body() + lines(line(foot.x, foot.y, right, bottom - 22));
    }
    case 'lined-process':
      return body() + lines(line(x + 10, y, x + 10, bottom));
    case 'divided-process':
      return body() + lines(line(x, y + 12, right, y + 12));
    case 'internal-storage':
      return body() + lines(line(x, y + 10, right, y + 10), line(x + 10, y, x + 10, bottom));
    case 'tagged-process':
      return body() + lines(line(right - 18, bottom, right, bottom - 14));
    case 'data-store':
      return (
        path(shapeOutline(shape, box), colours.fill) +
        lines(line(x, y, right, y), line(x, bottom, right, bottom))
      );
    case 'horizontal-cylinder':
      return (
        body() +
        lines([
          ['M', right - 9, y],
          ...arc(right - 9, cy, 9, h / 2, -Math.PI / 2, (-3 * Math.PI) / 2),
        ])
      );
    case 'lined-cylinder':
      return body() + lines(rim(y + 8, w / 2, 8), rim(y + 15, w / 2, 8));
    case 'bucket':
      return body() + lines(rim(y + 7, w / 2, 7));
    case 'browser':
      return (
        body() +
        lines(line(x, y + HEADER, right, y + HEADER)) +
        [10, 18, 26].map((at) => pen.circle(x + at, y + 9, 2, colours.solid)).join('')
      );
    case 'console':
      return (
        body() +
        lines(
          line(x, y + HEADER, right, y + HEADER),
          [...line(x + 9, y + 5.5, x + 13, y + 9), ['L', x + 9, y + 12.5]],
          line(x + 16, y + 12.5, x + 22, y + 12.5),
        )
      );
    case 'text':
      return '';
    case 'comment':
    case 'comment-right':
    case 'comment-both':
      return lines(
        shape === 'comment-right' ? [] : brace(x + 8, y, bottom, -1),
        shape === 'comment' ? [] : brace(right - 8, y, bottom, 1),
      );
    case 'start':
    case 'junction':
    case 'fork':
      return path(shapeOutline(shape, box), colours.solid);
    case 'stop':
      return body() + pen.circle(cx, cy, w / 2 - 5, colours.solid);
    case 'summary': {
      const r = (w / 2) * Math.SQRT1_2;
      return (
        body() + lines(line(cx - r, cy - r, cx + r, cy + r), line(cx + r, cy - r, cx - r, cy + r))
      );
    }
  }
}

/** A curly brace from `top` to `bottom` whose point reaches 8 px towards `side`. */
function brace(x: number, top: number, bottom: number, side: 1 | -1): PathCommand[] {
  const middle = (top + bottom) / 2;
  const [spine, open, point] = [x + side * 2, x - side * 4, x + side * 8];
  return [
    ['M', open, top],
    ['C', spine - side * 2, top, spine, top + 2, spine, top + 6],
    ['L', spine, middle - 6],
    ['C', spine, middle - 2, spine + side * 2, middle, point, middle],
    ['C', spine + side * 2, middle, spine, middle + 2, spine, middle + 6],
    ['L', spine, bottom - 6],
    ['C', spine, bottom - 2, spine - side * 2, bottom, open, bottom],
  ];
}
