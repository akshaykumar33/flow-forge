import { themes, type Theme, type ThemeId } from '@flowforge/renderer';

/** Order shown in the picker. */
export const THEME_ORDER: readonly ThemeId[] = [
  'clay',
  'ember',
  'meadow',
  'dusk',
  'paper',
  'ink',
  'blueprint',
  'cloud-architecture',
  'enterprise-light',
  'enterprise-dark',
  'minimal-technical',
  'high-contrast',
];

type Rgb = [number, number, number];

const parse = (hex: string) =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as unknown as Rgb;
const format = (rgb: Rgb) =>
  `#${rgb.map((c) => Math.round(c).toString(16).padStart(2, '0')).join('')}`;
/** `a` moved towards `b`, from 0 to 1. */
export const mix = (a: string, b: string, amount: number) => {
  const to = parse(b);
  return format(parse(a).map((c, i) => c + (to[i]! - c) * amount) as Rgb);
};

function luminance(hex: string): number {
  const [r, g, b] = parse(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG 2 contrast ratio between two #rrggbb colours. */
export function contrast(a: string, b: string): number {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high! + 0.05) / (low! + 0.05);
}

/** Moves a colour towards `ink` in small steps until it is readable on every surface. */
function readable(colour: string, ink: string, surfaces: readonly string[]): string {
  for (let amount = 0; amount < 1; amount += 0.05) {
    const candidate = mix(colour, ink, amount);
    if (surfaces.every((s) => contrast(candidate, s) >= 4.5)) return candidate;
  }
  return ink;
}

export const appearanceOf = (theme: ThemeId): 'light' | 'dark' =>
  luminance(themes[theme].background) < 0.18 ? 'dark' : 'light';

/**
 * The interface's colours, derived from the diagram theme so the two always belong together.
 * Text colours are adjusted until they meet WCAG AA, so a new theme cannot make it unreadable.
 */
export function interfaceColours(id: ThemeId) {
  const theme: Theme = themes[id];
  const page = theme.background;
  const ink = theme.nodeText;
  const side = theme.groupFill === page ? mix(page, ink, 0.04) : theme.groupFill;
  const raised =
    theme.nodeFill === page && luminance(page) < 0.18 ? mix(page, ink, 0.08) : theme.nodeFill;
  // Tinted areas (hover, soft accent) sit on these too, so check slightly darker versions.
  const surfaces = [page, side, raised, mix(side, ink, 0.07), mix(raised, theme.accent, 0.14)];
  return {
    page,
    side,
    raised,
    ink,
    muted: readable(theme.groupTitle, ink, surfaces),
    accent: readable(theme.accent, ink, surfaces),
    spot: theme.accent,
    'on-spot': contrast(theme.accent, page) >= contrast(theme.accent, ink) ? page : ink,
  };
}
