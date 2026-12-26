import { describe, expect, it } from 'vitest';
import { easeInOut, pointAlong, distanceTo } from '../src/flow/geometry';

describe('pointAlong', () => {
  const corner = [
    { x: 0, y: 0 },
    { x: 30, y: 0 },
    { x: 30, y: 10 },
  ];
  it.each([
    [-1, { x: 0, y: 0 }],
    [0, { x: 0, y: 0 }],
    [0.5, { x: 20, y: 0 }],
    [0.875, { x: 30, y: 5 }],
    [1, { x: 30, y: 10 }],
    [2, { x: 30, y: 10 }],
  ])('at %f', (fraction, point) => expect(pointAlong(corner, fraction)).toEqual(point));

  it('copes with a zero-length line', () => {
    const p = { x: 4, y: 4 };
    expect(pointAlong([p, p], 0.5)).toEqual(p);
  });
});

it('easing starts at 0, ends at 1 and is symmetric', () => {
  expect([easeInOut(0), easeInOut(0.5), easeInOut(1)]).toEqual([0, 0.5, 1]);
});

it('measures the distance to a line, not to its endless extension', () => {
  const line = [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    { x: 100, y: 50 },
  ];
  expect(distanceTo(line, { x: 40, y: 7 })).toBe(7);
  expect(distanceTo(line, { x: -3, y: 4 })).toBe(5);
  expect(distanceTo(line, { x: 90, y: 40 })).toBe(10);
});
