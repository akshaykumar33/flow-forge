import { FIGURES, isSymbol, takesIcon, type GraphModel, type NodeShape } from '@flowforge/core';
import {
  checkReadability,
  contentOffset,
  estimateTextWidth,
  flattenOutline,
  layoutModel,
  lineHeight,
  shapeOutline,
  type Box,
  type Point,
} from '@flowforge/layout';
import { SHAPE_NAMES } from '@flowforge/parser';
import { JSDOM } from 'jsdom';
import { describe, expect, it } from 'vitest';
import { glyphForLabel, renderSvg, themes } from '../src/index.js';

const SHAPES = [...Object.keys(SHAPE_NAMES), ...FIGURES] as NodeShape[];
const FONT = { fontSize: 14, fontWeight: 500 };

/** One node of the shape in the middle, with two arrows in, two out. */
const around = (shape: NodeShape, label: string, direction: 'LR' | 'TB'): GraphModel => {
  const node = (id: string, s: NodeShape = 'rectangle') => ({
    id,
    label: id === 'n' ? label : id,
    shape: s,
    inferences: [],
  });
  const edge = (source: string, target: string) => ({
    id: source + target,
    source,
    target,
    label: '',
    stroke: 'solid' as const,
    arrowStart: 'none' as const,
    arrowEnd: 'arrow' as const,
  });
  return {
    version: 1,
    diagramType: 'flowchart',
    direction,
    nodes: [node('a'), node('b'), node('n', shape), node('c'), node('d')],
    edges: [edge('a', 'n'), edge('b', 'n'), edge('n', 'c'), edge('n', 'd')],
    groups: [],
  };
};

function inside({ x, y }: Point, polygon: Point[]): boolean {
  let hit = false;
  polygon.forEach((a, i) => {
    const b = polygon[(i + 1) % polygon.length]!;
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) hit = !hit;
  });
  return hit;
}

function distance(p: Point, polygon: Point[]): number {
  return Math.min(
    ...polygon.map((a, i) => {
      const b = polygon[(i + 1) % polygon.length]!;
      const [dx, dy] = [b.x - a.x, b.y - a.y];
      const t = Math.max(
        0,
        Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)),
      );
      return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
    }),
  );
}

const outlineOf = (shape: NodeShape, box: Box) => flattenOutline(shapeOutline(shape, box));

describe.each(SHAPES)('%s', (shape) => {
  it.each([
    ['LR', 'Pay', false],
    ['TB', 'Pay', true],
    ['LR', 'Customer order processing service with retries', false],
    ['TB', 'Customer order processing service with retries', true],
  ] as const)('%s "%s", icon %s: words fit and arrows touch', async (direction, label, icon) => {
    const model = around(shape, label, direction);
    const { layout, diagnostics } = await layoutModel(model, {
      ...(icon && { iconNodeIds: new Set(['n']) }),
    });
    expect(checkReadability(model, layout)).toEqual([]);
    const box = layout.nodes['n']!;
    const outline = outlineOf(shape, box);

    for (const p of outline) {
      expect(p.x).toBeGreaterThan(box.x - 0.6);
      expect(p.x).toBeLessThan(box.x + box.width + 0.6);
      expect(p.y).toBeGreaterThan(box.y - 0.6);
      expect(p.y).toBeLessThan(box.y + box.height + 0.6);
    }

    if (isSymbol(shape)) {
      expect(box.lines).toEqual([]);
      expect(diagnostics.map((d) => d.code)).toContain('layout-label-hidden');
    } else {
      expect(box.icon !== undefined).toBe(icon && takesIcon(shape));
      const offset = contentOffset(shape, box.height);
      const cx = box.x + box.width / 2 + offset.x;
      const high = box.lines.length * lineHeight(FONT);
      const top = box.icon
        ? box.icon.y + box.icon.height + 6
        : box.y + box.height / 2 + offset.y - high / 2;
      box.lines.forEach((line, i) => {
        const half = estimateTextWidth(line, FONT) / 2;
        // Letters fill the middle of their line, not the spacing above and below it.
        for (const y of [top + (i + 0.2) * lineHeight(FONT), top + (i + 0.8) * lineHeight(FONT)]) {
          expect(inside({ x: cx - half, y }, outline), line).toBe(true);
          expect(inside({ x: cx + half, y }, outline), line).toBe(true);
        }
      });
      if (box.icon) {
        const { x, y, width, height } = box.icon;
        for (const p of [
          { x: x + 3, y: y + 3 },
          { x: x + width - 3, y: y + 3 },
        ]) {
          expect(inside(p, outline), 'icon').toBe(true);
          expect(p.y + height).toBeLessThan(box.y + box.height);
        }
      }
    }

    const ends = [
      layout.edges['an']!.points.at(-1)!,
      layout.edges['bn']!.points.at(-1)!,
      layout.edges['nc']!.points[0]!,
      layout.edges['nd']!.points[0]!,
    ];
    for (const end of ends) expect(distance(end, outline)).toBeLessThan(1);
  });

  it('draws valid SVG', async () => {
    const model = around(shape, 'Pay & <go>', 'LR');
    const { layout } = await layoutModel(model);
    const svg = renderSvg(model, layout, { theme: 'clay' });
    expect(svg).not.toMatch(/NaN|undefined|Infinity/);
    const doc = new new JSDOM('').window.DOMParser().parseFromString(svg, 'image/svg+xml');
    expect(doc.querySelector('parsererror')).toBeNull();
    expect(doc.querySelector('[data-node-id="n"] title')?.textContent).toBe('Pay & <go>');
  });
});

it('a data store is not a shop', () => {
  expect(glyphForLabel('Orders data store')).toBe('database');
  expect(glyphForLabel('Book store')).toBe('storefront');
});

it('notes stay readable on the canvas and inside groups in every theme', () => {
  const luminance = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  };
  for (const [id, theme] of Object.entries(themes)) {
    for (const behind of [theme.background, theme.groupFill]) {
      if (!/^#[0-9a-f]{6}$/i.test(behind)) continue;
      const [hi, lo] = [luminance(theme.nodeText), luminance(behind)].sort((a, b) => b - a);
      expect((hi! + 0.05) / (lo! + 0.05), id).toBeGreaterThan(4.5);
    }
  }
});
