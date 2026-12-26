import type { GraphNode } from '@flowforge/core';
import { toneOf } from './categories.js';
import type { Theme } from './themes.js';

export const CONNECTORS = ['sharp', 'rounded', 'curved'] as const;
export const FILLS = ['plain', 'tint', 'solid', 'outline'] as const;
export const FINISHES = ['flat', 'shadow', 'sketch'] as const;

/** How a diagram is drawn, apart from its colours. Never changes what it says. */
export interface Look {
  connectors: (typeof CONNECTORS)[number];
  /** `tint` and `solid` use the colour of each node's kind, where the theme has one. */
  fill: (typeof FILLS)[number];
  finish: (typeof FINISHES)[number];
}

export const DEFAULT_LOOK: Look = { connectors: 'sharp', fill: 'plain', finish: 'flat' };

export interface NodeColours {
  fill: string;
  stroke: string;
  text: string;
  /** The colour of the node's kind: used for solid symbols. */
  tone: string;
}

const HEX = /^#[0-9a-f]{6}$/i;
const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** `a` moved towards `b`. Colours that are not #rrggbb come back unchanged. */
function mix(a: string, b: string, amount: number): string {
  if (!HEX.test(a) || !HEX.test(b)) return a;
  const to = channels(b);
  const mixed = channels(a).map((c, i) => Math.round(c + (to[i]! - c) * amount));
  return `#${mixed.map((c) => c.toString(16).padStart(2, '0')).join('')}`;
}

function luminance(hex: string): number {
  const [r, g, b] = channels(hex).map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

export const isDark = (colour: string) => HEX.test(colour) && luminance(colour) < 0.18;

/** Black or white, whichever reads better. The better one always passes WCAG AA. */
const inkOn = (colour: string) => (luminance(colour) > 0.179 ? '#000000' : '#ffffff');

export function nodeColours(
  theme: Theme,
  node: Pick<GraphNode, 'inferences' | 'groupId'>,
  fill: Look['fill'] = 'plain',
): NodeColours {
  const kind = toneOf(node.inferences.find((i) => i.key === 'category')?.value);
  const tone = (kind && theme.tones?.[kind]) ?? theme.nodeStroke;
  const plain = { fill: theme.nodeFill, stroke: tone, text: theme.nodeText, tone };
  if (fill === 'tint') return { ...plain, fill: mix(theme.nodeFill, tone, 0.16) };
  if (fill === 'outline') {
    // The colour behind the node, not transparency: lines and stacked sheets stay hidden.
    return { ...plain, fill: node.groupId ? theme.groupFill : theme.background };
  }
  if (fill === 'solid' && HEX.test(tone)) {
    const text = inkOn(tone);
    return { fill: tone, stroke: mix(tone, text, 0.4), text, tone };
  }
  return plain;
}
