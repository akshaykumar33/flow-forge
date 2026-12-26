import { themes, type ThemeId } from '@flowforge/renderer';
import { describe, expect, it } from 'vitest';
import { CHARTS, chartTheme, framed, offline } from '../src/charts';
import { contrast, THEME_ORDER } from '../src/ui/appearance';

describe('framed', () => {
  const drawing =
    '<svg id="c" width="100%" style="max-width: 200px;" viewBox="-10 5 200.4 100"><style>#c{}</style><g/></svg>';

  it('gives the drawing a fixed size with a margin and a background', () => {
    const { svg, layout } = framed(drawing, '#faf9f5');
    expect(layout).toMatchObject({ width: 249, height: 148 });
    expect(svg).toContain('<svg id="c" width="249" height="148" viewBox="-34 -19 249 148">');
    expect(svg).toContain('fill:#faf9f5');
  });

  it('keeps the chart style sheet when an animation style sheet is removed', () => {
    const { svg } = framed(drawing, '#ffffff');
    expect(svg.replace(/<style>[^<]*<\/style>/, '')).toContain('#c{}');
  });

  it('refuses a drawing without a size', () => {
    expect(() => framed('<svg></svg>', '#ffffff')).toThrow(/without a size/);
  });
});

describe('offline', () => {
  it.each([
    '<style>@import "https://x.test/a.css";a{}</style>',
    '<style>a{fill:url(https://x.test/a)}</style>',
    `<rect style="a>b;fill:url('https://x.test/a')"/>`,
    '<rect style="fill:url(&quot;//x.test/a&quot;)"/>',
    '<image href="https://x.test/a.png"/>',
    `<image xlink:href='https://x.test/a.png'/>`,
  ])('removes what would be fetched: %s', (svg) => {
    expect(offline(svg)).not.toContain('x.test');
  });

  it('keeps references inside the drawing and visible text', () => {
    const svg =
      '<path marker-end="url(#arrow)"/><use href="#a"/><text>url(https://x.test) @import</text>';
    expect(offline(svg)).toBe(svg);
  });
});

describe('chartTheme', () => {
  it.each(THEME_ORDER)('%s: text is readable on soft fills', (id: ThemeId) => {
    const theme = chartTheme(id);
    for (let i = 0; i < 12; i++) {
      expect(contrast(themes[id].nodeText, theme[`cScale${i}`] as string)).toBeGreaterThanOrEqual(
        4.5,
      );
    }
    expect(contrast(themes[id].nodeText, theme['noteBkgColor'] as string)).toBeGreaterThanOrEqual(
      4.5,
    );
  });
});

it('has one starting point per kind of chart', () => {
  expect(new Set(CHARTS.map((c) => c.id)).size).toBe(CHARTS.length);
});
