import { isSymbol, type GraphEdge, type NodeMotion, type NodeShape } from '@flowforge/core';
import { shapeOutline } from '@flowforge/layout';
import { connectorPath } from './connectors.js';
import { lineMotion, motionStyle, nodeMotion } from './motion.js';
import { pathData, PRINT } from './pen.js';
import { markerRefs, markers, strokeStyle } from './render.js';
import { shapeMarkup } from './shapes.js';

/** A small picture of a shape in the surrounding text colour, for pickers and menus. */
export function shapePreview(shape: NodeShape): string {
  const round = shape === 'circle' || shape === 'double-circle' || shape === 'person';
  const small = isSymbol(shape) && shape !== 'fork';
  const [width, height] = small ? [26, 26] : round ? [44, 44] : [68, shape === 'fork' ? 8 : 44];
  const box = { x: 40 - width / 2, y: 28 - height / 2, width, height };
  const paint = {
    fill: 'fill="currentColor" fill-opacity="0.08"',
    stroke: 'stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"',
    solid: 'fill="currentColor"',
  };
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 56">${shapeMarkup(shape, box, paint, PRINT)}</svg>`;
}

const INK = {
  edge: 'currentColor',
  accent: 'currentColor',
  background: 'none',
  strokeWidth: 1.6,
} as const;
const open = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 56" fill="none">';

/** A small picture of a connection. `id` keeps its arrowheads apart from others on the page. */
export function linePreview(
  line: Pick<GraphEdge, 'stroke' | 'arrowStart' | 'arrowEnd' | 'bend' | 'motion'>,
  id: string,
): string {
  const prefix = `line-${id}`;
  const points = line.bend
    ? [
        { x: 10, y: 46 },
        { x: 40, y: 46 },
        { x: 40, y: 10 },
        { x: 70, y: 10 },
      ]
    : [
        { x: 8, y: 28 },
        { x: 72, y: 28 },
      ];
  const path = connectorPath(points, line.bend);
  const heads = markerRefs(line, prefix);
  const drawn =
    line.stroke === 'invisible'
      ? `stroke="currentColor" stroke-opacity="0.25" stroke-width="1.6" stroke-dasharray="1 5" stroke-linecap="round"`
      : `stroke="currentColor"${line.motion ? ' stroke-opacity="0.3"' : ''} ${strokeStyle(line, INK)}${heads}`;
  return (
    `${open}<defs>${markers(prefix, INK)}</defs>` +
    (line.motion ? motionStyle(prefix) : '') +
    `<path d="${pathData(path)}" ${drawn}/>` +
    (line.motion ? lineMotion(line.motion, line, path, prefix, INK, heads) : '') +
    '</svg>'
  );
}

/** A small box that moves the way a node with this motion does. */
export function nodeMotionPreview(motion: NodeMotion): string {
  const prefix = `node-${motion}`;
  const box = { x: 20, y: 15, width: 40, height: 26 };
  const body = PRINT.rect(
    box,
    6,
    'fill="currentColor" fill-opacity="0.08" stroke="currentColor" stroke-width="1.6"',
  );
  const drawing = nodeMotion(motion, shapeOutline('rectangle', box), 'currentColor', prefix, body);
  return `${open}<title>${motion}</title>${motionStyle(prefix)}${drawing}</svg>`;
}
