import { SERVICES } from '@flowforge/providers';
import { glyphFor, themes, type ThemeId } from '@flowforge/renderer';
import { describe, expect, it } from 'vitest';
import { fileName } from '../src/actions';
import { appearanceOf, contrast, interfaceColours, THEME_ORDER } from '../src/ui/appearance';

it('has an icon chosen for every known service', () => {
  const generic = SERVICES.filter((s) => {
    const service = { key: 'service', value: s.id, confidence: 1, provenance: 'user', reason: '' };
    return (
      // No usable label, so only the service itself can decide.
      glyphFor({ label: '', shape: 'rectangle', inferences: [service as never] }) === 'cube'
    );
  });
  expect(generic.map((s) => s.id)).toEqual([]);
});

describe('fileName', () => {
  it.each([
    ['Azure web application', 'azure-web-application.svg'],
    ['  Café / Orders: v2 ', 'cafe-orders-v2.svg'],
    ['注文', '注文.svg'],
    ['../..', 'diagram.svg'],
    ['', 'diagram.svg'],
  ])('%j', (title, expected) => expect(fileName(title, 'svg')).toBe(expected));
});

describe('appearance', () => {
  it('offers every renderer theme once', () => {
    expect([...THEME_ORDER].sort()).toEqual((Object.keys(themes) as ThemeId[]).sort());
  });

  it('follows the diagram background', () => {
    const dark = THEME_ORDER.filter((id) => appearanceOf(id) === 'dark');
    expect(dark).toEqual([
      'ember',
      'dusk',
      'ink',
      'blueprint',
      'cloud-architecture',
      'enterprise-dark',
    ]);
  });

  it.each(THEME_ORDER)('%s: interface text is readable on every surface', (id) => {
    const c = interfaceColours(id);
    for (const surface of [c.page, c.side, c.raised]) {
      for (const text of [c.ink, c.muted, c.accent]) {
        expect(contrast(text, surface)).toBeGreaterThanOrEqual(4.5);
      }
    }
    // The play icon on its button is a graphic, which needs 3:1.
    expect(contrast(c['on-spot'], c.spot)).toBeGreaterThanOrEqual(3);
  });
});
