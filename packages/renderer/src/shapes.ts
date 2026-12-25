import type { NodeShape } from '@flowforge/core';
import {
  arc,
  flattenOutline,
  HEADER,
  shapeOutline,
  stackBoxes,
  type Box,
  type PathCommand,
} from '@flowforge/layout';
import { num } from './escape.js';

/** Fill and stroke attribute strings, already validated by the caller. */
export interface Paint {
  fill: string;
  stroke: string;
  /** Fill attribute in the outline's colour, for solid symbols. */
  solid: string;
}

const d = (commands: readonly PathCommand[]) =>
  commands.map(([op, ...at]) => `${op}${at.map(num).join(' ')}`).join('');

const line = (x1: number, y1: number, x2: number, y2: number) =>
  `M${num(x1)} ${num(y1)}L${num(x2)} ${num(y2)}`;

/** SVG markup for a node outline filling `box`. */
export function shapeMarkup(shape: NodeShape, box: Box, colours: Paint): string {
  const paint = `${colours.fill} ${colours.stroke}`;
  const outline = `fill="none" ${colours.stroke}`;
  const { x, y, width: w, height: h } = box;
  const path = (commands: readonly PathCommand[], attributes = paint) =>
    `<path d="${d(commands)}Z" ${attributes}/>`;
  const body = () => path(shapeOutline(shape, box));
  /** Open lines drawn on top of the shape. */
  const lines = (...parts: string[]) => `<path d="${parts.join('')}" ${outline}/>`;
  const rect = (rx: number, extra = '') =>
    `<rect x="${num(x)}" y="${num(y)}" width="${num(w)}" height="${num(h)}" rx="${num(rx)}" ${paint}${extra}/>`;
  const [right, bottom, cx, cy] = [x + w, y + h, x + w / 2, y + h / 2];

  switch (shape) {
    case 'rectangle':
      return rect(6);
    case 'rounded':
      return rect(14);
    case 'stadium':
      return rect(h / 2);
    case 'unknown':
      return rect(6, ' stroke-dasharray="5 4"');
    case 'subroutine':
      return (
        rect(4) +
        `<path d="M${num(x + 8)} ${num(y)}V${num(y + h)}M${num(x + w - 8)} ${num(y)}V${num(y + h)}" ${outline}/>`
      );
    case 'cylinder': {
      const ry = 8;
      const sides =
        `M${num(x)} ${num(y + ry)}` +
        `A${num(w / 2)} ${ry} 0 0 1 ${num(x + w)} ${num(y + ry)}` +
        `V${num(y + h - ry)}` +
        `A${num(w / 2)} ${ry} 0 0 1 ${num(x)} ${num(y + h - ry)}Z`;
      const rim = `M${num(x)} ${num(y + ry)}A${num(w / 2)} ${ry} 0 0 0 ${num(x + w)} ${num(y + ry)}`;
      return `<path d="${sides}" ${paint}/><path d="${rim}" ${outline}/>`;
    }
    case 'circle':
      return `<circle cx="${num(x + w / 2)}" cy="${num(y + h / 2)}" r="${num(Math.min(w, h) / 2)}" ${paint}/>`;
    case 'double-circle': {
      const cx = num(x + w / 2);
      const cy = num(y + h / 2);
      const r = Math.min(w, h) / 2;
      return `<circle cx="${cx}" cy="${cy}" r="${num(r)}" ${paint}/><circle cx="${cx}" cy="${cy}" r="${num(r - 5)}" ${outline}/>`;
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
      return body();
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
        lines(
          `M${num(right - 9)} ${num(y)}`,
          d(arc(right - 9, cy, 9, h / 2, -Math.PI / 2, (-3 * Math.PI) / 2)),
        )
      );
    case 'lined-cylinder':
      return (
        body() +
        [8, 15]
          .map((rim) =>
            lines(`M${num(x)} ${num(y + rim)}`, d(arc(cx, y + rim, w / 2, 8, Math.PI, 0))),
          )
          .join('')
      );
    case 'bucket':
      return body() + lines(`M${num(x)} ${num(y + 7)}`, d(arc(cx, y + 7, w / 2, 7, Math.PI, 0)));
    case 'browser':
      return (
        body() +
        lines(line(x, y + HEADER, right, y + HEADER)) +
        [10, 18, 26]
          .map((at) => `<circle cx="${num(x + at)}" cy="${num(y + 9)}" r="2" ${colours.solid}/>`)
          .join('')
      );
    case 'console':
      return (
        body() +
        lines(
          line(x, y + HEADER, right, y + HEADER),
          `M${num(x + 9)} ${num(y + 5.5)}L${num(x + 13)} ${num(y + 9)}L${num(x + 9)} ${num(y + 12.5)}`,
          line(x + 16, y + 12.5, x + 22, y + 12.5),
        )
      );
    case 'text':
      return '';
    case 'comment':
    case 'comment-right':
    case 'comment-both':
      return lines(
        shape === 'comment-right' ? '' : brace(x + 8, y, bottom, -1),
        shape === 'comment' ? '' : brace(right - 8, y, bottom, 1),
      );
    case 'start':
    case 'junction':
    case 'fork':
      return path(shapeOutline(shape, box), colours.solid);
    case 'stop':
      return (
        body() + `<circle cx="${num(cx)}" cy="${num(cy)}" r="${num(w / 2 - 5)}" ${colours.solid}/>`
      );
    case 'summary': {
      const r = (w / 2) * Math.SQRT1_2;
      return (
        body() + lines(line(cx - r, cy - r, cx + r, cy + r), line(cx + r, cy - r, cx - r, cy + r))
      );
    }
  }
}

/** A curly brace from `top` to `bottom` whose point reaches 8 px towards `side`. */
function brace(x: number, top: number, bottom: number, side: 1 | -1): string {
  const middle = (top + bottom) / 2;
  const [spine, open, point] = [x + side * 2, x - side * 4, x + side * 8].map(num);
  return (
    `M${open} ${num(top)}Q${spine} ${num(top)} ${spine} ${num(top + 6)}V${num(middle - 6)}` +
    `Q${spine} ${num(middle)} ${point} ${num(middle)}Q${spine} ${num(middle)} ${spine} ${num(middle + 6)}` +
    `V${num(bottom - 6)}Q${spine} ${num(bottom)} ${open} ${num(bottom)}`
  );
}
