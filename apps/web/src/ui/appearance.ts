import { themes, type ThemeId } from '@flowforge/renderer';

/** Order shown in the picker. */
export const THEME_ORDER: readonly ThemeId[] = [
  'paper',
  'ink',
  'enterprise-light',
  'enterprise-dark',
  'cloud-architecture',
  'blueprint',
  'minimal-technical',
  'high-contrast',
];

/**
 * The interface follows the diagram's theme, so a dark diagram never sits in a light frame.
 * Decided by the background's perceived brightness (sRGB luma), so new themes need no flag.
 */
export function appearanceOf(theme: ThemeId): 'light' | 'dark' {
  const hex = themes[theme].background;
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return 0.299 * r! + 0.587 * g! + 0.114 * b! < 128 ? 'dark' : 'light';
}
