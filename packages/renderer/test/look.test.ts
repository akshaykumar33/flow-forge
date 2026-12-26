import type { GraphModel } from '@flowforge/core';
import { flattenOutline, layoutModel, type Point } from '@flowforge/layout';
import { parse } from '@flowforge/parser';
import { JSDOM } from 'jsdom';
import { describe, expect, it } from 'vitest';
import {
  CONNECTORS,
  connectorPath,
  FILLS,
  FINISHES,
  nodeColours,
  renderSvg,
  themes,
  type RenderOptions,
} from '../src/index.js';

const SOURCE = `flowchart LR
  a((A)) --> b{B} --> c[(C)]
  a --> d@{ shape: docs, label: "D" } -.-> c
  subgraph g[Group]
    e@{ shape: cloud, label: "E" } --> f@{ shape: comment, label: "F" }
  end
  b --> e
  c <--> f
  d --- f
  s@{ shape: start } --> a
  c --> a
`;

async function draw(options: RenderOptions) {
  const result = await parse(SOURCE);
  if (!result.ok) throw new Error('parse');
  const { layout } = await layoutModel(result.model);
  return { model: result.model, layout, svg: renderSvg(result.model, layout, options) };
}

const contrast = (a: string, b: string) => {
  const luminance = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const c = parseInt(hex.slice(i, i + 2), 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * bl!;
  };
  const [lo, hi] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (hi! + 0.05) / (lo! + 0.05);
};

describe('looks', () => {
  it.each(CONNECTORS.flatMap((c) => FILLS.flatMap((f) => FINISHES.map((n) => [c, f, n] as const))))(
    '%s, %s, %s: valid, complete and the same every time',
    async (connectors, fill, finish) => {
      const options = { theme: 'clay', connectors, fill, finish } as const;
      const { model, svg } = await draw(options);
      expect((await draw(options)).svg).toBe(svg);
      expect(svg).not.toMatch(/NaN|undefined|Infinity/);
      const doc = new new JSDOM('').window.DOMParser().parseFromString(svg, 'image/svg+xml');
      expect(doc.querySelector('parsererror')).toBeNull();
      expect(doc.querySelectorAll('[data-node-id]')).toHaveLength(model.nodes.length);
      // One arrowhead per end, however the line is drawn.
      const heads = model.edges.flatMap((e) =>
        [e.arrowStart, e.arrowEnd].filter((h) => h !== 'none'),
      );
      expect(svg.match(/marker-(start|end)=/g)).toHaveLength(heads.length);
    },
  );

  it('keeps labels readable in every theme, fill and kind', () => {
    const categories = [undefined, 'compute', 'database', 'queue', 'cdn', 'identity', 'actor'];
    for (const theme of Object.values(themes)) {
      for (const fill of FILLS) {
        for (const value of categories) {
          for (const groupId of [undefined, 'g']) {
            const inferences = value
              ? [{ key: 'category', value, confidence: 1, provenance: 'user' as const, reason: '' }]
              : [];
            const c = nodeColours(theme, { inferences, ...(groupId && { groupId }) }, fill);
            const where = `${theme.id} ${fill} ${value} ${groupId}`;
            expect(contrast(c.text, c.fill), where).toBeGreaterThanOrEqual(4.5);
          }
        }
      }
    }
  });
});

describe('connectorPath', () => {
  const route: Point[] = [
    { x: 0, y: 0 },
    { x: 200, y: 0 },
    { x: 200, y: 300 },
    { x: 500, y: 300 },
  ];

  it('is the route itself when sharp', () => {
    expect(flattenOutline(connectorPath(route))).toEqual(route);
  });

  it.each(['rounded', 'curved'] as const)('%s: keeps its ends and never cuts far', (style) => {
    const points = flattenOutline(connectorPath(route, style));
    expect(points[0]).toEqual(route[0]);
    expect(points.at(-1)).toEqual(route.at(-1));
    // Straight at both ends, so arrowheads point along the line.
    expect(points[1]!.y).toBe(0);
    expect(points.at(-2)!.y).toBe(300);
    // Layout keeps nodes 20 px from lines; a corner that cut deeper could cross one.
    for (const p of points) {
      const away = Math.min(
        ...[0, 1, 2].map((i) => {
          const [a, b] = [route[i]!, route[i + 1]!];
          return a.y === b.y ? Math.abs(p.y - a.y) : Math.abs(p.x - a.x);
        }),
      );
      expect(away).toBeLessThan(20);
    }
  });

  it('copes with very short legs', () => {
    const tight = [
      { x: 0, y: 0 },
      { x: 3, y: 0 },
      { x: 3, y: 2 },
      { x: 6, y: 2 },
    ];
    expect(flattenOutline(connectorPath(tight, 'curved'))).toEqual(tight);
  });
});

describe('animate', () => {
  it('moves along lines with one direction, and only where motion is welcome', async () => {
    const { model, svg } = await draw({ theme: 'clay', animate: true });
    const oneWay = model.edges.filter((e) => (e.arrowStart === 'none') !== (e.arrowEnd === 'none'));
    expect(oneWay.length).toBeLessThan(model.edges.length);
    expect(svg.match(/class="ff-flow/g)).toHaveLength(oneWay.length * 2);
    expect(svg).toMatch(/<style>@media \(prefers-reduced-motion:no-preference\)/);
    // Without the style nothing shows, so other programs draw the still diagram.
    expect(svg.match(/class="ff-flow[^>]*opacity="0"/g)).toHaveLength(oneWay.length * 2);
    expect(svg).not.toMatch(/<script|<animate|url\((?!#)/);
  });

  it('runs backwards when the arrow is at the start, and stays out of ordinary files', async () => {
    const { model, layout, svg } = await draw({ theme: 'clay' });
    expect(svg).not.toMatch(/<style|-flow/);
    const flipped: GraphModel = {
      ...model,
      edges: model.edges.map((e) => ({ ...e, arrowStart: 'arrow', arrowEnd: 'none' })),
    };
    expect(renderSvg(flipped, layout, { animate: true })).toContain('class="ff-flow ff-back"');
  });
});
