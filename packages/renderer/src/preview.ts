import type { NodeShape } from '@flowforge/core';
import { isSymbol } from '@flowforge/core';
import { PRINT } from './pen.js';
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
