import { themes, type ThemeId } from '@flowforge/renderer';
import { describe, expect, it } from 'vitest';
import { fileName } from '../src/actions';
import { appearanceOf, THEME_ORDER } from '../src/ui/appearance';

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
    expect(dark).toEqual(['ink', 'enterprise-dark', 'cloud-architecture', 'blueprint']);
  });
});
