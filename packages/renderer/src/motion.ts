import type { GraphEdge, LineMotion, NodeMotion } from '@flowforge/core';
import type { PathCommand } from '@flowforge/layout';
import { num } from './escape.js';
import { pathData } from './pen.js';
import type { Theme } from './themes.js';

/**
 * Motion is CSS inside the SVG, so it also plays where the file is shown as an image. Whatever
 * moves is drawn invisible and only shown by the style sheet: people who asked their system for
 * less motion, and programs without animation, see the still diagram.
 */
export function motionStyle(prefix: string): string {
  const rules: [name: string, style: string, frames: string][] = [
    ['flow', 'opacity:1;animation:@ 1s linear infinite', 'to{stroke-dashoffset:-24}'],
    ['dots', 'opacity:1;animation:@ .9s linear infinite', 'to{stroke-dashoffset:-16}'],
    [
      'comet',
      'opacity:1;animation:@ 2s cubic-bezier(.45,.05,.55,.95) infinite',
      'from{stroke-dashoffset:14}to{stroke-dashoffset:-100}',
    ],
    ['beat', 'animation:@ 1.2s ease-in-out infinite alternate', 'from{opacity:.1}to{opacity:1}'],
    [
      'ring',
      'animation:@ 2s ease-out infinite',
      '0%{opacity:.6;stroke-width:2}75%,100%{opacity:0;stroke-width:26}',
    ],
    ['glow', 'animation:@ 1.4s ease-in-out infinite alternate', 'from{opacity:.06}to{opacity:.4}'],
    ['border', 'opacity:1;animation:@ .8s linear infinite', 'to{stroke-dashoffset:-14}'],
    ['float', 'animation:@ 1.6s ease-in-out infinite alternate', 'to{transform:translateY(-6px)}'],
    [
      'shake',
      'animation:@ 2.4s ease-in-out infinite',
      '0%,24%,100%{transform:none}4%,12%,20%{transform:translateX(-3px)}8%,16%{transform:translateX(3px)}',
    ],
    ['blink', 'animation:@ 1.2s ease-in-out infinite alternate', 'to{opacity:.3}'],
  ];
  const classes = rules.map(
    ([name, style]) => `.${prefix}-${name}{${style.replace('@', `${prefix}-${name}`)}}`,
  );
  return (
    `<style>@media (prefers-reduced-motion:no-preference){${classes.join('')}` +
    `.${prefix}-slow{animation-duration:3s}.${prefix}-back{animation-direction:reverse}}` +
    `${rules.map(([name, , frames]) => `@keyframes ${prefix}-${name}{${frames}}`).join('')}</style>`
  );
}

/** What moves along a connection. It goes the way the arrow points, or from source to target. */
export function lineMotion(
  motion: LineMotion,
  edge: Pick<GraphEdge, 'arrowStart' | 'arrowEnd'>,
  line: readonly PathCommand[],
  prefix: string,
  theme: Pick<Theme, 'accent' | 'strokeWidth'>,
  heads: string,
): string {
  const back =
    edge.arrowEnd === 'none' && edge.arrowStart !== 'none' && motion !== 'pulse'
      ? ` ${prefix}-back`
      : '';
  const layer = (name: string, width: number, strength: number, extra: string) =>
    `<path class="${prefix}-${name}${back}" d="${pathData(line)}" opacity="0" stroke="${theme.accent}" stroke-opacity="${strength}" stroke-width="${num(theme.strokeWidth * width)}" stroke-linecap="round" ${extra}/>`;
  // The heads are drawn again so the light passes behind them.
  switch (motion) {
    case 'flow':
    case 'slow': {
      const name = motion === 'slow' ? `flow ${prefix}-slow` : 'flow';
      const dash = 'stroke-dasharray="8 16"';
      return layer(name, 5, 0.2, dash) + layer(name, 1.8, 1, dash + heads);
    }
    case 'dots':
      return layer('dots', 4, 1, 'stroke-dasharray="0 16"');
    case 'comet': {
      // Lengths are hundredths of the line, so a long line and a short one keep time.
      const dash = 'pathLength="100" stroke-dasharray="14 200"';
      return layer('comet', 6, 0.25, dash) + layer('comet', 2.6, 1, dash + heads);
    }
    case 'pulse':
      return layer('beat', 5, 0.22, '') + layer('beat', 1.8, 1, heads.trim());
  }
}

/** Adds a node's motion around its drawing. */
export function nodeMotion(
  motion: NodeMotion | undefined,
  outline: readonly PathCommand[],
  colour: string,
  prefix: string,
  drawing: string,
): string {
  const trace = (name: string, width: number, extra = '') =>
    `<path class="${prefix}-${name}" d="${pathData(outline)}Z" opacity="0" fill="none" stroke="${colour}" stroke-width="${width}" stroke-linejoin="round"${extra}/>`;
  switch (motion) {
    case undefined:
      return drawing;
    case 'pulse':
      return trace('ring', 2) + drawing;
    case 'glow':
      return trace('glow', 14) + trace('glow', 7) + drawing;
    case 'border':
      return drawing + trace('border', 2.5, ' stroke-dasharray="8 6"');
    default:
      return `<g class="${prefix}-${motion}">${drawing}</g>`;
  }
}
